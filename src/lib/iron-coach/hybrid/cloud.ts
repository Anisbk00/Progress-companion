import { generateText, streamText, MODEL_NAME } from '@/lib/ai/groq-service';
import { getCachedPromptResult, setCachedPromptResult } from './prompt-cache';
import { buildHybridCoachSystemPrompt, type CoachingTone } from './prompt-template';

export interface CloudStreamOptions {
  userId?: string;
  prompt: string | { system: string; user: string };
  signal?: AbortSignal;
  onToken: (token: string) => void;
  /** The user's actual question */
  userQuestion?: string;
}

/**
 * Extract the user's question from the full prompt
 * The prompt format has the question at the end in quotes
 */
function extractUserQuestion(prompt: string): string {
  // Try to find the question section
  const questionMatch = prompt.match(/USER'S QUESTION.*?\n\n"([^"]+)"/);
  if (questionMatch) {
    return questionMatch[1];
  }
  
  // Fallback: look for text in quotes at the end
  const quoteMatch = prompt.match(/"([^"]+)"\s*$/);
  if (quoteMatch) {
    return quoteMatch[1];
  }
  
  // Last resort: return the last line
  const lines = prompt.trim().split('\n');
  return lines[lines.length - 1] || '';
}

/**
 * Get the default system prompt for Iron Coach
 * Uses the shared prompt template system with tone support
 */
function getDefaultSystemPrompt(locale = 'en', tone: CoachingTone = 'aggressive'): string {
  return buildHybridCoachSystemPrompt(locale, tone);
}

/**
 * Complete a prompt using Groq with timeout handling
 */
export async function completeCloudPrompt(
  prompt: string, 
  systemPrompt?: string, 
  locale = 'en',
  tone: CoachingTone = 'aggressive'
): Promise<string> {
  // Determine full prompt
  const fullPrompt = systemPrompt 
    ? `${systemPrompt}\n\n${prompt}`
    : prompt;

  try {
    const content = await generateText(fullPrompt);
    
    return content;
  } catch (error) {
    if (error instanceof Error && error.message.includes('timeout')) {
      throw new Error('AI request timed out. Please try again.');
    }
    throw error;
  }
}

export async function streamCloudPrompt(options: CloudStreamOptions & { locale?: string; tone?: CoachingTone }): Promise<string> {
  const { prompt, onToken, signal, locale = 'en', userQuestion } = options;
  
  const actualQuestion = userQuestion || (typeof prompt === 'string' ? extractUserQuestion(prompt) : 'fitness question') || 'fitness question';
  
  if (signal?.aborted) return '';
  
  let effectiveSystemPrompt: string | undefined;
  let effectiveUserPrompt: string;
  let hasRichContext = false;

  if (typeof prompt === 'object' && prompt.system && prompt.user) {
    hasRichContext = true;
    effectiveSystemPrompt = prompt.system;
    effectiveUserPrompt = prompt.user;
  } else {
    const promptStr = typeof prompt === 'string' ? prompt : String(prompt);
    hasRichContext = promptStr.length > Math.max((userQuestion?.length || 50) + 100, 200);
    
    if (hasRichContext) {
      const questionIdx = promptStr.indexOf("=== USER'S QUESTION ===");
      if (questionIdx > 0) {
        effectiveSystemPrompt = promptStr.slice(0, questionIdx).trim();
        effectiveUserPrompt = promptStr.slice(questionIdx).trim();
      } else {
        effectiveUserPrompt = promptStr;
      }
    } else {
      effectiveSystemPrompt = getDefaultSystemPrompt(locale, 'aggressive');
      effectiveUserPrompt = `USER QUESTION: ${actualQuestion}\n\nRespond as Iron Coach. Be aggressive, helpful, and brief. Answer the specific question directly.`;
    }
  }

  const scope = options.userId && !hasRichContext ? MODEL_NAME + ':' + options.userId : null;
  const cached = scope ? getCachedPromptResult(scope, effectiveUserPrompt, locale) : null;
  if (cached) {
    for (const ch of cached) onToken(ch);
    return cached;
  }

  let fullText = '';
  try {
    const stream = streamText(effectiveUserPrompt, effectiveSystemPrompt, 1024, signal);
    for await (const token of stream) {
      if (signal?.aborted) return fullText;
      fullText += token;
      onToken(token);
    }
    

    if (!fullText?.trim()) {
      const fallback = locale === 'fr' ? "Écoute ! J'ai un petit souci là. Réessaie dans quelques secondes. 💪" : locale === 'ar' ? "اسمع! عندي مشكلة صغيرة. حاول مرة ثانية بعد ثواني. 💪" : "Listen up! I'm having a moment here. Try asking me again in a few seconds. 💪";
      for (const ch of fallback) onToken(ch);
      return fallback;
    }

    if (scope) setCachedPromptResult(scope, effectiveUserPrompt, fullText, undefined, locale);
    return fullText;
  } catch {
    if (signal?.aborted || fullText) return fullText;
    // NEVER show raw API errors to users — only a friendly message
    const userFallback = locale === 'fr' ? "💪 Je suis débordé là. Attends un peu et réessaie !" : locale === 'ar' ? "💪 أنا مشغول حاليا. حاول بعد شوية!" : "💪 I'm slammed right now. Give me a sec and try again!";
    for (const ch of userFallback) onToken(ch);
    return userFallback;
  }
}

/**
 * Create an embedding when enabled
 */
export async function createCloudEmbedding(_input: string): Promise<number[]> {
  // Import dynamically to avoid circular dependencies
  const { createEmbedding } = await import('@/lib/ai/gemini-service');
  return createEmbedding(_input);
}
