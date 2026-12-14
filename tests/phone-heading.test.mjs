import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compassReading, stepHeading, watchPhoneHeading, requestPhoneHeading } from '../src/components/fitness/phone-heading.ts'

test('north crossing takes the short arc in both directions', () => {
  const cw = stepHeading(359, 1, 16)
  const ccw = stepHeading(1, 359, 16)
  assert.ok(cw > 359 && cw < 361)
  assert.ok(ccw > -1 && ccw < 1)
  assert.equal(stepHeading(359, 1, 16, true), 361)
})
test('same response across frame rates', () => {
  const run = frames => {
    let a = 0
    for (let i=0; i<frames; i++) a = stepHeading(a, 90, 200 / frames)
    return a
  }
  assert.ok(Math.abs(run(6)-run(24)) < 1e-8)
  assert.ok(run(12) > 80 && run(12) < 90)
})
test('iOS headings, Android alpha, landscape and invalid readings', () => {
  assert.deepEqual(compassReading({webkitCompassHeading:350},90),{angle:80,absolute:true})
  assert.equal(compassReading({webkitCompassHeading:10,webkitCompassAccuracy:-1},0),null)
  assert.deepEqual(compassReading({alpha:270,type:'deviceorientationabsolute'},0),{angle:90,absolute:true})
  assert.equal(compassReading({alpha:null},0),null)
  assert.equal(compassReading({alpha:NaN},0),null)
})
test('prefer absolute readings over relative events and detach handlers', () => {
  globalThis.window = Object.assign(new EventTarget(),{screen:{orientation:Object.assign(new EventTarget(),{angle:0})}})
  globalThis.document = new EventTarget()
  const seen = []
  const stop = watchPhoneHeading(a=>seen.push(a))
  const send = (type,alpha)=>window.dispatchEvent(Object.assign(new Event(type),{alpha,absolute:false}))
  send('deviceorientation',30)
  send('deviceorientationabsolute',90)
  send('deviceorientation',300)
  window.screen.orientation.angle = 90
  window.screen.orientation.dispatchEvent(new Event('change'))
  stop()
  send('deviceorientationabsolute',10)
  assert.deepEqual(seen,[330,270,0,null])
  delete globalThis.window
  delete globalThis.document
})
test('sensor permission handles denial without blocking a workout', async () => {
  globalThis.DeviceOrientationEvent = {requestPermission: async ()=>'denied'}
  assert.equal(await requestPhoneHeading(), false)
  globalThis.DeviceOrientationEvent.requestPermission = async ()=>'granted'
  assert.equal(await requestPhoneHeading(), true)
  delete globalThis.DeviceOrientationEvent
})
