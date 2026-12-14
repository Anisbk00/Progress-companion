import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { completion, tokens, createEmbedding, createEmbeddings, MODEL_NAME, FAST_MODEL, VISION_MODEL } from '../src/lib/ai/providers.ts'
import { allowCoachRequest } from '../src/lib/ai/coach-limit.ts'

const body = { messages: [{ role: 'user', content: 'hello' }], temperature: 0.2, max_tokens: 300, stream: false }
const original = process.env
const realFetch = globalThis.fetch
let calls
beforeEach(() => {
  process.env = { GROQ_API_KEY: 'test', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32),
    CLOUDFLARE_AI_TOKEN: 'cf', OPENROUTER_API_KEY: 'or' }
  calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url, ...JSON.parse(init.body), key: init.headers.Authorization })
    return new Response(null, { status: 429 })
  }
})
afterEach(() => { process.env = original; globalThis.fetch = realFetch })

test('default stays on Groq despite other credentials', async () => {
  await assert.rejects(completion(body), /429/)
  assert.deepEqual(calls.map(c => c.model), [MODEL_NAME, FAST_MODEL])
})
test('opt-in fallback uses separate keys and only free router', async () => {
  process.env.AI_CF_TEXT = process.env.AI_OPENROUTER_TEXT = 'true'
  await assert.rejects(completion(body), /429/)
  assert.deepEqual(calls.map(c => c.key), ['Bearer test','Bearer test','Bearer cf','Bearer or'])
  assert.equal(calls[3].model, 'openrouter/free')
  assert.equal(calls[3].provider.max_price.completion, 0)
})
test('photos cannot reach text fallbacks', async () => {
  process.env.AI_CF_TEXT = process.env.AI_OPENROUTER_TEXT = 'true'
  const image = { ...body, messages: [{ role: 'user', content: [{type:'image_url'}] }] }
  await assert.rejects(completion(image), /Text messages/)
  await assert.rejects(completion(image, VISION_MODEL), /429/)
  assert.deepEqual(calls.map(c=>c.model), [VISION_MODEL])
})
test('reject arbitrary model and cancelled request before fetch', async () => {
  await assert.rejects(completion(body, 'paid-model'), /Unsupported/)
  await assert.rejects(completion(body, undefined, 500, AbortSignal.abort()), {name:'AbortError'})
  assert.equal(calls.length, 0)
})
test('no retry or upstream detail disclosure on bad credentials', async () => {
  let n = 0
  globalThis.fetch = async () => { n++; return new Response('private', {status:401}) }
  await assert.rejects(completion(body), {message:'AI API error 401'})
  assert.equal(n, 1)
})
test('read split SSE, omit reasoning, preserve final unterminated line', async () => {
  const response = new Response(new ReadableStream({ start(c) {
    for (const part of ['data: {"choices":[{"delta":{"reasoning":"private"}}]}\n','data: {"cho','ices":[{"delta":{"content":"hi"}}]}'])
      c.enqueue(new TextEncoder().encode(part))
    c.close()
  }}))
  assert.deepEqual(await Array.fromAsync(tokens(response)), ['hi'])
})
test('stream failure never replays text', async () => {
  let n = 0
  globalThis.fetch = async () => { n++; return new Response('data: {"choices":[{"delta":{"content":"hi"}}]}\ndata: {"error":true}\n') }
  const stream = tokens(await completion({...body,stream:true}))
  assert.equal((await stream.next()).value, 'hi')
  await assert.rejects(stream.next(), /interrupted/)
  assert.equal(n, 1)
})
test('embeddings opt in and validate dimensions and ordering', async () => {
  assert.deepEqual(await createEmbedding('test'), [])
  assert.equal(calls.length, 0)
  process.env.AI_CF_EMBEDDINGS = 'true'
  globalThis.fetch = async () => Response.json({ data: [{embedding:[1]}] })
  assert.deepEqual(await createEmbedding('test'), [])
  globalThis.fetch = async () => Response.json({ data: [1,0].map(index => ({index,embedding:Array(1024).fill(index+1)})) })
  assert.deepEqual((await createEmbeddings(['a','b'])).map(v=>v[0]), [1,2])
})
test('chat limit isolates users and resets at UTC midnight', () => {
  for (let i=0;i<20;i++) assert.ok(allowCoachRequest('a',0))
  assert.equal(allowCoachRequest('a',0),false)
  assert.ok(allowCoachRequest('b',0))
  assert.ok(allowCoachRequest('a',86400000))
})
test('quick requests prefer 20B and stop at first success', async () => {
  let n = 0
  globalThis.fetch = async (_, init) => {
    n++
    return Response.json(JSON.parse(init.body))
  }
  const response = await completion({...body,max_tokens:128})
  assert.equal((await response.json()).model, FAST_MODEL)
  assert.equal(n, 1)
})
test('unconfigured providers make no requests', async () => {
  delete process.env.GROQ_API_KEY
  await assert.rejects(completion(body), /503/)
  assert.equal(calls.length, 0)
})
test('network failure falls through to a working provider', async () => {
  let n = 0
  globalThis.fetch = async () => {
    if (++n === 1) throw new TypeError('network')
    return new Response('ok')
  }
  assert.equal(await (await completion(body)).text(), 'ok')
  assert.equal(n, 2)
})
