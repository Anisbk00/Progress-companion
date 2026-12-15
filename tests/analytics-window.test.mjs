import test from 'node:test';
import assert from 'node:assert/strict';
import { windowStart, dailyTotals, localDay, measurementSeries } from '../src/lib/analytics-window.ts';

process.env.TZ = 'America/New_York';

test('windows include today and start at local midnight across DST', () => {
  const end = new Date('2026-03-10T18:00:00Z');
  for (const [range, date] of [['7d','2026-03-04'], ['30d','2026-02-09'], ['90d','2025-12-11']]) {
    const start = windowStart(end, range);
    assert.equal(localDay(start.toISOString()), date);
    assert.equal(start.getHours(), 0);
  }
});

test('measurement charts exclude old, future and invalid rows and sort by instant', () => {
  const now = new Date('2026-03-10T18:00:00Z');
  const start = windowStart(now, '7d');
  const rows = [now, start, new Date(+start-1), new Date(+now+1)].map((d,value) => ({captured_at:d.toISOString(), value}));
  assert.deepEqual(measurementSeries([...rows, {value:1}],start,now).map(p=>p.value), [1,0]);
  assert.equal(measurementSeries(rows,windowStart(now,'30d'),now).length,3);
});

test('daily totals group local timestamps, preserve calendar dates and omit absent values', () => {
  assert.deepEqual(dailyTotals([
    {date:'2026-03-10',value:15},
    {date:'2026-03-10T03:59:00Z',value:20},
    {date:'2026-03-10T04:00:00Z',value:30},
    {date:'2026-03-11'}, {date:'invalid',value:1}
  ]), [{date:'2026-03-09',value:20},{date:'2026-03-10',value:45}]);
});
