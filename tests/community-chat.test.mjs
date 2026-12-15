import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeChat } from '../src/lib/community/chat.ts'

const saved = { community_id: 'a', sender_id: 'me', id: 'm1', client_id: 'r1', content: 'hello' }
const pending = { ...saved, id: 'temp-r1' }

test('a live echo and an HTTP confirmation replace the pending message in either order', () => {
  for (const events of [[pending, saved], [saved, pending], [pending, saved, saved]]) {
    assert.deepEqual(mergeChat('a', events), [saved])
  }
})

test('repeated text and different senders are separate messages', () => {
  const events = [saved, { ...saved, id: 'm2', client_id: 'r2' }, { ...saved, id: 'm3', sender_id: 'friend' }]
  assert.deepEqual(mergeChat('a', events), events)
})

test('overlapping pages drop repeated IDs and other communities', () => {
  const older = { ...saved, id: 'm0', client_id: null }
  const other = { ...saved, community_id: 'b' }
  assert.deepEqual(mergeChat('a', [other, saved, older, older]), [saved, older])
})
