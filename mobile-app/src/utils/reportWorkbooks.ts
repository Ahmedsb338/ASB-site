import { analyze, type Analysis, type ExcuseRow, type ReportRow } from './reportAnalysis';
import { buildXlsx, type CellValue, type Sheet } from './xlsxWriter';

export type Lang = 'ar' | 'en';
export type Meta = { from: string; to: string; generatedAt: string; scope: string; lang: Lang };

export const L = {
  en: { summary: 'Summary & analysis', raw: 'Raw Data', excuses: 'Justifications', title: 'ASB Workforce attendance report', period: 'Period', scope: 'Scope', generated: 'Generated', fact: 'Database fact', calc: 'Calculated',
    kpi: 'Key figures', records: 'Check-in records', onTime: 'On time', late: 'Late arrivals', missing: 'Missing check-out', lateMin: 'Late minutes', earlyMin: 'Early-departure minutes', punctuality: 'On-time rate (%)',
    branches: 'By branch', branch: 'Branch', employees: 'Employees with most late arrivals', staff: 'Staff ID', name: 'Name', weekdays: 'Late arrivals by weekday', repeated: 'Repeated lateness (3 or more late arrivals)',
    exc: 'Justifications', excStatus: 'By status', excKind: 'By type', verified: 'Verified reasons (approved by a manager)', reason: 'Reason', date: 'Date', kind: 'Type', status: 'Status', note: 'Decision note', escalated: 'Escalated',
    obs: 'Observations (calculated, not interpretations of causes)', ai: 'AI interpretation', aiNone: 'Unavailable: no AI provider has been approved. This report contains database facts and calculations only; no reasons for lateness are inferred.',
    area: 'Area', branchCode: 'Branch code', businessDate: 'Business date', checkIn: 'Check-in (Cairo)', checkOut: 'Check-out (Cairo)', lateM: 'Late minutes', earlyM: 'Early minutes', shift: 'Shift', note2: 'Rows are check-in days; absences are not listed because they need schedule data.',
    days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    kinds: { absence: 'Absence', late_arrival: 'Late arrival', early_departure: 'Early departure', missed_check_in: 'Missed check-in', missed_check_out: 'Missed check-out' } as Record<string, string>,
    statuses: { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', on_time: 'On time', late: 'Late', missing_checkout: 'Missing check-out' } as Record<string, string>,
    peak: (day: string, n: number) => `Most late arrivals fall on ${day} (${n}).`, rep: (n: number, m: number) => `${n} employee(s) have ${m} or more late arrivals in this period.`, best: (c: string, p: number) => `Highest on-time rate: branch ${c} (${p}%).`, worst: (c: string, p: number) => `Lowest on-time rate: branch ${c} (${p}%).` },
  ar: { summary: 'الملخص والتحليل', raw: 'البيانات الخام', excuses: 'المبررات', title: 'تقرير حضور ASB Workforce', period: 'الفترة', scope: 'النطاق', generated: 'تاريخ الإنشاء', fact: 'حقيقة من قاعدة البيانات', calc: 'محسوب',
    kpi: 'الأرقام الرئيسية', records: 'سجلات الحضور', onTime: 'في الموعد', late: 'حالات التأخير', missing: 'بدون تسجيل انصراف', lateMin: 'دقائق التأخير', earlyMin: 'دقائق الانصراف المبكر', punctuality: 'نسبة الالتزام بالموعد (%)',
    branches: 'حسب الفرع', branch: 'الفرع', employees: 'الموظفون الأكثر تأخيراً', staff: 'رقم الموظف', name: 'الاسم', weekdays: 'حالات التأخير حسب اليوم', repeated: 'تكرار التأخير (3 مرات أو أكثر)',
    exc: 'المبررات', excStatus: 'حسب الحالة', excKind: 'حسب النوع', verified: 'أسباب مؤكدة (اعتمدها مدير)', reason: 'السبب', date: 'التاريخ', kind: 'النوع', status: 'الحالة', note: 'ملاحظة القرار', escalated: 'محال للمستوى الأعلى',
    obs: 'ملاحظات (محسوبة وليست تفسيراً للأسباب)', ai: 'تفسير الذكاء الاصطناعي', aiNone: 'غير متاح: لم يتم اعتماد مزوّد ذكاء اصطناعي. يحتوي هذا التقرير على حقائق وحسابات من قاعدة البيانات فقط، ولا يتم استنتاج أسباب التأخير.',
    area: 'المنطقة', branchCode: 'رمز الفرع', businessDate: 'تاريخ العمل', checkIn: 'الحضور (القاهرة)', checkOut: 'الانصراف (القاهرة)', lateM: 'دقائق التأخير', earlyM: 'دقائق مبكرة', shift: 'الوردية', note2: 'الصفوف هي أيام تسجيل الحضور؛ الغياب غير مدرج لأنه يتطلب بيانات الجداول.',
    days: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
    kinds: { absence: 'غياب', late_arrival: 'تأخير', early_departure: 'انصراف مبكر', missed_check_in: 'نسيان تسجيل الحضور', missed_check_out: 'نسيان تسجيل الانصراف' } as Record<string, string>,
    statuses: { pending: 'قيد الانتظار', approved: 'تمت الموافقة', rejected: 'مرفوض', on_time: 'في الموعد', late: 'متأخر', missing_checkout: 'بدون انصراف' } as Record<string, string>,
    peak: (day: string, n: number) => `أكثر حالات التأخير تقع يوم ${day} (${n}).`, rep: (n: number, m: number) => `${n} موظف لديهم ${m} حالات تأخير أو أكثر في هذه الفترة.`, best: (c: string, p: number) => `أعلى نسبة التزام: الفرع ${c} (${p}%).`, worst: (c: string, p: number) => `أدنى نسبة التزام: الفرع ${c} (${p}%).` },
};
const h = (v: string): CellValue => ({ v, s: 'header' });
const sec = (v: string): CellValue => ({ v, s: 'section' });
const note = (v: string): CellValue => ({ v, s: 'note' });
const num1 = (v: number | null): CellValue => ({ v, s: 'number1' });
const int = (v: number): CellValue => ({ v, s: 'integer' });

export function rawSheet(rows: ReportRow[], lang: Lang): Sheet {
  const t = L[lang];
  const head = [t.staff, t.name, t.area, t.branchCode, t.branch, t.businessDate, t.checkIn, t.checkOut, t.lateM, t.earlyM, t.status, t.shift].map(h);
  const body: CellValue[][] = rows.map((r) => [r.staff_id, r.employee_name, r.area_code, r.store_code, r.store_name, r.business_date, r.check_in_local?.replace('T', ' ').slice(0, 16), r.check_out_local ? r.check_out_local.replace('T', ' ').slice(0, 16) : '', int(r.late_minutes), int(r.early_minutes), t.statuses[r.status] ?? r.status, r.shift_code ?? '']);
  return { name: t.raw, rows: [head, ...body], colWidths: [12, 24, 10, 12, 22, 14, 18, 18, 10, 10, 18, 12], freezeHeaderRow: 1, autoFilter: true, rtl: lang === 'ar' };
}
export function excusesSheet(ex: ExcuseRow[], lang: Lang): Sheet {
  const t = L[lang];
  const head = [t.staff, t.name, t.branchCode, t.kind, t.date, t.status, t.escalated, t.reason, t.note].map(h);
  const body: CellValue[][] = ex.map((x) => [x.staff_id, x.employee_name, x.store_code, t.kinds[x.kind] ?? x.kind, x.work_date, t.statuses[x.status] ?? x.status, x.escalated ? '✓' : '', { v: x.reason, s: 'wrap' }, { v: x.decision_note ?? '', s: 'wrap' }]);
  return { name: t.excuses, rows: [head, ...body], colWidths: [12, 24, 12, 18, 12, 14, 10, 50, 30], freezeHeaderRow: 1, autoFilter: true, rtl: lang === 'ar' };
}
export function analysisSheet(a: Analysis, meta: Meta): Sheet {
  const t = L[meta.lang]; const r: CellValue[][] = [];
  r.push([{ v: t.title, s: 'title' }]); r.push([t.period, `${meta.from} → ${meta.to}`]); r.push([t.scope, meta.scope]); r.push([t.generated, meta.generatedAt]); r.push([]);
  r.push([sec(t.kpi)]); r.push([h(''), h(''), h('')]);
  const kv = (k: string, v: number, kind: string, one = false): CellValue[] => [k, one ? num1(v) : int(v), note(kind)];
  r.push(kv(t.records, a.totals.records, t.fact)); r.push(kv(t.onTime, a.totals.onTime, t.fact)); r.push(kv(t.late, a.totals.late, t.fact)); r.push(kv(t.missing, a.totals.missingCheckout, t.fact));
  r.push(kv(t.lateMin, a.totals.lateMinutes, t.fact)); r.push(kv(t.earlyMin, a.totals.earlyMinutes, t.fact)); r.push([t.punctuality, a.totals.punctualityPct === null ? '' : num1(a.totals.punctualityPct), note(t.calc)]); r.push([]);
  r.push([sec(t.branches), note(t.calc)]); r.push([t.branch, t.records, t.late, t.lateMin, t.punctuality].map(h));
  for (const b of a.byBranch) r.push([`${b.store_code} — ${b.store_name}`, int(b.records), int(b.late), int(b.lateMinutes), b.punctualityPct === null ? '' : num1(b.punctualityPct)]);
  r.push([]); r.push([sec(t.employees), note(t.calc)]); r.push([t.staff, t.name, t.records, t.late, t.lateMin].map(h));
  for (const e of a.byEmployee) r.push([e.staff_id, e.name, int(e.records), int(e.late), int(e.lateMinutes)]);
  r.push([]); r.push([sec(t.weekdays), note(t.calc)]); a.lateByWeekday.forEach((n, i) => r.push([t.days[i], int(n)]));
  r.push([]); r.push([sec(t.repeated), note(t.calc)]);
  if (a.repeatedLate.length === 0) r.push(['—']); for (const e of a.repeatedLate) r.push([e.staff_id, e.name, int(e.late)]);
  r.push([]); r.push([sec(t.exc), note(t.fact)]); r.push([t.exc, int(a.excuses.total)]);
  r.push([note(t.excStatus)]); for (const [k, v] of Object.entries(a.excuses.byStatus)) r.push([t.statuses[k] ?? k, int(v)]);
  r.push([note(t.excKind)]); for (const [k, v] of Object.entries(a.excuses.byKind)) r.push([t.kinds[k] ?? k, int(v)]);
  r.push([]); r.push([sec(t.verified), note(t.fact)]); r.push([t.staff, t.name, t.kind, t.date, t.reason].map(h));
  if (a.excuses.verified.length === 0) r.push(['—']); for (const x of a.excuses.verified) r.push([x.staff_id, x.employee_name, t.kinds[x.kind] ?? x.kind, x.work_date, { v: x.reason, s: 'wrap' }]);
  r.push([]); r.push([sec(t.obs), note(t.calc)]);
  for (const o of a.observations) r.push([o.code === 'PEAK_WEEKDAY' ? t.peak(t.days[o.values[0] as number], o.values[1] as number) : o.code === 'REPEATED_LATE' ? t.rep(o.values[0] as number, o.values[1] as number) : o.code === 'BEST_BRANCH' ? t.best(o.values[0] as string, o.values[1] as number) : t.worst(o.values[0] as string, o.values[1] as number)]);
  r.push([]); r.push([sec(t.ai)]); r.push([{ v: t.aiNone, s: 'wrap' }]); r.push([note(t.note2)]);
  return { name: t.summary, rows: r, colWidths: [46, 24, 14, 16, 18], rtl: meta.lang === 'ar' };
}
/** Raw Data export: the Raw Data sheet first, then the justifications. */
export function buildRawExport(rows: ReportRow[], excuses: ExcuseRow[], meta: Meta): Uint8Array { return buildXlsx([rawSheet(rows, meta.lang), excusesSheet(excuses, meta.lang)]); }
/** AI Analysis export: summary and analysis (with justifications) and a SEPARATE Raw Data sheet. The AI-interpretation section is explicitly unavailable until a provider is approved. */
export function buildAnalysisExport(rows: ReportRow[], excuses: ExcuseRow[], meta: Meta): Uint8Array { return buildXlsx([analysisSheet(analyze(rows, excuses), meta), rawSheet(rows, meta.lang), excusesSheet(excuses, meta.lang)]); }
/** Excuses (justifications) export: one sheet with every filtered excuse row. */
export function buildExcusesExport(excuses: ExcuseRow[], meta: Meta): Uint8Array { return buildXlsx([excusesSheet(excuses, meta.lang)]); }
