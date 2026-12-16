import test from 'node:test'
import assert from 'node:assert/strict'
import { localDay, nextSessions, trainingSummary } from '../src/lib/iron-coach/training-summary.ts'

const day = localDay('Europe/Paris')
const today = '2026-12-16'
const row = { exercise_name:'Row', weight_kg:50, max_weight_kg:80, sets:3, reps:10, rpe:6, logged_at:'2026-12-16T08:30:00Z' }
const prev = { ...row, exercise_name:' ROW ', logged_at:'2026-12-11T12:00:00Z' }
const suggest = (...logs) => nextSessions(logs,day,today).get('row')

test('two matching sessions add one rep and Planner sees the same target',()=>{
  const result = suggest(prev,row)
  assert.deepEqual(result,{kg:50,sets:3,reps:11,reason:'reps'})
  assert.deepEqual(trainingSummary([], [row,prev],day,today).lifts[0].nextSession,result)
})
test('top of range adds a bounded load to the working weight only',()=>{
  for (const [weight_kg,kg] of [[10,10.5],[35,36.5],[120,122.5]]) {
    const set = {weight_kg,reps:12,rpe:null,effort_level:'moderate'}
    assert.deepEqual(suggest({...row,...set},{...prev,...set}),{kg,sets:3,reps:10,reason:'load'})
  }
})
test('one session, same local day, harder prior session or different lift cannot trigger a raise',()=>{
  for (const other of [[],[{...prev,logged_at:'2026-12-15T23:30:00Z'}],[{...prev,rpe:9}],[{...prev,exercise_name:'Bench'}],[{...prev,sets:2}]]) {
    assert.equal(suggest(row,...other).reason,'repeat')
  }
})
test('missing effort, high RPE and failure take precedence',()=>{
  assert.equal(suggest({...row,rpe:null},prev).reason,'effort')
  assert.equal(suggest({...row,effort_level:'hard'},prev).reason,'hold')
  assert.deepEqual(suggest({...row,rpe:9},prev),{kg:50,sets:2,reps:10,reason:'recover'})
  assert.equal(suggest({...row,effort_level:'failure',sets:1},prev).reps,9)
})
test('stale or invalid lifts and single reps are excluded',()=>{
  for (const change of [{logged_at:'2026-11-25'},{logged_at:'invalid'},{weight_kg:0},{reps:1},{sets:0}]) {
    assert.equal(suggest({...row,...change}),undefined)
  }
})
