type Lift = {
  exercise_name: string; weight_kg: number; max_weight_kg?: number | null;
  reps: number; sets: number; logged_at: string; is_pr?: boolean; pr_type?: string;
}

export function localDay(zone: unknown) {
  let calendar: Intl.DateTimeFormat;
  try {
    calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: typeof zone === 'string' ? zone : 'UTC' });
  } catch {
    calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: 'UTC' });
  }
  return (value: string) => calendar.format(new Date(value));
}

// Rows are scoped to this user and ordered newest first.
export function trainingSummary(workouts: {started_at: string}[], logs: Lift[], date: (value: string) => string, today: string) {
  const days = new Set(workouts.map(w => date(w.started_at)));
  const lifts = new Map<string, {
    exercise: string; latestKg: number; reps: number; sets: number; date: string;
    bestKg: number; record: string | null;
  }>();
  for (const log of logs) {
    const exercise = log.exercise_name?.trim().replace(/\s+/g, ' ').slice(0, 100);
    const kg = Number(log.weight_kg);
    if (!exercise || !(kg > 0 && kg <= 2000)) continue;
    const day = date(log.logged_at);
    days.add(day);
    const key = exercise.toLowerCase();
    const lift = lifts.get(key) ?? {
      exercise, latestKg: kg, reps: log.reps, sets: log.sets, date: day, bestKg: kg, record: null,
    };
    const peak = Number(log.max_weight_kg);
    lift.bestKg = Math.max(lift.bestKg, kg, peak <= 2000 ? peak || 0 : 0);
    if (log.is_pr && !lift.record) lift.record = (log.pr_type || 'PR') + ' on ' + day;
    lifts.set(key, lift);
  }
  const elapsed = [...days].map(day => (Date.parse(today) - Date.parse(day)) / 86400000)
    .filter(n => n >= 0 && n < 30);
  const recent = elapsed.filter(n => n < 7).length;
  const frequency = Math.round(elapsed.length * 7 / 3) / 10;
  const planned = elapsed.length ? Math.max(1, Math.min(6, Math.round(frequency))) : 3;
  return { recent, frequency, planned, days: elapsed.length, lifts: [...lifts.values()].slice(0, 12) };
}

export function estimatedMax(weight: number, reps: number) {
  if (reps === 1) return weight;
  return reps > 1 && reps <= 30 ? Number((weight * (1 + reps / 30)).toFixed(2)) : null;
}
