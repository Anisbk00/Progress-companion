import { allowCoachTopic } from '@/lib/iron-coach/topic-server'
import { coachScope, redirectStream, topicRedirect } from '@/lib/iron-coach/topic'
import { buildHybridCoachSystemPrompt } from '@/lib/iron-coach/hybrid/prompt-template'
import { allowCoachRequest } from '@/lib/ai/coach-limit'
import { NextRequest } from 'next/server'
import { getSupabaseUser } from '@/lib/supabase/supabase-data'
import { buildContextPrompt, buildIronCoachContext } from '@/lib/iron-coach/hybrid/context'
import { routeIronCoachRequest } from '@/lib/iron-coach/hybrid/router'
import { streamCloudPrompt } from '@/lib/iron-coach/hybrid/cloud'
import { ensureAIConversation, saveAIMessage, updateAIConversationTouch } from '@/lib/iron-coach/hybrid/ai-store'
import type { IronCoachModelSource, IronCoachStreamChunk } from '@/lib/iron-coach/hybrid/types'

async function ensureSession(
  supabase: Awaited<ReturnType<typeof getSupabaseUser>>['supabase'],
  userId: string,
  sessionId: string | null | undefined,
  titleSeed: string,
): Promise<string> {
  const sb = supabase as any
  if (sessionId) {
    // SECURITY: Verify this session belongs to the current user
    const { data: existingSession } = await sb
      .from('chat_sessions')
      .select('id')
      .eq('id', sessionId)
      .eq('user_id', userId)
      .maybeSingle()

    if (existingSession) return sessionId
    // If session doesn't belong to this user, fall through to create new
  }

  const { data: session, error: sessionErr } = await sb
    .from('chat_sessions')
    .insert({ user_id: userId, title: titleSeed.slice(0, 60) || 'Chat' })
    .select()
    .single()

  if (sessionErr || !session) throw sessionErr || new Error('Failed to create session')
  return session.id
}

function encodeChunk(chunk: IronCoachStreamChunk): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(chunk)}\n`)
}

function wrapAssistantContent(text: string, source: IronCoachModelSource, reason?: string): string {
  return JSON.stringify({
    text,
    source,
    reason,
    timestamp: new Date().toISOString(),
  })
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message || 'Internal server error'
  }

  if (typeof error === 'string') {
    return error || 'Internal server error'
  }

  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>
    const direct = record.message ?? record.error ?? record.details ?? record.hint
    const code = typeof record.code === 'string' ? record.code : ''

    if (typeof direct === 'string' && direct.trim()) {
      return code ? `${direct} (${code})` : direct
    }

    if (direct && typeof direct === 'object') {
      const nested = direct as Record<string, unknown>
      const nestedMessage = nested.message ?? nested.error ?? nested.details ?? nested.hint
      if (typeof nestedMessage === 'string' && nestedMessage.trim()) {
        return code ? `${nestedMessage} (${code})` : nestedMessage
      }
    }

    if (code) return `Request failed (${code})`
  }

  return 'Internal server error'
}

function normalizeError(error: unknown): { status: number; message: string } {
  const message = extractErrorMessage(error)
  if (message === 'UNAUTHORIZED') {
    return { status: 401, message: 'Unauthorized' }
  }
  return { status: 500, message: 'Coach unavailable' }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getSupabaseUser()
    const sb = supabase as any
    const body = await request.json().catch(() => null)
    if (!body || typeof body.message !== 'string' || body.message.length > 4000) {
      return Response.json({ error: 'Invalid message' }, { status: 400 })
    }
    if (!['en', 'fr', 'ar'].includes(body.locale)) body.locale = 'en'

    const {
      message,
      sessionId,
      aiConversationId,
      localModelReady = false,
      supportsLocalInference = false,
      forceCloud = false,
      forceLocal = false,
      isOnline = true,
      locale = 'en',
    } = body as {
      message: string
      sessionId?: string
      aiConversationId?: string
      localModelReady?: boolean
      supportsLocalInference?: boolean
      forceCloud?: boolean
      forceLocal?: boolean
      isOnline?: boolean
      locale?: string
    }

    if (!message?.trim()) {
      return new Response(`${JSON.stringify({ type: 'error', error: 'Message is required' })}\n`, {
        status: 400,
        headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' },
      })
    }

    if (!allowCoachRequest(user.id)) {
      return Response.json({ error: 'Daily chat limit reached' }, { status: 429 })
    }
    const allowed = await allowCoachTopic(message, request.signal, async () => {
      if (!aiConversationId || typeof aiConversationId !== 'string') return
      const { data } = await sb.from('ai_messages').select('content')
        .eq('user_id', user.id).eq('conversation_id', aiConversationId).eq('role', 'user')
        .order('created_at', { ascending: false }).limit(1)
      return typeof data?.[0]?.content === 'string' ? data[0].content : undefined
    })
    if (!allowed) return redirectStream(topicRedirect(locale), 'ndjson')

    const currentSessionId = await ensureSession(supabase, user.id, sessionId, message)
    let currentAIConversationId: string | null = null

    try {
      currentAIConversationId = await ensureAIConversation(user.id, aiConversationId, message)
    } catch {
      currentAIConversationId = null
    }

    await sb.from('chat_messages').insert({
      session_id: currentSessionId,
      role: 'user',
      content: message,
    })

    if (currentAIConversationId) {
      await saveAIMessage({
        conversationId: currentAIConversationId,
        userId: user.id,
        role: 'user',
        locale,
        content: message,
      }).catch(() => undefined)
    }

    const decision = routeIronCoachRequest({
      question: message,
      isOnline,
      forceCloud,
      forceLocal,
      device: {
        supportsLocalInference,
        modelReady: localModelReady,
      },
    })

    if (decision.source === 'local_model') {
      return new Response(
        `${JSON.stringify({
          type: 'meta',
          source: 'local_model',
          reason: decision.reason,
          aiConversationId: currentAIConversationId,
        })}\n`,
        {
          status: 200,
          headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' },
        }
      )
    }

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let finalText = ''
        let context: any = null;
        try {
          // Build context
          let prompt;
          try {
            context = await buildIronCoachContext(user.id, message, currentAIConversationId, typeof body.timeZone === 'string' ? body.timeZone : 'UTC')
            prompt = buildContextPrompt(context, message, locale)
          } catch {
            prompt = {
              system: buildHybridCoachSystemPrompt(locale) + ' Personal records are unavailable. Say so if relevant.',
              user: message,
            }
          }

          controller.enqueue(encodeChunk({
            type: 'meta',
            source: 'cloud_model',
            sessionId: currentSessionId,
            reason: decision.reason,
            aiConversationId: currentAIConversationId || undefined,
          }))

          finalText = await streamCloudPrompt({
            prompt: { ...prompt, system: coachScope + '\n' + prompt.system },
            userId: user.id,
            signal: request.signal,
            locale,
            userQuestion: message,
            onToken: token => controller.enqueue(encodeChunk({ type: 'token', token })),
          })
          request.signal.throwIfAborted()
          await sb.from('chat_messages').insert({
            session_id: currentSessionId,
            role: 'assistant',
            content: wrapAssistantContent(finalText, 'cloud_model', decision.reason),
          })

          if (currentAIConversationId) {
            await saveAIMessage({
              conversationId: currentAIConversationId,
              userId: user.id,
              role: 'assistant',
              locale,
              content: finalText,
              source: 'cloud_model',
              routingReason: decision.reason,
              confidence: 0.82,
              retrievalMetadata: {
                retrievalCount: context?.retrievalContext?.length ?? 0,
                ragCount: context?.ragSnippets?.length ?? 0,
                memoryCount: context?.memoryContext?.length ?? 0,
                transport: 'stream',
              },
            }).catch(() => undefined)

            await updateAIConversationTouch(currentAIConversationId, 'cloud_model').catch(() => undefined)
          }

          await sb
            .from('chat_sessions')
            .update({ updated_at: new Date().toISOString() })
            .eq('id', currentSessionId)

          controller.enqueue(encodeChunk({ type: 'done', source: 'cloud_model' }))
          controller.close()
        } catch (error) {
          if (request.signal.aborted) { controller.close(); return }
          controller.enqueue(encodeChunk({ type: 'error', error: 'Coach unavailable' }))
          controller.close()
        }
      }
    })

    return new Response(stream, {
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'private, no-store, no-transform',
        Connection: 'keep-alive',
      },
    })
  } catch (error) {
    const normalized = normalizeError(error)
    return new Response(`${JSON.stringify({ type: 'error', error: normalized.message })}\n`, {
      status: normalized.status,
      headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' },
    })
  }
}
