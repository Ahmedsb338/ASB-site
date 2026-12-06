import { analysisPdf, excusesPdf, rawPdf } from '../src/utils/reportTables';
import { buildPdf } from '../src/utils/pdfWriter';
import type { ExcuseRow, ReportRow } from '../src/utils/reportAnalysis';
import type { Meta } from '../src/utils/reportWorkbooks';

const rows: ReportRow[] = [
  { staff_id: 'S1', employee_name: 'Ann', store_code: 'ST-1', store_name: 'Main', area_code: 'A1', business_date: '2026-11-02', check_in_local: '2026-11-02T08:10:00', check_out_local: null, late_minutes: 10, early_minutes: 0, status: 'late', shift_code: 'AM' },
  { staff_id: 'S2', employee_name: 'Bob', store_code: 'ST-1', store_name: 'Main', area_code: 'A1', business_date: '2026-11-02', check_in_local: '2026-11-02T08:00:00', check_out_local: '2026-11-02T16:00:00', late_minutes: 0, early_minutes: 0, status: 'on_time', shift_code: 'AM' },
];
const ex: ExcuseRow[] = [{ staff_id: 'S1', employee_name: 'Ann', store_code: 'ST-1', kind: 'late_arrival', work_date: '2026-11-02', reason: 'Traffic jam', status: 'approved', escalated: false, decided_at: null, decision_note: null }];
const meta: Meta = { from: '2026-11-01', to: '2026-11-09', generatedAt: '2026-11-19 10:00', scope: 'All / All', lang: 'en' };
const text = (d: Parameters<typeof buildPdf>[0]) => Array.from(buildPdf(d), (c) => String.fromCharCode(c)).join('');

describe('report PDF documents contain the real filtered data', () => {
  it('raw attendance', () => {
    const t = rawPdf(rows, ex, meta).tables[0];
    expect(t.rows.length).toBe(2); expect(t.rows[0].slice(0, 2)).toEqual(['S1', 'Ann']); expect(t.rows[0][6]).toBe('2026-11-02 08:10');
    const d = rawPdf(rows, ex, meta); expect(d.subtitle?.[0]).toBe('Period: 2026-11-01 -> 2026-11-09'); expect(d.rtl).toBe(false);
    expect(text(d).startsWith('%PDF-1.4')).toBe(true);
  });
  it('excuses', () => {
    const d = excusesPdf(ex, meta); expect(d.tables[0].rows).toEqual([['S1', 'Ann', 'ST-1', 'Late arrival', '2026-11-02', 'Approved', '', 'Traffic jam', '']]);
    expect(text(d).trimEnd().endsWith('%%EOF')).toBe(true);
  });
  it('AI report reuses the existing analysis (no new formulas)', () => {
    const d = analysisPdf(rows, ex, meta); const kpi = d.tables[0].rows;
    expect(kpi.find((r) => r[0] === 'Check-in records')?.[1]).toBe('2');
    expect(kpi.find((r) => r[0] === 'On-time rate (%)')?.[1]).toBe('50.0');
    expect(d.tables.at(-1)?.rows[0][0]).toContain('Unavailable');
  });
});

describe('Arabic report documents', () => {
  it('are right-to-left with Arabic labels and keep the same rows', () => {
    const ar = { ...meta, lang: 'ar' as const }; const d = rawPdf(rows, ex, ar);
    expect(d.rtl).toBe(true); expect(d.tables[0].rows.length).toBe(2); expect(d.tables[0].headers[0]).toBe('رقم الموظف'); expect(d.pageLabel).toBe('صفحة');
  });
});
