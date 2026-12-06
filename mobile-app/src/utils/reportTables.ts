import type { PdfDoc, PdfTable } from './pdfWriter';
import { analyze, type ExcuseRow, type ReportRow } from './reportAnalysis';
import { L, type Meta } from './reportWorkbooks';

/** PDF documents for each report, built from the SAME filtered rows and the SAME existing analysis as the Excel exports. No new calculations. */
const dt = (v: string | null | undefined) => (v ? v.replace('T', ' ').slice(0, 16) : '');
const pct = (v: number | null) => (v === null ? '' : v.toFixed(1));
const head = (title: string, meta: Meta): Pick<PdfDoc, 'title' | 'subtitle' | 'footer' | 'rtl' | 'pageLabel'> => {
  const t = L[meta.lang];
  return { title, subtitle: [`${t.period}: ${meta.from} -> ${meta.to}`, `${t.scope}: ${meta.scope}`, `${t.generated}: ${meta.generatedAt}`], footer: 'ASB Workforce', rtl: meta.lang === 'ar', pageLabel: meta.lang === 'ar' ? 'صفحة' : 'Page' };
};

export function rawTable(rows: ReportRow[], meta: Meta): PdfTable {
  const t = L[meta.lang];
  return {
    heading: t.raw, widths: [9, 18, 7, 9, 16, 10, 14, 14, 7, 7, 12, 9],
    headers: [t.staff, t.name, t.area, t.branchCode, t.branch, t.businessDate, t.checkIn, t.checkOut, t.lateM, t.earlyM, t.status, t.shift],
    rows: rows.map((r) => [r.staff_id, r.employee_name, r.area_code, r.store_code, r.store_name, r.business_date, dt(r.check_in_local), dt(r.check_out_local), String(r.late_minutes), String(r.early_minutes), t.statuses[r.status] ?? r.status, r.shift_code ?? '']),
  };
}
export function excusesTable(ex: ExcuseRow[], meta: Meta): PdfTable {
  const t = L[meta.lang];
  return {
    heading: t.excuses, widths: [9, 16, 9, 13, 10, 11, 8, 30, 20],
    headers: [t.staff, t.name, t.branchCode, t.kind, t.date, t.status, t.escalated, t.reason, t.note],
    rows: ex.map((x) => [x.staff_id, x.employee_name, x.store_code, t.kinds[x.kind] ?? x.kind, x.work_date, t.statuses[x.status] ?? x.status, x.escalated ? 'Y' : '', x.reason, x.decision_note ?? '']),
  };
}
export const excusesPdf = (ex: ExcuseRow[], meta: Meta): PdfDoc => ({ ...head(L[meta.lang].excuses, meta), tables: [excusesTable(ex, meta)] });
export const rawPdf = (rows: ReportRow[], ex: ExcuseRow[], meta: Meta): PdfDoc => ({ ...head(L[meta.lang].raw, meta), tables: [rawTable(rows, meta), excusesTable(ex, meta)] });

export function analysisPdf(rows: ReportRow[], ex: ExcuseRow[], meta: Meta): PdfDoc {
  const t = L[meta.lang]; const a = analyze(rows, ex);
  const kpi: PdfTable = { heading: t.kpi, headers: [t.kpi, '', ''], widths: [4, 2, 3], rows: [
    [t.records, String(a.totals.records), t.fact], [t.onTime, String(a.totals.onTime), t.fact], [t.late, String(a.totals.late), t.fact], [t.missing, String(a.totals.missingCheckout), t.fact],
    [t.lateMin, String(a.totals.lateMinutes), t.fact], [t.earlyMin, String(a.totals.earlyMinutes), t.fact], [t.punctuality, pct(a.totals.punctualityPct), t.calc]] };
  const branches: PdfTable = { heading: `${t.branches} (${t.calc})`, headers: [t.branch, t.records, t.late, t.lateMin, t.punctuality], widths: [6, 2, 2, 2, 2],
    rows: a.byBranch.map((b) => [`${b.store_code} - ${b.store_name}`, String(b.records), String(b.late), String(b.lateMinutes), pct(b.punctualityPct)]) };
  const emps: PdfTable = { heading: `${t.employees} (${t.calc})`, headers: [t.staff, t.name, t.records, t.late, t.lateMin], widths: [2, 5, 2, 2, 2],
    rows: a.byEmployee.map((e) => [e.staff_id, e.name, String(e.records), String(e.late), String(e.lateMinutes)]) };
  const wd: PdfTable = { heading: `${t.weekdays} (${t.calc})`, headers: [t.weekdays, t.late], widths: [3, 1], rows: a.lateByWeekday.map((n, i) => [t.days[i], String(n)]) };
  const rep: PdfTable = { heading: `${t.repeated} (${t.calc})`, headers: [t.staff, t.name, t.late], widths: [2, 5, 2], rows: a.repeatedLate.map((e) => [e.staff_id, e.name, String(e.late)]) };
  const exc: PdfTable = { heading: `${t.exc} (${t.fact})`, headers: [t.excStatus, t.exc], widths: [4, 1], rows: [...Object.entries(a.excuses.byStatus).map(([k, v]) => [t.statuses[k] ?? k, String(v)]), ...Object.entries(a.excuses.byKind).map(([k, v]) => [t.kinds[k] ?? k, String(v)])] };
  const obs: PdfTable = { heading: `${t.obs} (${t.calc})`, headers: [t.obs], widths: [1], rows: a.observations.map((o) => [
    o.code === 'PEAK_WEEKDAY' ? t.peak(t.days[o.values[0] as number], o.values[1] as number) : o.code === 'REPEATED_LATE' ? t.rep(o.values[0] as number, o.values[1] as number)
      : o.code === 'BEST_BRANCH' ? t.best(o.values[0] as string, o.values[1] as number) : t.worst(o.values[0] as string, o.values[1] as number)]) };
  const ai: PdfTable = { heading: t.ai, headers: [t.ai], widths: [1], rows: [[t.aiNone], [t.note2]] };
  return { ...head(t.title, meta), tables: [kpi, branches, emps, wd, rep, exc, obs, ai] };
}
