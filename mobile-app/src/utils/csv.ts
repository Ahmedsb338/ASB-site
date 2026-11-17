/** CSV for report export. Cells that could be interpreted as spreadsheet formulas are neutralized (CSV/formula injection). */
const FORMULA = /^[=+\-@\t\r]/;
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (FORMULA.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
export const isIsoDate = (s: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
/** Mirrors the server rule in rpc_attendance_report: from <= to and at most 92 days apart. */
export function validRange(from: string, to: string): 'ok' | 'date' | 'range' {
  if (!isIsoDate(from) || !isIsoDate(to)) return 'date';
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
  return days < 0 || days > 92 ? 'range' : 'ok';
}
