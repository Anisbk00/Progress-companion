import test from 'node:test'
import assert from 'node:assert/strict'
import {applyOptions,parseOptions,suggestPlan,goals,diets,spreadDays,durations,cardioTimes,preferencePrompt} from '../src/lib/iron-coach/plan-options.ts'

function week(days) {
  return {daily_plan:Array.from({length:7},(_,i)=>({
    date:'2026-01-'+String(5+i).padStart(2,'0'),is_workout_day:days.includes(i),
    workout:days.includes(i)?{focus:'Row',exercises:[{name:'Row'}]}:null,
    nutrition:{target_calories:2200,meals:Array.from({length:4},()=>({foods:['Chicken']}))}
  }))}
}

test('invalid input, duplicate days and impossible cardio are rejected',()=>{
  for (const change of [{place:"other"},{days:[]},{days:[0,0]},{days:[7]},{days:[1.2]},{days:spreadDays(7)},{diet:'other'},{goal:'other'},{minutes:35},{minutes:30,cardio:15},{cardio:-1}]) {
    assert.equal(parseOptions({...suggestPlan(),...change}),null)
  }
  assert.equal(parseOptions(null),null)
})

test('AI schedule conflicts and fallback plans respect every allowed preference combination',()=>{
  for (let count=1;count<=6;count++) for(const goal of goals) for(const diet of diets)
  for(const minutes of durations) for(const cardio of cardioTimes) {
    if(minutes-cardio<20) continue
    const days=spreadDays(count).map(d=>(d+1)%7).sort((a,b)=>a-b)
    const options=parseOptions({goal,diet,minutes,cardio,days})
    assert.ok(options)
    const base=week(spreadDays(count))
    for(const input of [base,week([0,2,4])]) {
      const result=applyOptions(input,base,options)
      assert.equal(result.daily_plan.length,7)
      assert.equal(result.weekly_overview.total_rest_days,7-count)
      assert.deepEqual(result.preferences,options)
      for(const [i,d] of result.daily_plan.entries()) {
        assert.equal(!!d.workout,days.includes(i))
        if(d.workout){
          assert.equal(d.workout.cardio_minutes,cardio)
          assert.equal(d.workout.duration_minutes,minutes)
        }
        assert.equal(d.nutrition.target_calories,2200)
        if(diet!=='balanced') assert.doesNotMatch(JSON.stringify(d.nutrition),/chicken/i)
        if(diet==='vegan') assert.doesNotMatch(JSON.stringify(d.nutrition),/egg|fish|tuna|salmon|cheese|whey/i)
      }
    }
  }
})

test('suggested settings and explicit weekdays reach the prompt',()=>{
  const selected=suggestPlan('muscle_gain',4,58)
  assert.equal(selected.minutes,60)
  assert.equal(selected.days.length,4)
  assert.match(preferencePrompt({...selected,days:[1,6]}),/Tuesday, Sunday/)
  assert.match(preferencePrompt(selected),/muscle_gain/)
})

test('home training replaces machine exercises and instructions even in aligned AI plans',()=>{
  const options = {...suggestPlan(),place:'home'}
  const ai = week(options.days)
  ai.daily_plan[0].workout.exercises = [{name:'Barbell press',weight_kg:80}]
  ai.daily_plan[0].coach_message='Use a barbell'
  const result=applyOptions(ai,week(options.days),options)
  assert.doesNotMatch(JSON.stringify(result.daily_plan),/barbell/i)
  assert.ok(result.daily_plan[0].workout.exercises.every(e=>e.weight_kg===0))
})
