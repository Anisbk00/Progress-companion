import test from 'node:test'
import assert from 'node:assert/strict'
import { retarget, sample, validFix } from '../src/components/fitness/live-map-motion.ts'

const start = { lat: 48, lon: 2 }
const end = { lat: 48.0001, lon: 2 }
const initial = retarget(null, start, 10, false)
const moving = retarget(initial, end, 1010, false)

test('first fix is immediate, including zero coordinates', () => {
  assert.ok(validFix({ lat: 0, lon: 0 }))
  assert.deepEqual(sample(initial, 10), start)
  for (const bad of [null, {lat:NaN,lon:1}, {lat:91,lon:0}, {lat:0,lon:181}])
    assert.equal(validFix(bad), false)
})
test('animate between fixes without predicting beyond the last point', () => {
  const mid = sample(moving, 1460)
  assert.ok(mid.lat > start.lat && mid.lat < end.lat)
  assert.deepEqual(sample(moving, 60000), end)
})
test('a new fix starts from the visible position', () => {
  const next = retarget(moving, start, 1250, false)
  assert.deepEqual(sample(next, 1250), sample(moving, 1250))
})
test('reduced motion and long gaps snap to actual coordinates', () => {
  assert.deepEqual(sample(retarget(initial, end, 1010, true), 1010), end)
  assert.deepEqual(sample(retarget(initial, end, 8000, false), 8000), end)
})

import { GPSFusionEngine } from '../src/lib/gps-fusion-engine.ts'

for (const axis of ['lat', 'lon']) {
  for (const interval of [1, 2]) {
    test('running along ' + axis + ' at ' + interval + 's intervals keeps the route moving', () => {
      const engine = new GPSFusionEngine()
      for (let i = 0; i <= 30; i++) {
        const timestamp = 100000 + i * interval * 1000
        const fix = { lat: 0, lon: 0, timestamp, altitude: null, heading: null,
          accuracy: 4, speed: interval === 1 ? 3 : null }
        fix[axis] = i * 3 * interval / 111195
        const state = engine.processGPS(fix)
        assert.equal(state.timestamp, timestamp)
        if (i >= 6) assert.ok(state.speed > 0.3 && state.speed < 5)
      }
      assert.ok(Math.abs(engine.getTotalDistance() - 90 * interval) < 6)
    })
  }
}
test('stationary fixes and an isolated impossible jump add no distance', () => {
  const engine = new GPSFusionEngine()
  const fix = {...start, accuracy: 4, speed: 0, heading: null, altitude: null}
  for (let i = 1; i <= 10; i++) engine.processGPS({...fix, timestamp: i * 1000})
  engine.processGPS({...fix, timestamp: 11000, lon: 3})
  assert.equal(engine.getTotalDistance(), 0)
  assert.equal(engine.getCurrentState().timestamp, 10000)
})
