import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localFoodDay, parseGrams, portionRatio, supplementRange } from '../src/lib/food-log-helpers.ts'

test('editing the same portion preserves fractional nutrients', () => {
  for (const grams of [0.5, 37, 125, 250]) {
    assert.equal(3.47 * portionRatio(grams, grams), 3.47)
    assert.equal(3.47 * portionRatio(grams / 2, grams), 1.735)
  }
  assert.equal(160 * portionRatio(125, 100), 200)
})

test('barcode quantities support decimal commas and reject invalid input', () => {
  assert.equal(parseGrams(' 12,5 '), 12.5)
  assert.equal(parseGrams('0.25'), 0.25)
  for (const value of ['', '0', '-1', 'Infinity', '12g', '1.2.3', '1e99']) {
    assert.equal(parseGrams(value), 0)
  }
  assert.equal(portionRatio(3, 0), 0)
  assert.equal(portionRatio(Infinity, 1), 0)
})

test('local history covers both sides of midnight and daylight saving changes', () => {
  const prior = process.env.TZ
  try {
    for (const [zone, day, first, last] of [
      ['Europe/Paris', '2026-03-29', '2026-03-28', '2026-03-29'],
      ['America/New_York', '2026-11-01', '2026-11-01', '2026-11-02'],
      ['Africa/Tunis', '2026-01-01', '2025-12-31', '2026-01-01'],
    ]) {
      process.env.TZ = zone
      assert.equal(localFoodDay(new Date(day + 'T00:01:00')), day)
      assert.equal(localFoodDay(new Date(day + 'T23:59:59')), day)
      assert.equal(supplementRange(day), '/api/supplement-log?startDate=' + first + '&endDate=' + last)
    }
  } finally {
    if (prior === undefined) delete process.env.TZ
    else process.env.TZ = prior
  }
})
