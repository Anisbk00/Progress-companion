import test from 'node:test'
import assert from 'node:assert/strict'
import { activeSeconds, calculateAllMetrics, generateGPX, lapPace, trackedWorkout } from '../src/lib/gps-tracking.ts'

const points = [
  { lat: 0, lon: 0, timestamp: 0, distance: 0 },
  { lat: 0, lon: .005, timestamp: 150000, distance: 500 },
  { lat: 1, lon: .005, timestamp: 240000, distance: 500, segmentStart: true },
  { lat: 1, lon: .01, timestamp: 390000, distance: 1000 },
]

test('pause freezes the clock and resume only adds active time', () => {
  const paused = { status: 'paused', startedAt: 0, totalDuration: 150 }
  assert.equal(activeSeconds(paused, 240000), 150)
  assert.equal(activeSeconds({ ...paused, status: 'active', activeSince: 240000, previousSeconds: 150 }, 390000), 300)
})

test('stopping retains filtered distance and excludes gaps from kilometer pace', () => {
  const metrics = calculateAllMetrics(points)
  assert.equal(metrics.distance, 1000)
  assert.equal(metrics.movingTime, 300)
  assert.equal(metrics.lastKmTime, 300)
  assert.equal(metrics.lastKmPace, 5)
  assert.equal(lapPace(150, 500), 5)
  assert.equal(lapPace(5, 0), null)
})

test('walking counts as motion', () => {
  assert.equal(calculateAllMetrics([points[0], { lat: 0, lon: .0001, timestamp: 10000 }]).movingTime, 10)
})

test('export and storage preserve separate segments and the real stop time', () => {
  assert.equal(generateGPX(points).match(/<trkseg>/g).length, 2)
  const data = trackedWorkout({ points, laps: [], startedAt: 0, stoppedAt: 390000, totalDuration: 300, calories: 15 })
  assert.equal(data.routeData.points[2].segmentStart, true)
  assert.equal(data.activeDuration, 300)
  assert.equal(data.durationMinutes, 5)
  assert.equal(Date.parse(data.completedAt), 390000)
})
