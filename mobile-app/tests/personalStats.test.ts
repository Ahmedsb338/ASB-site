import { summarizeOwn } from '../src/utils/personalStats';
describe('personal analytics (own attendance only)', () => {
  it('counts check-ins, late arrivals, late minutes and on-time rate; check-outs are ignored', () => {
    const s = summarizeOwn([{ event_type: 'check_in', late_minutes: 0 }, { event_type: 'check_out', late_minutes: 0 }, { event_type: 'check_in', late_minutes: 10 }, { event_type: 'check_in', late_minutes: 5 }, { event_type: 'check_in', late_minutes: 0 }]);
    expect(s).toEqual({ checkIns: 4, late: 2, lateMinutes: 15, onTimePct: 50 });
  });
  it('is empty-safe (no invented numbers)', () => { expect(summarizeOwn([])).toEqual({ checkIns: 0, late: 0, lateMinutes: 0, onTimePct: null }); });
  it('rounds the on-time rate to one decimal', () => {
    const ev = [{ event_type: 'check_in', late_minutes: 5 }, { event_type: 'check_in', late_minutes: 0 }, { event_type: 'check_in', late_minutes: 0 }];
    expect(summarizeOwn(ev).onTimePct).toBe(66.7);
  });
});
