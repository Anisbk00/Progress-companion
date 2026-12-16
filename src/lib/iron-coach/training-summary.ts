type Lift = {
  rpe?: number | null; effort_level?: string | null;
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

const DAY = 86400000;
const HISTORY_DAYS = 30;
const FRESH_DAYS = 14;

function ageInDays(value: string, date: (value: string) => string, today: string) {
  if (!Number.isFinite(Date.parse(value))) return Infinity;
  return (Date.parse(today) - Date.parse(date(value))) / DAY;
}

// Bound the database read in UTC, then trim to calendar dates in the user's zone.
// The extra day covers the clock change at a daylight-saving boundary.
export async function readTrainingHistory(
  sb: any, userId: string, table: 'workouts' | 'weight_progress_logs',
  date: (value: string) => string, now: Date,
) {
  const field = table === 'workouts' ? 'started_at' : 'logged_at';
  const columns = table === 'workouts' ? '*'
    : 'id,exercise_name,weight_kg,max_weight_kg,sets,reps,rpe,effort_level,logged_at,is_pr,pr_type';
  const today = date(now.toISOString());
  const since = new Date(now.getTime() - (HISTORY_DAYS + 1) * DAY).toISOString();
  const rows: any[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await sb.from(table).select(columns).eq('user_id', userId)
      .gte(field, since).lte(field, now.toISOString())
      .order(field, { ascending: false }).order('id', { ascending: false })
      .range(offset, offset + pageSize - 1);
    if (error || !Array.isArray(data)) throw new Error('Training history unavailable');
    for (const row of data) {
      const stamp = row[field];
      const age = ageInDays(stamp, date, today);
      if (age >= 0 && age < HISTORY_DAYS && Date.parse(stamp) <= now.getTime()) rows.push(row);
    }
    if (data.length < pageSize) return { data: rows };
  }
}

// Rows are scoped to this user and ordered newest first.
export function trainingSummary(workouts: {started_at: string}[], logs: Lift[], date: (value: string) => string, today: string) {
  const suggestions = nextSessions(logs, date, today);
  const days = new Set(workouts.filter(w => {
    const age = ageInDays(w.started_at, date, today);
    return age >= 0 && age < HISTORY_DAYS;
  }).map(w => date(w.started_at)));
  const lifts = new Map<string, {
    exercise: string; latestKg: number; reps: number; sets: number; date: string;
    bestKg: number; record: string | null;
  }>();
  for (const log of [...logs].sort((a, b) => Date.parse(b.logged_at) - Date.parse(a.logged_at))) {
    const age = ageInDays(log.logged_at, date, today);
    if (!(age >= 0 && age < HISTORY_DAYS)) continue;
    const exercise = log.exercise_name?.trim().replace(/\s+/g, ' ').slice(0, 100);
    const kg = Number(log.weight_kg);
    if (!exercise || !(kg > 0 && kg <= 2000)) continue;
    const day = date(log.logged_at);
    days.add(day);
    const key = exercise.toLowerCase();
    if (!suggestions.has(key)) continue;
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
  return { recent, frequency, planned, days: elapsed.length, lifts: [...lifts.entries()].slice(0, 12).map(([key, lift]) => ({ ...lift, nextSession: suggestions.get(key) })) };
}

export function estimatedMax(weight: number, reps: number) {
  if (reps === 1) return weight;
  return reps > 1 && reps <= 30 ? Number((weight * (1 + reps / 30)).toFixed(2)) : null;
}

export type NextSession = {
  kg: number; sets: number; reps: number;
  reason: 'repeat' | 'effort' | 'recover' | 'reps' | 'load' | 'hold';
};

function effort(log: Lift) {
  const score = Number(log.rpe);
  const level = log.effort_level;
  if (level === 'failure' || level === 'max' || score >= 9) return 'high';
  if (level === 'hard' || score >= 8) return 'hold';
  if ((score >= 1 && score <= 7) || level === 'easy' || level === 'moderate') return 'ready';
  return 'unknown';
}

// Use working loads only. Multiple entries on the same local date count as one session.
export function nextSessions(logs: Lift[], date: (value: string) => string, today: string) {
  const groups = new Map<string, Lift[]>();
  for (const log of logs) {
    const key = log.exercise_name?.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!key || !Number.isFinite(Date.parse(log.logged_at))) continue;
    const age = ageInDays(log.logged_at, date, today);
    if (age < 0 || age >= HISTORY_DAYS) continue;
    const group = groups.get(key) ?? [];
    group.push(log);
    groups.set(key, group);
  }
  const result = new Map<string, NextSession>();
  for (const [key, group] of groups) {
    group.sort((a,b) => Date.parse(b.logged_at) - Date.parse(a.logged_at));
    const last = group[0];
    const kg = Number(last.weight_kg);
    const sets = Number(last.sets);
    const reps = Number(last.reps);
    if (!(kg > 0 && kg <= 2000) || !Number.isInteger(sets) || sets < 1 || sets > 10 ||
        !Number.isInteger(reps) || reps < 2 || reps > 30) continue;
    const latestDay = date(last.logged_at);
    if (ageInDays(last.logged_at, date, today) > FRESH_DAYS) continue;
    const prior = group.find(row => date(row.logged_at) !== latestDay && ageInDays(row.logged_at, date, today) <= FRESH_DAYS);
    const target: NextSession = { kg, sets, reps, reason: 'repeat' };
    const recent = group.filter(row => date(row.logged_at) === latestDay);
    if (recent.some(row => effort(row) === 'high')) {
      if (sets > 1) target.sets--;
      else target.reps--;
      target.reason = 'recover';
    } else if (recent.some(row => effort(row) === 'unknown')) {
      target.reason = 'effort';
    } else if (recent.some(row => effort(row) === 'hold')) {
      target.reason = 'hold';
    } else if (prior && Number(prior.weight_kg) === kg && Number(prior.sets) === sets &&
        Number(prior.reps) === reps && group.every(row => date(row.logged_at) !== date(prior.logged_at) || effort(row) === 'ready')) {
      if (reps >= 6 && reps < 12) {
        target.reps++;
        target.reason = 'reps';
      } else if (reps === 12 && kg >= 10 && kg <= 1997.5) {
        target.kg = Number((kg + Math.min(2.5, Math.floor(kg / 10) * 0.5)).toFixed(2));
        target.reps = 10;
        target.reason = 'load';
      }
    }
    result.set(key, target);
  }
  return result;
}
