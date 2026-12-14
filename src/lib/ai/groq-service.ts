import { buildHybridCoachSystemPrompt } from '@/lib/iron-coach/hybrid/prompt-template';
import { completion, tokens, MODEL_NAME, VISION_MODEL, embeddingEnabled, hasTextProvider } from './providers';
export { createEmbedding, createEmbeddings } from './providers';

// ─── Timeout ───────────────────────────────────────────────────

const AI_TIMEOUT_MS = 25000; // Groq is fast (LPU inference), 25s is generous

// ─── Helpers ───────────────────────────────────────────────────

function withTimeout<T>(promise: Promise<T>, ms: number, errorMessage: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(errorMessage)), ms)
    )
  ]);
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─── Rate Limit Handling ───────────────────────────────────────

let rateLimitedUntil = 0;
let consecutiveRateLimits = 0;
const MAX_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 3000;

function isRateLimited(): boolean {
  return Date.now() < rateLimitedUntil;
}

function getRateLimitWaitSeconds(): number {
  const remaining = rateLimitedUntil - Date.now();
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

function handleRateLimitError(error: Error): { shouldRetry: boolean; waitMs: number } {
  consecutiveRateLimits++;
  let waitMs = BASE_RETRY_DELAY_MS;
  const retryMatch = error.message.match(/retry in (\d+(?:\.\d+)?)/i);
  if (retryMatch) {
    waitMs = Math.ceil(parseFloat(retryMatch[1]) * 1000);
  }
  waitMs = Math.min(waitMs * Math.pow(1.2, consecutiveRateLimits - 1), 15000);
  rateLimitedUntil = Date.now() + waitMs;
  return { shouldRetry: consecutiveRateLimits <= MAX_RETRIES, waitMs };
}

function resetRateLimitState(): void {
  consecutiveRateLimits = 0;
  rateLimitedUntil = 0;
}

function isRateLimitError(error: unknown): boolean {
  if (error instanceof Error) {
    return error.message.includes('429') ||
           error.message.includes('Too Many Requests') ||
           error.message.includes('quota') ||
           error.message.includes('rate limit') ||
           error.message.includes('high demand');
  }
  return false;
}

async function withRateLimitRetry<T>(
  operation: () => Promise<T>,
  operationName: string = 'AI request'
): Promise<T> {
  // Don't pre-check isRateLimited() — let the actual API call attempt first.
  // The retry loop handles rate-limit errors with backoff.

  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    try {
      const result = await operation();
      resetRateLimitState();
      return result;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (isRateLimitError(error)) {
        const { shouldRetry, waitMs } = handleRateLimitError(lastError);
        if (shouldRetry && attempt <= MAX_RETRIES) {
          await sleep(waitMs);
          continue;
        }
        throw new Error('AI service is experiencing high demand. Please try again.');
      }

      throw lastError;
    }
  }

  throw lastError || new Error(`${operationName} failed after retries`);
}

// ─── Groq API Call (OpenAI-compatible) ─────────────────────────

interface GroqMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | GroqContentPart[];
}

interface GroqContentPart {
  type: 'text' | 'image_url';
  text?: string;
  image_url?: { url: string };
}

interface GroqResponse {
  id: string;
  choices: Array<{
    message: { content: string; role: string };
    finish_reason: string;
  }>;
}

// ═══════════════════════════════════════════════════════════════
// SECURITY: Temperature and token bounds
// ═══════════════════════════════════════════════════════════════

/** Maximum allowed temperature — prevents erratic/creative outputs */
const MAX_TEMPERATURE = 0.7;

/** Maximum allowed max_tokens — prevents unbounded responses */
const MAX_TOKENS_CAP = 4096;

/**
 * Clamp temperature to the allowed maximum
 */
function clampTemperature(temp: number): number {
  return Math.min(Math.max(0, temp), MAX_TEMPERATURE);
}

/**
 * Clamp max_tokens to the allowed maximum
 */
function clampMaxTokens(tokens: number): number {
  return Math.min(Math.max(1, tokens), MAX_TOKENS_CAP);
}

async function callGroqAPI(messages: GroqMessage[], model?: string, temperature = 0.2,
  maxTokens = 2048, stream = false, timeout = AI_TIMEOUT_MS, signal?: AbortSignal) {
  try {
    return await completion({
      messages, temperature: clampTemperature(temperature),
      max_tokens: clampMaxTokens(maxTokens), stream,
    }, model, timeout, signal);
  } catch (error) {
    if (error instanceof Error && error.message.includes('429') && model !== VISION_MODEL)
      handleRateLimitError(error);
    throw error;
  }
}

async function readText(response: Response): Promise<string> {
  const result: GroqResponse = await response.json();
  const content = result.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('Empty response from AI');
  resetRateLimitState();
  return content;
}

// ═══════════════════════════════════════════════════════════════
// ─── Iron Coach System Prompt (single source of truth) ──────────
// Imported from prompt-template to avoid duplication drift
// Note: import is hoisted by TS/JS module system regardless of position

function getIronCoachSystemPrompt(locale: string = 'en'): string {
  return buildHybridCoachSystemPrompt(locale, 'aggressive');
}

// ═══════════════════════════════════════════════════════════════
// LLM Functions (Text Chat)
// ═══════════════════════════════════════════════════════════════

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatCompletionOptions {
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  locale?: string;
  systemPrompt?: string;
}

/**
 * Generate a chat completion using Groq with model fallback chain.
 * Tries primary model first, then falls through to fallback models
 * on 429/rate-limit/overload errors.
 */
export async function generateChatCompletion(options: ChatCompletionOptions): Promise<string> {
  const { messages, temperature = 0.2, maxTokens = 200, locale = 'en', systemPrompt } = options;
  const systemContent = systemPrompt || getIronCoachSystemPrompt(locale);

  const groqMessages: GroqMessage[] = [
    { role: 'system', content: systemContent },
    ...messages
      .filter(m => m.role !== 'system')
      .map(m => ({ role: m.role, content: m.content } as GroqMessage)),
  ];

  return readText(await callGroqAPI(groqMessages, undefined, temperature, maxTokens));
}

/**
 * Generate a streaming chat completion using Groq with model fallback chain.
 */
export async function* generateStreamingChatCompletion(
  options: ChatCompletionOptions
): AsyncGenerator<string, void, unknown> {
  const { messages, temperature = 0.2, maxTokens = 200, locale = 'en', systemPrompt } = options;
  const systemContent = systemPrompt || getIronCoachSystemPrompt(locale);

  const groqMessages: GroqMessage[] = [
    { role: 'system', content: systemContent },
    ...messages
      .filter(m => m.role !== 'system')
      .map(m => ({ role: m.role, content: m.content } as GroqMessage)),
  ];

  yield* tokens(await callGroqAPI(groqMessages, undefined, temperature, maxTokens, true));
}

// ═══════════════════════════════════════════════════════════════
// VLM Functions (Vision-Language for Photo Analysis)
// ═══════════════════════════════════════════════════════════════

export type PhotoAnalysisType = 'body-composition' | 'meal' | 'food-label' | 'progress-photo';

const PHOTO_ANALYSIS_PROMPTS: Record<PhotoAnalysisType, string> = {
  'body-composition': `You are a PRECISE body composition analyst. Estimate body fat % and muscle mass from this photo.

CRITICAL RULES:
- Body fat: average 15-25%, athlete 8-15%, bodybuilder 4-8%. Be CONSERVATIVE — most people overestimate leanness.
- Muscle mass: ~35-50% of lean body mass. If you estimate 80kg at 20% BF, lean mass = 64kg, muscle ≈ 25-32kg. Stay in range.
- Do NOT return impossible combinations (e.g., 5% BF with 15kg muscle on a 80kg person).
- Confidence should reflect uncertainty: poor lighting = lower confidence, heavy clothing = lower confidence.

Return ONLY valid JSON:{"bodyFatEstimate":{"value":0,"confidence":0,"rationale":""},"muscleMassEstimate":{"value":0,"confidence":0,"rationale":""},"weightEstimate":{"value":0,"confidence":0,"rationale":""},"overallConfidence":0,"analysisNotes":"","recommendations":[]}`,

  'meal': `Identify all foods in this meal photo. Return JSON only:{"foods":[{"name":"","estimatedPortion":"","calories":0,"protein":0,"carbs":0,"fat":0,"confidence":0}],"totalCalories":0,"totalProtein":0,"totalCarbs":0,"totalFat":0,"mealType":"breakfast|lunch|dinner|snack","healthScore":0,"recommendations":[]}`,

  'food-label': `Extract nutrition info from this label. Return JSON only:{"productName":"","brand":"","servingSize":0,"servingUnit":"","calories":0,"protein":0,"carbs":0,"fat":0,"fiber":0,"sugar":0,"sodium":0,"ingredients":[],"allergens":[],"confidence":0}`,

  'progress-photo': `Analyze this progress photo. Return JSON only:{"estimatedBodyFat":0,"muscleDefinition":0,"progressIndicators":[],"areasOfImprovement":[],"overallAssessment":"","confidence":0,"recommendations":[]}`,
};

export interface PhotoAnalysisResult {
  success: boolean;
  analysis: Record<string, unknown>;
  provenance: {
    source: string;
    modelName: string;
    timestamp: string;
    analysisType: PhotoAnalysisType;
  };
  error?: string;
}

/**
 * Analyze a photo using Groq Vision (OpenAI-compatible vision API)
 */
export async function analyzePhoto(
  imageUrl: string,
  analysisType: PhotoAnalysisType = 'body-composition',
  customPrompt?: string,
): Promise<PhotoAnalysisResult> {
  try {
    return await withRateLimitRetry(async () => {
      const prompt = customPrompt || PHOTO_ANALYSIS_PROMPTS[analysisType];

      const imageContent: GroqContentPart = { type: 'image_url', image_url: { url: imageUrl } };

      const messages: GroqMessage[] = [
        // System message enforces strict JSON output
        { role: 'system', content: 'You are a precise body composition analyst. Return ONLY valid JSON. No explanations, no disclaimers, no markdown. Muscle mass and body fat MUST be physically consistent: Lean Mass = Weight × (1 - BF%/100), Muscle ≈ 40-50% of lean mass. Never return impossible combinations.' },
        { role: 'user', content: [
          { type: 'text', text: prompt },
          imageContent,
        ] },
      ];

      const response = await withTimeout(
        callGroqAPI(messages, VISION_MODEL, 0.2, 2048),
        AI_TIMEOUT_MS,
        'Photo analysis timed out. Please try again with a smaller image.'
      );

      const result: GroqResponse = await response.json();
      const textContent = result.choices?.[0]?.message?.content;

      if (!textContent) {
        return {
          success: false,
          analysis: {},
          provenance: {
            source: 'ai-vlm',
            modelName: 'AI Vision',
            timestamp: new Date().toISOString(),
            analysisType,
          },
          error: 'No content in response',
        };
      }

      // Parse JSON response — handle various formats:
      // 1. Clean JSON
      // 2. JSON wrapped in markdown code block
      // 3. JSON with text before/after
      let analysisResult: Record<string, unknown>;
      try {
        // Try direct parse first
        const trimmed = textContent.trim();
        if (trimmed.startsWith('{')) {
          // Find matching closing brace (handle nested objects)
          let depth = 0;
          let endIdx = -1;
          for (let i = 0; i < trimmed.length; i++) {
            if (trimmed[i] === '{') depth++;
            else if (trimmed[i] === '}') depth--;
            if (depth === 0) { endIdx = i; break; }
          }
          if (endIdx > 0) {
            analysisResult = JSON.parse(trimmed.slice(0, endIdx + 1));
          } else {
            analysisResult = JSON.parse(trimmed);
          }
        } else {
          // Try extracting JSON from text (code block or inline)
          const codeBlockMatch = trimmed.match(/```(?:json)?\s*\n?([\s\S]*?)```/);
          if (codeBlockMatch) {
            analysisResult = JSON.parse(codeBlockMatch[1].trim());
          } else {
            // Fallback: find first { to last matching }
            const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              analysisResult = JSON.parse(jsonMatch[0]);
            } else {
              analysisResult = { rawResponse: textContent };
            }
          }
        }
      } catch {
        analysisResult = { rawResponse: textContent };
      }

      return {
        success: true,
        analysis: analysisResult,
        provenance: {
          source: 'ai-vlm',
          modelName: 'AI Vision',
          timestamp: new Date().toISOString(),
          analysisType,
        },
      };
    }, 'Photo analysis');
  } catch (error) {
    return {
      success: false,
      analysis: {},
      provenance: {
        source: 'ai-vlm',
        modelName: 'AI Vision',
        timestamp: new Date().toISOString(),
        analysisType,
      },
      error: error instanceof Error ? error.message : 'Analysis failed',
    };
  }
}

/**
 * Analyze a base64 encoded image
 */
export async function analyzeBase64Image(
  base64Data: string,
  mimeType: string,
  analysisType: PhotoAnalysisType = 'body-composition'
): Promise<PhotoAnalysisResult> {
  const dataUrl = `data:${mimeType};base64,${base64Data}`;
  return analyzePhoto(dataUrl, analysisType);
}

// ═══════════════════════════════════════════════════════════════
// Direct Generation Functions
// ═══════════════════════════════════════════════════════════════

/**
 * Generate text from a simple prompt (with fallback models)
 * @param model - Optional specific model to use (skips primary/fallback chain)
 */
export async function generateText(prompt: string, systemPrompt?: string, maxTokens: number = 384, preferredModel?: string, timeoutMs?: number): Promise<string> {
  const messages: GroqMessage[] = [];
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  messages.push({ role: 'user', content: prompt });

  return readText(await callGroqAPI(messages, preferredModel, 0.2, maxTokens, false, timeoutMs));
}

/**
 * Stream text from a simple prompt (with fallback models)
 */
export async function* streamText(prompt: string, systemPrompt?: string, maxTokens: number = 200, signal?: AbortSignal): AsyncGenerator<string, void, unknown> {
  const messages: GroqMessage[] = [];
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  messages.push({ role: 'user', content: prompt });

  yield* tokens(await callGroqAPI(messages, undefined, 0.35, maxTokens, true, AI_TIMEOUT_MS, signal));
}

/**
 * Generate content with image (vision) using Groq
 */
export async function generateWithImage(prompt: string, imageBase64: string, mimeType: string = 'image/jpeg'): Promise<string> {
  return withRateLimitRetry(async () => {
    const dataUrl = `data:${mimeType};base64,${imageBase64}`;

    const messages: GroqMessage[] = [
      {
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: dataUrl } },
        ],
      },
    ];

    const response = await withTimeout(
      callGroqAPI(messages, VISION_MODEL, 0.35, 1024),
      AI_TIMEOUT_MS,
      'Image analysis timed out. Please try again with a smaller image.'
    );

    const result: GroqResponse = await response.json();
    const content = result.choices?.[0]?.message?.content;
    if (!content) throw new Error('No content in response');
    return content;
  }, 'Image analysis');
}

// ═══════════════════════════════════════════════════════════════
// Utility Functions
// ═══════════════════════════════════════════════════════════════

/**
 * Check if AI is available
 */
export function isAIAvailable(): boolean {
  return hasTextProvider();
}

/**
 * Get rate limit status for UI display
 */
export function getRateLimitStatus(): { limited: boolean; waitSeconds: number } {
  return {
    limited: isRateLimited(),
    waitSeconds: getRateLimitWaitSeconds(),
  };
}

/**
 * Get available AI capabilities
 */
export function getAICapabilities() {
  return {
    llm: {
      available: hasTextProvider(),
      features: ['chat-completions', 'streaming', 'multi-language'],
      model: MODEL_NAME,
    },
    vlm: {
      available: !!process.env.GROQ_API_KEY,
      features: ['photo-analysis', 'body-composition', 'meal-analysis', 'food-labels'],
      model: VISION_MODEL,
    },
    embeddings: {
      available: embeddingEnabled(),
      features: embeddingEnabled() ? ['text-embeddings'] : [],
      dimensions: embeddingEnabled() ? 1024 : 0,
    },
    rateLimit: {
      maxRetries: MAX_RETRIES,
      baseRetryDelayMs: BASE_RETRY_DELAY_MS,
    },
  };
}

// Export the model name and system prompt getter
export { MODEL_NAME, getIronCoachSystemPrompt };

// Re-export types
export type { Database } from '@/lib/supabase/database.types';
