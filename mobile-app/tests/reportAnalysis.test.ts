import { analyze, REPEAT_MIN, type ExcuseRow, type ReportRow } from '../src/utils/reportAnalysis';
import { buildAnalysisExport, buildRawExport, analysisSheet } from '../src/utils/reportWorkbooks';

const row = (staff: string, store: string, date: string, late: number, status = late > 0 ? 'late' : 'on_time'): ReportRow =>
  ({ staff_id: staff, employee_name: `E${staff}`, store_code: store, store_name: `Store ${store}`, area_code: 'A1', business_date: date, check_in_local: `${date}T08:10:00`, check_out_local: status === 'missing_checkout' ? null : `${date}T16:00:00`, late_minutes: late, early_minutes: 0, status, shift_code: 'AM' });
const ex = (staff: string, status: ExcuseRow['status'], reason = 'Bus broke down'): ExcuseRow => ({ staff_id: staff, employee_name: `E${staff}`, store_code: 'S1', kind: 'late_arrival', work_date: '2026-11-02', reason, status, escalated: false, decided_at: null, decision_note: null });
// 2026-11-01 is a Sunday
const rows = [row('1', 'S1', '2026-11-01', 10), row('1', 'S1', '2026-11-08', 5), row('1', 'S1', '2026-11-15', 20), row('1', 'S1', '2026-11-02', 0), row('2', 'S2', '2026-11-02', 0), row('2', 'S2', '2026-11-03', 0, 'missing_checkout')];

describe('report analysis (facts and calculations only)', () => {
  const a = analyze(rows, [ex('1', 'approved'), ex('1', 'pending', 'unverified claim'), ex('2', 'rejected')]);
  it('computes totals and on-time rate', () => { expect(a.totals).toEqual({ records: 6, onTime: 3, late: 3, missingCheckout: 1, lateMinutes: 35, earlyMinutes: 0, punctualityPct: 50 }); });
  it('ranks branches and employees from the data', () => {
    expect(a.byBranch.map((b) => [b.store_code, b.punctualityPct])).toEqual([['S2', 100], ['S1', 25]]); expect(a.byEmployee[0]).toEqual({ staff_id: '1', name: 'E1', records: 4, late: 3, lateMinutes: 35 });
  });
  it('finds the weekday with most late arrivals and repeated lateness', () => {
    expect(a.lateByWeekday[0]).toBe(3); expect(a.observations.find((o) => o.code === 'PEAK_WEEKDAY')?.values).toEqual([0, 3]);
    expect(a.repeatedLate).toEqual([{ staff_id: '1', name: 'E1', late: 3 }]); expect(REPEAT_MIN).toBe(3);
  });
  it('counts justifications and treats ONLY approved reasons as verified', () => {
    expect(a.excuses.total).toBe(3); expect(a.excuses.byStatus).toEqual({ approved: 1, pending: 1, rejected: 1 }); expect(a.excuses.verified.map((x) => x.reason)).toEqual(['Bus broke down']);
  });
  it('is empty-safe (no invented numbers or observations)', () => {
    const e = analyze([], []); expect(e.totals.punctualityPct).toBeNull(); expect(e.observations).toEqual([]); expect(e.byBranch).toEqual([]);
  });
});

describe('report workbooks', () => {
  const meta = { from: '2026-11-01', to: '2026-11-30', generatedAt: '2026-11-30 10:00', scope: 'All', lang: 'en' as const };
  it('raw export and analysis export produce ZIP/XLSX bytes', () => {
    for (const b of [buildRawExport(rows, [], meta), buildAnalysisExport(rows, [ex('1', 'approved')], meta)]) { expect(b[0]).toBe(0x50); expect(b[1]).toBe(0x4b); expect(b.length > 500).toBe(true); }
  });
  it('analysis sheet states that no AI provider exists and labels facts vs calculations, in both languages', () => {
    const en = analysisSheet(analyze(rows, []), meta); const ar = analysisSheet(analyze(rows, []), { ...meta, lang: 'ar' });
    const flat = (s: { rows: unknown[][] }) => JSON.stringify(s.rows);
    expect(flat(en).includes('no AI provider')).toBe(true); expect(flat(en).includes('Database fact')).toBe(true); expect(flat(en).includes('Calculated')).toBe(true);
    expect(flat(ar).includes('لم يتم اعتماد مزوّد')).toBe(true); expect(ar.rtl).toBe(true); expect(en.rtl).toBe(false);
  });
});
