export const goals = ['fitness', 'strength', 'muscle_gain', 'fat_loss', 'endurance'] as const
export const diets = ['balanced', 'mediterranean', 'vegetarian', 'vegan', 'pescatarian'] as const
export const durations = [30, 45, 60, 75, 90]
export const cardioTimes = [0, 10, 15, 20, 30, 45]
export const weekdays = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']

export type PlanOptions = {
  goal: typeof goals[number]
  diet: typeof diets[number]
  place: 'gym' | 'home'
  days: number[]
  minutes: number
  cardio: number
}

export function parseOptions(value: unknown): PlanOptions | null {
  if (!value || typeof value !== 'object') return null
  const { goal, diet, days, minutes, cardio, place = 'gym' } = value as PlanOptions
  if ((place !== 'gym' && place !== 'home') || !goals.includes(goal) || !diets.includes(diet) || !Array.isArray(days) ||
      days.length < 1 || days.length > 6 || new Set(days).size !== days.length ||
      days.some(d => !Number.isInteger(d) || d < 0 || d > 6) ||
      !durations.includes(minutes) || !cardioTimes.includes(cardio) || minutes - cardio < 20) return null
  return { goal, diet, place, days: [...days].sort((a,b) => a-b), minutes, cardio }
}

export function spreadDays(count: number) {
  return Array.from({length: count}, (_, i) => Math.floor(i * 7 / count))
}

export function suggestPlan(goal = '', count = 3, duration = 45): PlanOptions {
  const focus = /muscle|bulk|hypertrophy/.test(goal) ? 'muscle_gain' : /strength|power/.test(goal) ? 'strength'
    : /lose|loss|cut/.test(goal) ? 'fat_loss' : /endurance|cardio/.test(goal) ? 'endurance' : 'fitness'
  const minutes = durations.reduce((a,b) => Math.abs(b-duration) < Math.abs(a-duration) ? b : a)
  return { goal: focus, diet: 'balanced', place:'gym', days: spreadDays(count), minutes,
    cardio: focus === 'endurance' && minutes >= 45 ? 20 : 10 }
}

export function preferencePrompt(o: PlanOptions) {
  return `These confirmed choices override historical preferences. Goal: ${o.goal}. Location: ${o.place === 'home' ? 'home, bodyweight movements only without any equipment' : 'gym'}. Train only on ${o.days.map(d=>weekdays[d]).join(', ')}. All other days are rest days. Each session lasts ${o.minutes} minutes INCLUDING ${o.cardio} minutes of cardio. Allocate ${o.minutes-o.cardio} minutes to other training. Cardio is added separately, so omit cardio exercises from the strength list. Follow a ${o.diet} diet every day. Retain the supplied nutrition targets. Do not prescribe meals or supplements in coach messages.`
}

// Meal ideas have no invented serving sizes or per-meal macro counts.
const meals = {
  vegan: ['Oats, soy yogurt and berries','Lentil and quinoa bowl','Tofu, rice and vegetables','Apple and almond butter'],
  vegetarian: ['Greek yogurt, oats and berries','Chickpea and feta salad','Spinach omelette and potatoes','Cottage cheese and fruit'],
  mediterranean: ['Greek yogurt, fruit and walnuts','Chickpea salad with olive oil','Grilled fish, tomatoes and couscous','Hummus and cucumber'],
  pescatarian: ['Eggs and whole-grain toast','Tuna and white bean salad','Salmon, rice and greens','Yogurt with berries'],
  balanced: ['Oats and yogurt','Chicken, rice and vegetables','Fish and potatoes','Fruit and nuts'],
}

const bodyweight = [
  ['Bodyweight squat','Wall push-up','Glute bridge','Bird dog','Calf raise'],
  ['Reverse lunge','Knee push-up','Dead bug','Prone Y raise','Hip hinge'],
  ['Split squat','Scapular push-up','Single-leg glute bridge','Heel taps','Standing knee raise'],
]

export function applyOptions(plan: any, template: any, o: PlanOptions) {
  const original = plan !== template && Array.isArray(plan?.daily_plan) ? plan.daily_plan : []
  const usable = original.filter((d:any) => d?.is_workout_day && Array.isArray(d.workout?.exercises) && d.workout.exercises.length && d.workout.exercises.every((e:any)=>typeof e?.name === 'string'))
  const backup = template.daily_plan.filter((d:any) => d.is_workout_day)
  const aligned = original.length === 7 && original.every((d:any,i:number) => d?.is_workout_day === o.days.includes(i))
  const daily_plan = template.daily_plan.map((base:any, i:number) => {
    const index = o.days.indexOf(i)
    const source = aligned ? original[i] : null
    const training = index >= 0
    const candidate = usable[index]?.workout
    const workout = training ? { ...(candidate || backup[index].workout) } : null
    if (workout) {
      if (o.place === 'home') {
        workout.focus = 'Full body · Bodyweight'
        workout.exercises = bodyweight[index % bodyweight.length].map(name => ({
          name, type:'Bodyweight', sets:o.minutes-o.cardio >= 40 ? 3 : 2,
          reps:o.goal === 'strength' ? '5–8' : o.goal === 'endurance' ? '12–15' : '8–12',
          weight_kg:0, rest_seconds:60,
        }))
      }
      workout.duration_minutes = o.minutes
      workout.cardio_minutes = o.cardio
      workout.exercises = workout.exercises.slice(0, Math.min(5, Math.floor((o.minutes-o.cardio)/8)))
        .map((e:any) => candidate ? e : { ...e, reps: o.goal === 'strength' ? '5–8' : o.goal === 'endurance' ? '12–15' : '8–12' })
      if (!candidate || o.place === 'home') {
        workout.warm_up = 'Dynamic mobility'
        workout.cool_down = 'Gentle stretching'
        workout.coach_notes = ''
        workout.estimated_calories_burned = 0
      }
    }
    const nutrition = { ...base.nutrition }
    const generated = source?.nutrition?.meals
    if (o.diet === 'balanced' && Array.isArray(generated) && generated.length === 4 &&
      generated.every((m:any)=>Array.isArray(m?.foods) && m.foods.length && m.foods.every((f:any)=>typeof f==='string'||typeof f?.name==='string'))) {
      nutrition.meals = generated.map((m:any)=>({...m, foods:m.foods.map((f:any)=>typeof f==='string'?{name:f}:f)}))
    } else {
      const menu = meals[o.diet]
      const plantMeals = [
        ['Berry overnight oats','Chickpea wraps','Lentil pasta with spinach','Apple and walnuts'],
        ['Tofu scramble and toast','Bulgur with lentils','Black bean tacos','Hummus and carrots'],
        ['Chia pudding with soy milk','White bean soup','Tofu and vegetable noodles','Pear and almonds'],
      ]
      const alternate = plantMeals[Math.floor(i/2) % plantMeals.length]
      nutrition.meals = ['breakfast','lunch','dinner','snack'].map((meal_type,j)=>({
        meal_type, foods:[{ name:(i+j)%3 === 1 ? alternate[j] : menu[i%2 && (j===1||j===2) ? 3-j : j] }],
      }))
    }
    return { ...base, date:base.date, is_workout_day:training, workout, nutrition,
      coach_message: (o.place === 'gym' && o.diet === 'balanced' && source?.coach_message) || (training ? workout.focus : 'Rest & recovery') }
  })
  return { ...template, ...plan, generation_reasoning: o.days.map(d=>weekdays[d]).join(', ') + ' · ' + o.minutes + ' min · ' + o.diet, week_start: template.week_start, week_end: template.week_end,
    preferences:o, daily_plan, weekly_overview: { ...template.weekly_overview,
      total_workout_days:o.days.length,total_rest_days:7-o.days.length,
      focus_areas: daily_plan.filter((d:any)=>d.workout).map((d:any)=>d.workout.focus),
      weekly_strategy: [o.goal.replaceAll('_',' '), o.place, o.diet, o.days.length + ' × ' + o.minutes + ' min', o.cardio * o.days.length + ' min cardio'].join(' · ') },
    recommendations: aligned && o.place==='gym' && o.diet==='balanced' ? plan.recommendations || [] : [] }
}
