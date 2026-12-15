import test from 'node:test'
import assert from 'node:assert/strict'
import { readCoachStream } from '../src/lib/iron-coach/read-stream.ts'
import { buildHybridCoachSystemPrompt, buildHybridCoachUserPrompt } from '../src/lib/iron-coach/hybrid/prompt-template.ts'

const read = (text, cb = () => {}) =>
  readCoachStream(new Response(text).body, new AbortController().signal, cb)

test('chat preserves session IDs and split Arabic text without a trailing newline', async () => {
  const events = []
  const bytes = new TextEncoder().encode('{"type":"meta","sessionId":"s"}\n{"type":"token","token":"أهلا"}\n{"type":"done"}')
  const stream = new ReadableStream({ start(c) {
    for (const byte of bytes) c.enqueue(Uint8Array.of(byte))
    c.close()
  } })
  await readCoachStream(stream, new AbortController().signal, event => events.push(event))
  assert.equal(events[0].sessionId, 's')
  assert.equal(events[1].token, 'أهلا')
})

test('incomplete, malformed, empty and failed replies reject', async () => {
  for (const body of ['', 'bad', '{"type":"done"}', '{"type":"token","token":"partial"}',
    '{"type":"error","error":"private"}\n{"type":"done"}']) {
    await assert.rejects(read(body), error => !error.message.includes('private'))
  }
})

test('cancellation interrupts a pending read', async () => {
  const controller = new AbortController()
  const stream = new ReadableStream()
  const response = readCoachStream(stream, controller.signal, () => {})
  controller.abort()
  await assert.rejects(response, { name: 'AbortError' })
  assert.equal(stream.locked, false)
})

test('prompt respects language, tone, personal records and local date', () => {
  assert.match(buildHybridCoachSystemPrompt('fr', 'supportive'), /French.*encouraging/)
  assert.match(buildHybridCoachSystemPrompt('ar', 'aggressive'), /Tunisian.*direct/)
  const prompt = buildHybridCoachUserPrompt({
    context: {localDate:'2026-03-01', userProfile:{name:'A', allergies:['peanuts']},
      dailyNutritionSummaries:[{date:'2026-03-01',totalCalories:800,totalProtein:50,totalCarbs:80,totalFat:20}],
      recentChatHistory:[{role:'user',content:'morning training'}]},
    question:'What about lunch?', memory:[{key:'preference',value:'vegetarian',confidence:0.9},
      {key:'old',value:'discarded',confidence:0.1}], ragSnippets:[]
  })
  for (const fact of ['peanuts','vegetarian','morning training','TODAY (2026-03-01): 800']) assert.ok(prompt.includes(fact))
  assert.ok(!prompt.includes('discarded'))
})
