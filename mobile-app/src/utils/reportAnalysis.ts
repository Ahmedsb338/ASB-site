/** Pure, deterministic analysis of attendance report rows and excuses. Every figure is a database fact or a calculation from facts; nothing is guessed or generated. */
export type ReportRow = { staff_id: string; employee_name: string; store_code: string; store_name: string; area_code: string; business_date: string; check_in_local: string; check_out_local: string | null; late_minutes: number; early_minutes: number; status: string; shift_code: string | null };
export type ExcuseRow = { staff_id: string; employee_name: string; store_code: string; kind: string; work_date: string; reason: string; status: 'pending' | 'approved' | 'rejected'; escalated: boolean; decided_at: string | null; decision_note: string | null };

export type Analysis = {
  totals: { records: number; onTime: number; late: number; missingCheckout: number; lateMinutes: number; earlyMinutes: number; punctualityPct: number | null };
  byBranch: { store_code: string; store_name: string; records: number; late: number; lateMinutes: number; punctualityPct: number | null }[];
  byEmployee: { staff_id: string; name: string; records: number; late: number; lateMinutes: number }[];
  lateByWeekday: number[];                 // index 0 = Sunday ... 6 = Saturday (UTC weekday of the business date)
  repeatedLate: { staff_id: string; name: string; late: number }[]; // employees with at least REPEAT_MIN late arrivals in the period
  excuses: { total: number; byStatus: Record<string, number>; byKind: Record<string, number>; verified: ExcuseRow[] }; // verified = approved by a manager
  observations: { code: 'PEAK_WEEKDAY' | 'REPEATED_LATE' | 'BEST_BRANCH' | 'WORST_BRANCH'; values: (string | number)[] }[];
};
export const REPEAT_MIN = 3;
const pct = (num: number, den: number) => (den > 0 ? Math.round((1000 * num) / den) / 10 : null);
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

export function analyze(rows: ReportRow[], excuses: ExcuseRow[]): Analysis {
  const late = rows.filter((r) => r.late_minutes > 0);
  const totals = {
    records: rows.length, onTime: rows.filter((r) => r.late_minutes <= 0).length, late: late.length,
    missingCheckout: rows.filter((r) => r.status === 'missing_checkout').length,
    lateMinutes: late.reduce((n, r) => n + r.late_minutes, 0), earlyMinutes: rows.reduce((n, r) => n + (r.early_minutes > 0 ? r.early_minutes : 0), 0),
    punctualityPct: pct(rows.filter((r) => r.late_minutes <= 0).length, rows.length),
  };
  const branches = new Map<string, { store_code: string; store_name: string; records: number; late: number; lateMinutes: number }>();
  const emps = new Map<string, { staff_id: string; name: string; records: number; late: number; lateMinutes: number }>();
  const wd = [0, 0, 0, 0, 0, 0, 0];
  for (const r of rows) {
    const b = branches.get(r.store_code) ?? { store_code: r.store_code, store_name: r.store_name, records: 0, late: 0, lateMinutes: 0 }; b.records++;
    const e = emps.get(r.staff_id) ?? { staff_id: r.staff_id, name: r.employee_name, records: 0, late: 0, lateMinutes: 0 }; e.records++;
    if (r.late_minutes > 0) { b.late++; b.lateMinutes += r.late_minutes; e.late++; e.lateMinutes += r.late_minutes; wd[weekday(r.business_date)]++; }
    branches.set(r.store_code, b); emps.set(r.staff_id, e);
  }
  const byBranch = [...branches.values()].map((b) => ({ ...b, punctualityPct: pct(b.records - b.late, b.records) })).sort((a, b) => (b.punctualityPct ?? -1) - (a.punctualityPct ?? -1) || a.store_code.localeCompare(b.store_code));
  const byEmployee = [...emps.values()].sort((a, b) => b.late - a.late || b.lateMinutes - a.lateMinutes || a.staff_id.localeCompare(b.staff_id)).slice(0, 20);
  const repeatedLate = [...emps.values()].filter((e) => e.late >= REPEAT_MIN).sort((a, b) => b.late - a.late).map((e) => ({ staff_id: e.staff_id, name: e.name, late: e.late }));
  const byStatus: Record<string, number> = {}; const byKind: Record<string, number> = {};
  for (const x of excuses) { byStatus[x.status] = (byStatus[x.status] ?? 0) + 1; byKind[x.kind] = (byKind[x.kind] ?? 0) + 1; }
  const observations: Analysis['observations'] = [];
  const peak = Math.max(...wd);
  if (peak > 0) observations.push({ code: 'PEAK_WEEKDAY', values: [wd.indexOf(peak), peak] });
  if (repeatedLate.length > 0) observations.push({ code: 'REPEATED_LATE', values: [repeatedLate.length, REPEAT_MIN] });
  const ranked = byBranch.filter((b) => b.punctualityPct !== null);
  if (ranked.length >= 2) { observations.push({ code: 'BEST_BRANCH', values: [ranked[0].store_code, ranked[0].punctualityPct as number] }); const w = ranked[ranked.length - 1]; observations.push({ code: 'WORST_BRANCH', values: [w.store_code, w.punctualityPct as number] }); }
  return { totals, byBranch, byEmployee, lateByWeekday: wd, repeatedLate, excuses: { total: excuses.length, byStatus, byKind, verified: excuses.filter((x) => x.status === 'approved') }, observations };
}
