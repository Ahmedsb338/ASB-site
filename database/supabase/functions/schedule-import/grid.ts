// Pure validation of a monthly schedule grid. No I/O, so it is unit-tested with plain Node.
// Accepted layout (per owner's sample): row 1 = Staff IDs starting at B1; column A = dates of ONE month starting at A2;
// body (B2 ...) = shift code or leave status. Size varies per store (any number of employees, up to 31 date rows).
export type Cell = string | number | boolean | Date | null | undefined;
export type Issue = {
  level: 'error' | 'warning'; cell: string; code: string; message: string; // message is an English fallback; clients localize by `code`
  row: number; col: string;                       // 1-based row and column letters of the offending cell
  staff_id?: string; date?: string; value?: string; // identifier/date/cell value (as typed, truncated) when the issue concerns one
};
export type SummaryItem = { code: string; level: 'error' | 'warning'; count: number; cells: string[]; values: string[] };
export type Row = { staff_id: string; work_date: string; code: string };
export type Ctx = { employees: Set<string>; shifts: Map<string, boolean> }; // employees: lowercase active staff ids; shifts: CODE -> active
export type Result = {
  ok: boolean; month: string | null; rows: Row[]; issues: Issue[]; summary: SummaryItem[]; errorCount: number; warningCount: number;
  stats: { employees: number; days: number; filled: number; blank: number };
};

// Non-working entries (no shift): approved leave and OFF (monthly day off). OFF is separate from both leave types.
export const LEAVES = new Set(['ANNUAL_LEAVE', 'SICK_LEAVE', 'OFF']);
export const MAX_COLUMNS = 300;
export const MAX_DATE_ROWS = 31;

const colName = (i: number): string => { let n = i + 1, s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
export const cellRef = (r: number, c: number) => `${colName(c)}${r + 1}`;
const toAscii = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
const isBlank = (v: Cell) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const text = (v: Cell): string => (isBlank(v) ? '' : typeof v === 'number' ? String(v) : v instanceof Date ? v.toISOString() : String(v).trim());
const iso = (y: number, m: number, d: number): string | null => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
};

/** Excel date serial, ISO text (YYYY-MM-DD), or D/M/YYYY text (day first, as used in Egypt). Anything else is invalid. */
export function parseDate(v: Cell): string | null {
  if (isBlank(v)) return null;
  if (v instanceof Date) return iso(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === 'number') {
    if (!(v >= 36526 && v <= 73415)) return null; // 2000-01-01 .. 2100-12-31
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
    return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const s = toAscii(String(v).trim());
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(s);
  if (m) return iso(+m[3], +m[2], +m[1]);
  return null;
}

/** "SUPPORT AM" / "support-am" -> SUPPORT_AM ; "Annual Leave" -> ANNUAL_LEAVE */
export const normCode = (v: Cell): string => text(v).toUpperCase().replace(/[\s\-]+/g, '_').replace(/^_+|_+$/g, '');

/** Groups issues by code (over ALL issues, not just the first N) so a client can say "30 cells use PM, which is not configured". */
export function summarize(issues: Issue[]): SummaryItem[] {
  const m = new Map<string, SummaryItem>();
  for (const i of issues) {
    const k = `${i.level}:${i.code}`; let it = m.get(k);
    if (!it) { it = { code: i.code, level: i.level, count: 0, cells: [], values: [] }; m.set(k, it); }
    it.count++;
    if (it.cells.length < 5) it.cells.push(i.cell);
    if (i.value && it.values.length < 10 && !it.values.includes(i.value)) it.values.push(i.value);
  }
  return [...m.values()].sort((a, b) => (a.level === b.level ? b.count - a.count : a.level === 'error' ? -1 : 1));
}

export function validateGrid(grid: Cell[][], ctx: Ctx): Result {
  const issues: Issue[] = [];
  type X = { staff_id?: string; date?: string; value?: string };
  const split = (cell: string) => { const m = /^([A-Z]+)(\d+)$/.exec(cell); return { col: m ? m[1] : cell, row: m ? Number(m[2]) : 0 }; };
  const err = (cell: string, code: string, message: string, x: X = {}) => issues.push({ level: 'error', cell, code, message, ...split(cell), ...x });
  const warn = (cell: string, code: string, message: string, x: X = {}) => issues.push({ level: 'warning', cell, code, message, ...split(cell), ...x });
  const out: Row[] = [];
  const stats = { employees: 0, days: 0, filled: 0, blank: 0 };
  const finish = (month: string | null): Result => {
    const errorCount = issues.filter((i) => i.level === 'error').length;
    return { ok: errorCount === 0 && out.length > 0, month, rows: out, issues, summary: summarize(issues), errorCount, warningCount: issues.length - errorCount, stats };
  };

  if (!Array.isArray(grid) || grid.length < 2 || !Array.isArray(grid[0])) { err('A1', 'EMPTY_SHEET', 'The sheet is empty. Row 1 must hold Staff IDs (from B1) and column A the dates (from A2).'); return finish(null); }
  const header = grid[0];
  let last = 0;
  for (let c = header.length - 1; c >= 1; c--) if (!isBlank(header[c])) { last = c; break; }
  if (last === 0) { err('B1', 'NO_STAFF_IDS', 'No Staff IDs found in row 1 starting at B1.'); return finish(null); }
  if (last > MAX_COLUMNS) { err(cellRef(0, MAX_COLUMNS), 'TOO_MANY_COLUMNS', `More than ${MAX_COLUMNS} employee columns.`); return finish(null); }

  // Staff columns. Matching is case-insensitive. Excel strips leading zeros from NUMERIC cells (00123 -> 123): for a numeric header
  // cell only, a UNIQUE active employee whose ID equals the digits plus leading zeros is accepted and the match is reported as a warning.
  const byStripped = new Map<string, string[]>();
  for (const e of ctx.employees) if (/^\d+$/.test(e)) { const k = e.replace(/^0+(?=\d)/, ''); byStripped.set(k, [...(byStripped.get(k) ?? []), e]); }
  const staffOf = new Map<number, string>(); const seen = new Map<string, string>();
  for (let c = 1; c <= last; c++) {
    const ref = cellRef(0, c); const raw = toAscii(text(header[c]));
    if (!raw) { err(ref, 'MISSING_STAFF_ID', 'Empty Staff ID cell between employee columns.'); continue; }
    let key = raw.toLowerCase(); let shown = raw;
    if (!ctx.employees.has(key) && typeof header[c] === 'number' && /^\d+$/.test(key)) {
      const cands = byStripped.get(key.replace(/^0+(?=\d)/, '')) ?? [];
      if (cands.length === 1) { warn(ref, 'STAFF_ID_ZERO_PADDED', `Staff ID ${raw} was matched to ${cands[0]} (Excel removes leading zeros from numeric cells; format the cell as Text).`, { staff_id: raw, value: cands[0] }); key = cands[0]; shown = cands[0]; }
      else if (cands.length > 1) { err(ref, 'AMBIGUOUS_STAFF_ID', `Staff ID ${raw} matches more than one employee once leading zeros are ignored; format the cell as Text and type the full ID.`, { staff_id: raw }); continue; }
    }
    if (seen.has(key)) { err(ref, 'DUPLICATE_STAFF', `Staff ID "${raw}" is repeated (first at ${seen.get(key)}).`, { staff_id: raw }); continue; }
    seen.set(key, ref);
    if (!ctx.employees.has(key)) { err(ref, 'UNKNOWN_STAFF', `Staff ID "${raw}" is not an active employee of this store.`, { staff_id: raw }); continue; }
    staffOf.set(c, shown);
  }
  stats.employees = staffOf.size;

  // Date rows
  type D = { r: number; date: string };
  const dates: D[] = [];
  let dateRows = 0;
  for (let r = 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const dv = row[0];
    if (isBlank(dv)) {
      let any = false; for (let c = 1; c <= last; c++) if (!isBlank(row[c])) { any = true; break; }
      if (any) err(cellRef(r, 0), 'MISSING_DATE', 'This row has schedule entries but no date in column A.');
      continue;
    }
    dateRows++;
    if (dateRows > MAX_DATE_ROWS) { err(cellRef(r, 0), 'TOO_MANY_DAYS', `More than ${MAX_DATE_ROWS} date rows; one file holds one month.`); break; }
    const d = parseDate(dv);
    if (!d) { err(cellRef(r, 0), 'INVALID_DATE', `"${text(dv).slice(0, 30)}" is not a valid date (use an Excel date, YYYY-MM-DD or D/M/YYYY).`, { value: text(dv).slice(0, 30) }); continue; }
    dates.push({ r, date: d });
  }
  // Month = the most common year-month among valid dates
  const counts = new Map<string, number>();
  for (const x of dates) { const k = x.date.slice(0, 7); counts.set(k, (counts.get(k) ?? 0) + 1); }
  let ym: string | null = null, best = 0;
  for (const [k, n] of counts) if (n > best) { ym = k; best = n; }
  const month = ym ? `${ym}-01` : null;

  const usable: D[] = []; const dateSeen = new Map<string, string>();
  for (const x of dates) {
    const ref = cellRef(x.r, 0);
    if (x.date.slice(0, 7) !== ym) { err(ref, 'DATE_OUTSIDE_MONTH', `Date ${x.date} is outside the month ${ym} (one file holds one month).`, { date: x.date }); continue; }
    if (dateSeen.has(x.date)) { err(ref, 'DUPLICATE_DATE', `Date ${x.date} is repeated (first at ${dateSeen.get(x.date)}).`, { date: x.date }); continue; }
    dateSeen.set(x.date, ref); usable.push(x);
  }
  stats.days = usable.length;
  if (ym) {
    const [yy, mm] = ym.split('-').map(Number);
    const dim = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    if (usable.length < dim) warn('A1', 'MISSING_DAYS', `${dim - usable.length} day(s) of ${ym} have no row; they will have no schedule entry.`);
  }

  // Body
  const filledBy = new Map<string, number>();
  for (const x of usable) {
    const row = grid[x.r] ?? [];
    for (const [c, staff] of staffOf) {
      const v = row[c]; const ref = cellRef(x.r, c);
      if (isBlank(v)) { stats.blank++; continue; }
      const code = normCode(v);
      if (LEAVES.has(code)) { out.push({ staff_id: staff, work_date: x.date, code }); stats.filled++; filledBy.set(staff, (filledBy.get(staff) ?? 0) + 1); continue; }
      const active = ctx.shifts.get(code);
      if (active === true) { out.push({ staff_id: staff, work_date: x.date, code }); stats.filled++; filledBy.set(staff, (filledBy.get(staff) ?? 0) + 1); }
      else if (active === false) err(ref, 'SHIFT_INACTIVE', `Shift "${code}" exists but is inactive.`, { staff_id: staff, date: x.date, value: code });
      else err(ref, 'UNKNOWN_CODE', `"${text(v).slice(0, 30)}" is not a configured shift or an approved leave status.`, { staff_id: staff, date: x.date, value: code.slice(0, 30) });
    }
  }
  // Data in columns that have no Staff ID in row 1
  const flagged = new Set<number>();
  for (let r = 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    for (let c = last + 1; c < row.length; c++) if (!isBlank(row[c]) && !flagged.has(c)) { flagged.add(c); err(cellRef(r, c), 'NO_STAFF_ID_FOR_COLUMN', 'This column has entries but no Staff ID in row 1.'); }
  }
  if (stats.blank > 0) warn('B2', 'BLANK_CELLS', `${stats.blank} empty cell(s) will be treated as "no scheduled entry".`);
  const idle = [...staffOf.values()].filter((s) => !filledBy.get(s));
  if (idle.length) warn('B1', 'NO_ENTRIES_FOR_STAFF', `No schedule entries for: ${idle.slice(0, 5).join(', ')}${idle.length > 5 ? '…' : ''}`);
  return finish(month);
}
