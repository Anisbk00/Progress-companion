import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { localDay, trainingSummary, estimatedMax } from '../src/lib/iron-coach/training-summary.ts'

const source = readFileSync(new URL('../src/app/api/iron-coach/weekly-planner/route.ts',import.meta.url),'utf8')
function getFunction(name, end) {
  const start = source.indexOf('function '+name)
  const js = ts.transpile(source.slice(start,source.indexOf('function '+end,start)),{target:ts.ScriptTarget.ES2022})
  return Function(js+';return '+name)()
}
const prompt = getFunction('buildPrecisionWeeklyPlanPrompt','extractJSON')
const fallback = getFunction('generateFallbackPlan','requestPlan')
const profile = {profile:{name:'Example',primary_goal:'strength'}, targets:{daily_calories:2200,daily_protein:110},
  activeGoals:[{type:'strength'}], workoutPatterns:{recent_workouts:[],workout_frequency_per_week:3},
  nutritionPatterns:{most_common_foods:[]},sleepPatterns:{},bodyMetrics:{},momentum:{}}

test('training and progress on one local day count once and peak load stays separate',()=>{
  const row = {exercise_name:'Row',weight_kg:50,reps:8,sets:3,logged_at:'2026-12-14T23:30:00Z'}
  const result = trainingSummary([{started_at:'2026-12-15T10:00:00Z'}],[row,
    {...row,exercise_name:' row ',weight_kg:55,is_pr:true,pr_type:'weight',logged_at:'2026-12-11T08:00:00Z'}],
    localDay('Europe/Paris'),'2026-12-15')
  assert.equal(result.recent,2)
  assert.equal(result.lifts.length,1)
  assert.equal(result.lifts[0].latestKg,50)
  assert.equal(result.lifts[0].bestKg,55)
  const {userPrompt} = prompt({...profile,evidence:result},'2026-12-14','2026-12-20')
  for (const field of ['weight on 2026-12-11','strength','Sleep: unknown','Nutrition: unknown','"latestKg":50']) assert.ok(userPrompt.includes(field),field)
})
test('fallback keeps each planned workout through rest days',()=>{
  for (let planned=1;planned<=6;planned++) {
    const plan=fallback({...profile,evidence:{planned}},'2026-12-14','2026-12-20')
    assert.equal(plan.daily_plan.length,7)
    assert.equal(plan.daily_plan.filter(day=>day.workout).length,planned)
    assert.equal(plan.weekly_overview.total_rest_days,7-planned)
  }
})
test('no logs use a three-day default and leave history unknown',()=>{
  const summary=trainingSummary([],[],localDay('invalid'),'2026-12-15')
  assert.equal(summary.planned,3)
  assert.match(prompt({...profile,evidence:summary},'2026-12-14','2026-12-20').userPrompt,/Training days: unknown/)
})
test('one rep retains the actual load and high rep sets skip estimates',()=>{
  assert.equal(estimatedMax(90,1),90)
  assert.equal(estimatedMax(90,5),105)
  assert.equal(estimatedMax(90,31),null)
})
