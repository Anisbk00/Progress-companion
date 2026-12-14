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

import { routeGeometry } from '../src/components/fitness/live-map-motion.ts'
import { calculateTotalDistance } from '../src/lib/gps-tracking.ts'

const reading = (time, lon, accuracy = 4) => ({
  lat: 48, lon, timestamp: time * 1000, speed: null, heading: null, altitude: null, accuracy,
})

test('two precise fixes recover from a far-off start without a false sprint', () => {
  const gps = new GPSFusionEngine()
  const origin = gps.processGPS(reading(1, 2.4, 45))
  assert.equal(gps.processGPS(reading(2, 2.37)), null)
  const recovered = gps.processGPS(reading(3, 2.37004))
  assert.equal(recovered.segmentStart, true)
  assert.equal(recovered.accuracy, 4)
  assert.equal(recovered.lon, 2.37004)
  assert.equal(gps.getTotalDistance(), 0)
  assert.equal(calculateTotalDistance([origin, recovered]), 0)
})

test('one jump and a stale reading cannot move the dot', () => {
  const gps = new GPSFusionEngine()
  gps.processGPS(reading(10, 2))
  assert.equal(gps.processGPS(reading(11, 3)), null)
  assert.equal(gps.processGPS(reading(8, 3)), null)
  assert.equal(gps.getCurrentState().lon, 2)
  assert.ok(gps.processGPS(reading(12, 2.00004)).lon < 2.00005)
})

test('GPS gaps split the line and preserve distance on either side', () => {
  const gps = new GPSFusionEngine()
  const points = [reading(1, 2), reading(2, 2.00004), reading(30, 2.01),
    reading(31, 2.01004), reading(32, 2.01008)].map(x => gps.processGPS(x)).filter(Boolean)
  const geometry = routeGeometry(points)
  assert.deepEqual(geometry.coordinates.map(line => line.length), [2,2])
  assert.ok(calculateTotalDistance(points) < 10)
})

test('gravity in device coordinates does not move a stationary runner', () => {
  const gps = new GPSFusionEngine()
  for (let second = 1; second <= 30; second++) {
    gps.processIMU({accelerationX: 9.81, accelerationY: 0, accelerationZ: 0,
      rotationAlpha: 0, rotationBeta: 0, rotationGamma: 0, timestamp: second * 1000})
    gps.processGPS(reading(second, 2))
  }
  assert.equal(gps.getTotalDistance(), 0)
  assert.equal(gps.getCurrentState().lon, 2)
})
