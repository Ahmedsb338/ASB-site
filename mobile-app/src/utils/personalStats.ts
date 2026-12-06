export type Ev = { event_type: string; late_minutes: number };
export type Stats = { checkIns: number; late: number; lateMinutes: number; onTimePct: number | null };

/** Pure aggregation of the employee's own check-in events (unit-tested). */
export function summarizeOwn(events: Ev[]): Stats {
  const ins = events.filter((e) => e.event_type === 'check_in');
  const late = ins.filter((e) => e.late_minutes > 0);
  return { checkIns: ins.length, late: late.length, lateMinutes: late.reduce((n, e) => n + e.late_minutes, 0), onTimePct: ins.length ? Math.round(((ins.length - late.length) / ins.length) * 1000) / 10 : null };
}

