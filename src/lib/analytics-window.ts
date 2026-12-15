export type AnalyticsRange = '7d' | '30d' | '90d';

export function windowStart(now: Date, range: AnalyticsRange) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() + 1 - parseInt(range, 10));
  return start;
}

export function chartDate(timestamp: string) {
  return new Date(timestamp.length === 10 ? timestamp + 'T00:00:00' : timestamp);
}

export function localDay(timestamp: string) {
  const date = chartDate(timestamp);
  if (!Number.isFinite(date.getTime())) return '';
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
}

export function dailyTotals(points: { date?: string | null; value?: number | null }[]) {
  const totals = new Map<string, number>();
  for (const { date, value } of points) {
    const day = date && localDay(date);
    if (!day || value == null || !Number.isFinite(value) || value < 0) continue;
    totals.set(day, (totals.get(day) ?? 0) + value);
  }
  return Array.from(totals, ([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function measurementSeries(rows: { captured_at?: string; value: number }[], start: Date, end: Date) {
  return rows.flatMap(({captured_at, value}) => {
    if (!captured_at || !Number.isFinite(value)) return [];
    const date = chartDate(captured_at);
    return date >= start && date <= end ? [{ date: date.toISOString(), value }] : [];
  }).sort((a,b) => a.date.localeCompare(b.date));
}
