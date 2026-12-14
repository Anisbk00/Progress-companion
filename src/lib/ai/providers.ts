// Fixed server-side destinations. Never accept URLs or provider names from a client.
export const MODEL_NAME = 'openai/gpt-oss-120b'
export const FAST_MODEL = 'openai/gpt-oss-20b'
export const VISION_MODEL = 'qwen/qwen3.8-27b'
const CF_CHAT = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
const CF_EMBED = '@cf/qwen/qwen3-embedding-0.6b'
const FREE = 'openrouter/free'
const GROQ = 'https://api.groq.com/openai/v1/chat/completions'

function cloudflare() {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID
  const key = process.env.CLOUDFLARE_AI_TOKEN
  if (account && /^[a-f0-9]{32}$/i.test(account) && key)
    return { base: `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1`, key }
}

export function embeddingEnabled() {
  return process.env.AI_CF_EMBEDDINGS === 'true' && !!cloudflare()
}

function post(url: string, key: string, body: object, signal: AbortSignal) {
  return fetch(url, {
    method: 'POST', signal, redirect: 'error', cache: 'no-store',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export async function createEmbeddings(texts: string[]): Promise<number[][]> {
  const empty = () => texts.map(() => [])
  const cf = cloudflare()
  if (!cf || !embeddingEnabled() || !texts.length || texts.length > 32 ||
      texts.some(t => !t.trim() || t.length > 8192)) return empty()
  try {
    const response = await post(cf.base + '/embeddings', cf.key,
      { model: CF_EMBED, input: texts }, AbortSignal.timeout(8000))
    if (!response.ok) return empty()
    const { data } = await response.json()
    if (!Array.isArray(data) || data.length !== texts.length) return empty()
    const vectors: number[][] = []
    for (const [i, row] of data.entries()) {
      const index = row.index ?? i
      const v = row.embedding
      if (!Number.isInteger(index) || index < 0 || index >= texts.length || vectors[index] ||
          !Array.isArray(v) || v.length !== 1024 || !v.every(Number.isFinite) ||
          !v.some((n: number) => n !== 0)) return empty()
      vectors[index] = v
    }
    return vectors
  } catch { return empty() }
}

export async function createEmbedding(text: string) {
  return (await createEmbeddings([text]))[0]
}

function targets(preferred?: string, quick = false) {
  const key = process.env.GROQ_API_KEY
  const list: { url: string; key: string; model: string }[] = []
  if (preferred && ![MODEL_NAME, FAST_MODEL, VISION_MODEL].includes(preferred))
    throw new Error('Unsupported AI model')
  const order = quick ? [FAST_MODEL, MODEL_NAME] : [MODEL_NAME, FAST_MODEL]
  if (key) for (const model of preferred ? [preferred] : order)
    list.push({ url: GROQ, key, model })
  if (preferred) return list
  const cf = cloudflare()
  if (cf && process.env.AI_CF_TEXT === 'true')
    list.push({ url: cf.base + '/chat/completions', key: cf.key, model: CF_CHAT })
  const router = process.env.OPENROUTER_API_KEY
  if (router && process.env.AI_OPENROUTER_TEXT === 'true')
    list.push({ url: 'https://openrouter.ai/api/v1/chat/completions', key: router, model: FREE })
  return list
}

export const hasTextProvider = () => targets().length > 0

type Options = {
  messages: { role: string; content: unknown }[]
  temperature: number
  max_tokens: number
  stream: boolean
}

export async function completion(body: Options, preferred?: string, timeout = 25000, signal?: AbortSignal) {
  const vision = preferred === VISION_MODEL
  if (!vision && body.messages.some(m => typeof m.content !== 'string'))
    throw new Error('Text messages required')
  const deadline = AbortSignal.timeout(timeout)
  const stop = signal ? AbortSignal.any([signal, deadline]) : deadline
  let status = 503
  for (const { url, key, model } of targets(preferred, body.max_tokens <= 128)) {
    stop.throwIfAborted()
    const extra = vision ? { reasoning_effort: 'none' } :
      url === GROQ ? { reasoning_effort: 'low', include_reasoning: false,
        max_tokens: Math.min(4096, body.max_tokens + 256) } :
      model === FREE ? { provider: { data_collection: 'deny', max_price: { prompt: 0, completion: 0 } } } : {}
    try {
      const response = await post(url, key, { ...body, model, ...extra }, stop)
      if (response.ok) return response
      status = response.status
      await response.body?.cancel().catch(() => {})
      if (status !== 429 && status !== 408 && status < 500) break
    } catch {
      stop.throwIfAborted()
      status = 503
    }
  }
  throw new Error('AI API error ' + status)
}

// Once a stream starts, never replay the prompt on another provider.
export async function* tokens(response: Response) {
  const reader = response.body?.getReader()
  if (!reader) throw new Error('No AI stream')
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split('\n')
      buffer = done ? '' : lines.pop() || ''
      for (const line of lines) {
        if (!line.startsWith('data:')) continue
        const data = line.slice(5).trim()
        if (data === '[DONE]') return
        if (!data) continue
        let chunk
        try { chunk = JSON.parse(data) } catch { throw new Error('Invalid AI stream') }
        if (chunk.error) throw new Error('AI stream interrupted')
        const text = chunk.choices?.[0]?.delta?.content
        if (typeof text === 'string' && text) yield text
      }
      if (done) return
    }
  } finally { await reader.cancel().catch(() => {}) }
}
