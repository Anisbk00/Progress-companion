import test from 'node:test'
import assert from 'node:assert/strict'
import { changedSettings, mergeSettings } from '../src/lib/settings-queue.ts'

test('switches send only the changed preference', () => {
  const before = { notifications: { soundEnabled: true, push_enabled: true } }
  assert.deepEqual(changedSettings(before, {
    notifications: { soundEnabled: false, push_enabled: true }
  }), { notifications: { soundEnabled: false } })
  assert.deepEqual(changedSettings(before, before), {})
})

test('rolling back one pending toggle preserves a later change', () => {
  const confirmed = { user_id: 'a', notifications: { push_enabled: true, soundEnabled: true } }
  const first = mergeSettings(confirmed, { notifications: { push_enabled: false } })
  const second = changedSettings(first, { notifications: { push_enabled: false, soundEnabled: false } })
  assert.deepEqual(mergeSettings(confirmed, second).notifications, { push_enabled: true, soundEnabled: false })
  assert.equal(confirmed.notifications.soundEnabled, true)
})

test('a map preference leaves custom nutrition and hydration settings intact', () => {
  const original = { map_storage: { custom_calorie_target: 2100, custom_water_target_ml: 2000 } }
  const result = mergeSettings(original, { map_storage: { wifi_only_downloads: false } })
  assert.deepEqual(result.map_storage, { ...original.map_storage, wifi_only_downloads: false })
})
