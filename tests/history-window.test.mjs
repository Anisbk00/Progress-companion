import test from 'node:test'
import assert from 'node:assert/strict'
import { localDay, readTrainingHistory, trainingSummary, nextSessions } from '../src/lib/iron-coach/training-summary.ts'

const day = localDay('Europe/Paris')
const now = new Date('2026-10-26T12:00:00Z')
const today = day(now.toISOString())
const lift = logged_at => Object.freeze({ logged_at, exercise_name: 'Row', weight_kg: 50, sets: 3, reps: 8, rpe: 6 })

// The fake exposes only reads. Any attempt to write fails immediately.
function database(rows, pages) {
  return { from(table) {
    const field = table === 'workouts' ? 'started_at' : 'logged_at'
    return {
      select() { return this },
      eq(key, value) { assert.deepEqual([key,value],['user_id','owner']); return this },
      gte(key, value) { assert.equal(key,field); assert.ok(Date.parse(value) <= Date.parse('2026-09-26T22:00:00Z')); return this },
      lte(key, value) { assert.deepEqual([key,value],[field,now.toISOString()]); return this },
      order() { return this },
      range(start,end) { pages.push(start); return { data:rows.slice(start,end+1) } },
    }
  } }
}

test('reads only 30 local dates across DST, excluding invalid and future timestamps',async()=>{
  for (const table of ['workouts','weight_progress_logs']) {
    const field = table === 'workouts' ? 'started_at' : 'logged_at'
    const rows = ['2026-10-26T13:00:00Z',now.toISOString(),'2026-09-26T22:00:00Z','2026-09-26T21:59:59Z','invalid']
      .map(value => Object.freeze({[field]:value}))
    const { data } = await readTrainingHistory(database(rows,[]),'owner',table,day,now)
    assert.deepEqual(data,rows.slice(1,3))
  }
})

test('reads past row 500 without changing any source records',async()=>{
  const rows = Object.freeze([...Array(500).fill(lift(now.toISOString())),lift('2026-10-20T08:00:00Z')])
  const pages = []
  const {data} = await readTrainingHistory(database(rows,pages),'owner','weight_progress_logs',day,now)
  assert.deepEqual(pages,[0,500])
  assert.equal(data.length,501)
  assert.equal(nextSessions(data,day,today).get('row').reason,'reps')
  assert.equal(rows[0].reps,8)
})

test('14 days is eligible, 15 days cannot drive an increase or a stale Planner target',()=>{
  const cutoff = lift('2026-10-12T08:00:00Z')
  const stale = lift('2026-10-11T08:00:00Z')
  const latest = lift(now.toISOString())
  assert.ok(nextSessions([cutoff],day,today).has('row'))
  assert.equal(nextSessions([latest,stale],day,today).get('row').reason,'repeat')
  const summary = trainingSummary([], [stale], day,today)
  assert.equal(summary.days,1)
  assert.deepEqual(summary.lifts,[])
})

test('expired records cannot change best weight, PR or training frequency',()=>{
  const old = {...lift('2026-09-26T08:00:00Z'),weight_kg:100,is_pr:true}
  const summary = trainingSummary([], [old,lift(now.toISOString())],day,today)
  assert.equal(summary.days,1)
  assert.equal(summary.lifts[0].bestKg,50)
  assert.equal(summary.lifts[0].record,null)
})
