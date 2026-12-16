import { allowCoachTopic } from '@/lib/iron-coach/topic-server'
import { redirectStream, topicRedirect } from '@/lib/iron-coach/topic'
/**
 * Iron Coach Chat API — Comprehensive Implementation
 * 
 * Follows full specification:
 * - Multi-language support (EN, FR, AR)
 * - Conversation storage (ai_conversations, ai_messages)
 * - Training signals for adaptive learning
 * - Recommendations and plans
 * 
 * GET  /api/iron-coach/chat  — list sessions
 * POST /api/iron-coach/chat  — send message
 * 
 * SECURITY: Rate limited to prevent AI endpoint abuse
 * SECURITY: Zod validation before AI processing
 * SECURITY: Control character stripping
 * SECURITY: Structured context injection (never raw user input in system prompts)
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseUser } from '@/lib/supabase/supabase-data';
import { withRateLimit, RATE_LIMITS, rateLimitExceededResponse } from '@/lib/rate-limit';
import {
  generateIronCoachResponse,
  generateStreamingIronCoachResponse,
  recordFeedback,
  type SupportedLocale,
} from '@/lib/ai/comprehensive-ai-service';
import { sanitizeStringPlain } from '@/lib/security-utils';
import { sanitizeAiInput, validateAiOutput, MAX_INPUT_LENGTH } from '@/lib/ai-security';
import { AiChatMessageSchema } from '@/lib/validation';

/**
 * Strip control characters from a string (for safe AI input processing)
 */
function stripControlChars(str: string): string {
  return str.replace(/[\x00-\x1F\x7F]/g, '');
}

// ═══════════════════════════════════════════════════════════════
// GET /api/iron-coach/chat - List conversations
// ═══════════════════════════════════════════════════════════════

export async function GET(request: NextRequest) {
  // Rate limiting
  const rateCheck = withRateLimit(request, RATE_LIMITS.API_READ);
  if (!rateCheck.allowed) {
    return rateCheck.response;
  }

  try {
    const { supabase, user } = await getSupabaseUser();

    // Fetch user's conversations with messages
    const { data: sessions, error } = await supabase
      .from('ai_conversations')
      .select(`
        *,
        ai_messages (
          id,
          role,
          content,
          created_at,
          locale,
          translations,
          confidence
        )
      `)
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(10);

    if (error) throw error;

    // Format response
    const formattedSessions = (sessions || []).map((session: any) => ({
      id: session.id,
      title: session.title,
      locale: session.locale,
      created_at: session.created_at,
      updated_at: session.updated_at,
      messages: (session.ai_messages || []).map((msg: any) => ({
        id: msg.id,
        role: msg.role,
        content: msg.content,
        translations: msg.translations,
        confidence: msg.confidence,
        created_at: msg.created_at,
      })),
    }));

    return NextResponse.json({ sessions: formattedSessions });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json(
      { error: 'Failed to fetch chat sessions', details: msg },
      { status: 500 }
    );
  }
}

// ═══════════════════════════════════════════════════════════════
// POST /api/iron-coach/chat - Send message
// ═══════════════════════════════════════════════════════════════

export async function POST(request: NextRequest) {
  // Rate limiting for AI endpoints
  const rateCheck = withRateLimit(request, RATE_LIMITS.AI_STANDARD);
  if (!rateCheck.allowed) {
    return rateCheck.response;
  }

  try {
    const { supabase, user } = await getSupabaseUser();

    // ─── SECURITY: Parse and validate body with Zod BEFORE processing ───────
    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const parseResult = AiChatMessageSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json({
        error: 'Invalid input',
        details: parseResult.error.flatten(),
      }, { status: 400 });
    }
    const validatedData = parseResult.data;

    const {
      message: rawMessage,
      sessionId,
      locale = 'en',
      stream = false,
    } = validatedData;

    // ─── SECURITY: Strip control characters from user input ────────────────
    const cleanMessage = stripControlChars(rawMessage);

    // ─── SECURITY: Sanitize with AI security module (injection detection) ──
    const sanitizationResult = sanitizeAiInput(cleanMessage, {
      maxLength: MAX_INPUT_LENGTH,
      strict: true,
    });

    if (sanitizationResult.blocked) {
      return NextResponse.json(
        { error: sanitizationResult.blockReason || 'Input rejected by security filter' },
        { status: 400 }
      );
    }

    const sanitizedMessage = sanitizationResult.sanitized;

    // Validate locale
    const validLocales: SupportedLocale[] = ['en', 'fr', 'ar'];
    const userLocale = validLocales.includes(locale as SupportedLocale) ? locale as SupportedLocale : 'en';

    // Get user's preferred language from settings
    const { data: settings } = await supabase
      .from('user_settings')
      .select('preferred_language, language')
      .eq('user_id', user.id)
      .single();

    const finalLocale = (settings?.preferred_language || settings?.language || userLocale) as SupportedLocale;

    if (!await allowCoachTopic(sanitizedMessage, request.signal)) {
      const reply = topicRedirect(finalLocale);
      if (stream) return redirectStream(reply, 'sse');
      return NextResponse.json({ reply, message: reply, locale: finalLocale, sessionId });
    }

    // ─── Streaming Response ───────────────────────────────────────
    if (stream) {
      const encoder = new TextEncoder();
      const streamGenerator = generateStreamingIronCoachResponse(user.id, sanitizedMessage, {
        conversationId: sessionId,
        locale: finalLocale,
      });

      const readableStream = new ReadableStream({
        async start(controller) {
          try {
            let result: ChatResponse | undefined;

            for await (const token of streamGenerator) {
              // SECURITY: Validate each streamed token for output safety
              const { sanitized: safeToken } = validateAiOutput(token);
              const chunk = {
                id: `chatcmpl-${Date.now()}`,
                object: 'chat.completion.chunk',
                created: Math.floor(Date.now() / 1000),
                model: 'iron-coach',
                choices: [{
                  index: 0,
                  delta: { content: safeToken },
                  finish_reason: null,
                }],
              };
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
            }

            // Get final result
            result = await streamGenerator.next().then(r => r.value as ChatResponse | undefined);

            // Send final chunk with metadata
            const finalChunk = {
              id: `chatcmpl-${Date.now()}`,
              object: 'chat.completion.chunk',
              created: Math.floor(Date.now() / 1000),
              model: 'iron-coach',
              choices: [{
                index: 0,
                delta: {},
                finish_reason: 'stop',
              }],
              metadata: result ? {
                messageId: result.messageId,
                conversationId: result.conversationId,
                translations: result.translations,
                confidence: result.confidence,
              } : undefined,
            };
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(finalChunk)}\n\n`));
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            controller.close();
          } catch (error) {
            controller.error(error);
          }
        },
      });

      return new Response(readableStream, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
        },
      });
    }

    // ─── Non-streaming Response ─────────────────────────────────────
    const response = await generateIronCoachResponse(user.id, sanitizedMessage, {
      conversationId: sessionId,
      locale: finalLocale,
    });

    // SECURITY: Validate AI output before sending to client
    const outputValidation = validateAiOutput(response.content);
    const safeContent = outputValidation.sanitized;

    return NextResponse.json({
      reply: safeContent,
      message: safeContent,
      messageId: response.messageId,
      sessionId: response.conversationId,
      translations: response.translations,
      confidence: response.confidence,
      locale: finalLocale,
      provenance: {
        source: 'ai-llm',
        model: 'Iron Coach AI',
        timestamp: new Date().toISOString(),
        locale: finalLocale,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json(
      { error: 'Failed to process chat', details: msg },
      { status: 500 }
    );
  }
}

interface ChatResponse {
  messageId: string;
  conversationId: string;
  content: string;
  translations: Record<string, string>;
  confidence: number;
}
