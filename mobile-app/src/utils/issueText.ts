import type { Dict } from '../localization/ar';

export type UploadIssue = {
  level: 'error' | 'warning'; cell: string; code: string; message: string;
  row?: number; col?: string; staff_id?: string; date?: string; value?: string;
};

const LRE = '\u202A', PDF = '\u202C';
const ARABIC = /[\u0600-\u06FF]/;
const NUMERIC = /^[0-9:./\-+%\s]+$/;
/**
 * Fills {placeholders}. In an Arabic template, values made only of digits and date/time punctuation (dates, times, counts, percentages) are wrapped in a left-to-right
 * embedding so "2026-11-18" is not visually reversed by the bidi algorithm. English templates are returned exactly as before.
 */
export const fmt = (tpl: string, vars: Record<string, string | number | undefined>): string => {
  const rtl = ARABIC.test(tpl);
  return tpl.replace(/\{(\w+)\}/g, (_m, k: string) => {
    if (vars[k] === undefined || vars[k] === '') return '—';
    const v = String(vars[k]);
    return rtl && NUMERIC.test(v) ? `${LRE}${v}${PDF}` : v;
  });
};

const dict = (t: Dict) => t as unknown as Record<string, string>;

/** Localized, structured explanation of a validator issue. The raw server `message` is English-only and is used only for unknown codes. */
export function issueText(t: Dict, i: UploadIssue): { where: string; what: string; fix: string } {
  const d = dict(t);
  const what = d[`iss_${i.code}`] ?? d.iss_generic;
  const fix = d[`fix_${i.code}`] ?? d.fix_generic;
  const vars = { cell: i.cell, row: i.row, col: i.col, staff: i.staff_id, date: i.date, value: i.value, code: i.code };
  return { where: fmt(d.issueWhere, vars), what: fmt(what, vars), fix: fmt(fix, vars) };
}

export type SummaryItem = { code: string; level: 'error' | 'warning'; count: number; cells: string[]; values: string[] };
export function summaryLine(t: Dict, s: SummaryItem): string | null {
  return s.level === 'error' && (s.code === 'UNKNOWN_CODE' || s.code === 'SHIFT_INACTIVE')
    ? fmt(dict(t).summaryCodes, { count: s.count, values: s.values.join(', ') }) : null;
}

const ERR: Record<string, string> = {
  forbidden: 'errForbidden', file_too_large: 'errFileBig', invalid_file: 'errInvalidFile', sheet_too_large: 'errSheetTooLarge',
  upload_not_pending: 'errUploadPending', network_error: 'errNetwork', too_many_attempts: 'errTooMany',
};
/** Cell-edit RPC result codes -> localized message. */
export function cellEditMessage(t: Dict, code: string | undefined, value?: string): string {
  const d = dict(t); const m: Record<string, string> = {
    UNKNOWN_CODE: 'schedErrUnknownCode', SHIFT_INACTIVE: 'schedErrInactiveCode', STALE_ENTRY: 'schedErrStale', HAS_ATTENDANCE: 'schedErrHasAttendance',
    DATE_IN_PAST: 'schedErrPast', DATE_TOO_FAR: 'schedErrTooFar', EMPLOYEE_INACTIVE: 'schedErrEmployeeInactive', STORE_INACTIVE: 'schedErrStoreInactive',
  };
  return fmt(d[m[code ?? ''] ?? 'errGeneric'], { code: value });
}
export const uploadErrorKey = (e: string): string => ERR[e] ?? 'errGeneric';
