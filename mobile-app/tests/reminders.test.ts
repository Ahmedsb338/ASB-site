import { cairoInstant, planReminders } from '../src/utils/reminders';
const NOW = new Date('2026-11-16T00:00:00Z');
describe('Cairo time handling', () => {
  it('winter (UTC+2) and summer (UTC+3, Egypt daylight saving) offsets are applied', () => {
    expect(cairoInstant('2026-11-16', '08:00').toISOString()).toBe('2026-11-16T06:00:00.000Z');
    expect(cairoInstant('2026-07-01', '08:00').toISOString()).toBe('2026-07-01T05:00:00.000Z');
  });
});
describe('reminder planning', () => {
  it('plans a check-in reminder before the shift and a check-out reminder at its end', () => {
    const r = planReminders([{ date: '2026-11-17', code: 'AM', start: '08:30:00', end: '16:00:00' }], { now: NOW });
    expect(r.map((x) => [x.kind, x.at.toISOString()])).toEqual([['check_in', '2026-11-17T06:15:00.000Z'], ['check_out', '2026-11-17T14:00:00.000Z']]);
  });
  it('overnight shifts end on the next day', () => {
    const r = planReminders([{ date: '2026-11-17', code: 'FULL', start: '22:00', end: '06:00' }], { now: NOW });
    expect(r.find((x) => x.kind === 'check_out')?.at.toISOString()).toBe('2026-11-18T04:00:00.000Z');
  });
  it('skips the past, anything beyond the horizon, and respects the maximum', () => {
    const e = (d: string) => ({ date: d, code: 'AM', start: '08:30', end: '16:00' });
    expect(planReminders([e('2026-11-10')], { now: NOW })).toEqual([]);
    expect(planReminders([e('2026-12-30')], { now: NOW, days: 7 })).toEqual([]);
    expect(planReminders(['17', '18', '19', '20'].map((d) => e(`2026-11-${d}`)), { now: NOW, max: 3 }).length).toBe(3);
  });
  it('is sorted by time and uses stable ids so re-planning replaces rather than duplicates', () => {
    const r = planReminders([{ date: '2026-11-18', code: 'AM', start: '08:30', end: '16:00' }, { date: '2026-11-17', code: 'AM', start: '08:30', end: '16:00' }], { now: NOW });
    expect(r.map((x) => x.id)).toEqual(['2026-11-17-check_in', '2026-11-17-check_out', '2026-11-18-check_in', '2026-11-18-check_out']);
  });
  it('never plans anything for entries without shift times (leave or OFF carry none)', () => {
    expect(planReminders([{ date: '2026-11-17', code: 'OFF', start: '', end: '' }], { now: NOW })).toEqual([]);
  });
});
