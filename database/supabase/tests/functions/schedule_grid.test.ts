// Run: node --experimental-strip-types --no-warnings --test database/supabase/tests/functions/schedule_grid.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cellRef, normCode, parseDate, summarize, validateGrid, type Cell, type Ctx } from '../../functions/schedule-import/grid.ts';

const ctx = (): Ctx => ({
  employees: new Set(['1001', '1002', '1003', '1004', '1005', '1006', '1007', '1008', 'e-9']),
  shifts: new Map([['AM', true], ['PM', true], ['BETWEEN', true], ['SUPPORT_AM', true], ['SUPPORT_PM', true], ['SUPPORT_BETWEEN', true], ['FULL', true], ['OLD', false]]),
});
const serial = (y: number, m: number, d: number) => Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
const codesOf = (r: ReturnType<typeof validateGrid>) => r.issues.map((i) => `${i.level}:${i.code}@${i.cell}`);

test('owner sample layout (real .xlsx read back): 8 employees x 31 days', () => {
  const grid = JSON.parse(readFileSync(new URL('./fixtures/template_grid.json', import.meta.url), 'utf8')) as Cell[][];
  const r = validateGrid(grid, ctx());
  assert.equal(r.ok, true, JSON.stringify(r.issues));
  assert.equal(r.month, '2026-12-01');
  assert.equal(r.stats.employees, 8); assert.equal(r.stats.days, 31);
  assert.equal(r.errorCount, 0);
  assert.equal(r.stats.filled + r.stats.blank, 8 * 31);
  assert.equal(r.rows.length, r.stats.filled);
  assert.ok(r.rows.some((x) => x.code === 'ANNUAL_LEAVE') && r.rows.some((x) => x.code === 'SICK_LEAVE') && r.rows.some((x) => x.code === 'SUPPORT_AM'));
  assert.ok(r.issues.some((i) => i.code === 'BLANK_CELLS'));            // day-off blanks are reported, not errors
  assert.equal(r.rows.find((x) => x.staff_id === '1003' && x.work_date === '2026-12-10')?.code, 'ANNUAL_LEAVE');
});
test('size is not fixed to B2:I32 (3 employees x 28 days)', () => {
  const g: Cell[][] = [[null, '1001', '1002', '1003']];
  for (let d = 1; d <= 28; d++) g.push([serial(2027, 2, d), 'AM', 'PM', 'FULL']);
  const r = validateGrid(g, ctx()); assert.equal(r.ok, true); assert.equal(r.stats.days, 28); assert.equal(r.month, '2027-02-01'); assert.equal(r.rows.length, 84);
});
test('normalizes codes', () => { assert.equal(normCode(' support am '), 'SUPPORT_AM'); assert.equal(normCode('Annual-Leave'), 'ANNUAL_LEAVE'); assert.equal(normCode('sick  leave'), 'SICK_LEAVE'); });
test('unknown / inactive shift codes are errors with exact cell', () => {
  const g: Cell[][] = [[null, '1001'], [serial(2026, 12, 1), 'NIGHT'], [serial(2026, 12, 2), 'old'], [serial(2026, 12, 3), 'AM']];
  const r = validateGrid(g, ctx()); assert.equal(r.ok, false);
  assert.ok(codesOf(r).includes('error:UNKNOWN_CODE@B2')); assert.ok(codesOf(r).includes('error:SHIFT_INACTIVE@B3'));
});
test('unknown and duplicate staff ids', () => {
  const g: Cell[][] = [[null, '1001', '9999', '1001'], [serial(2026, 12, 1), 'AM', 'AM', 'AM']];
  const r = validateGrid(g, ctx()); assert.ok(codesOf(r).includes('error:UNKNOWN_STAFF@C1')); assert.ok(codesOf(r).includes('error:DUPLICATE_STAFF@D1')); assert.equal(r.ok, false);
});
test('staff ids may be numeric cells or text, case-insensitive', () => {
  const g: Cell[][] = [[null, 1001, ' E-9 '], [serial(2026, 12, 1), 'AM', 'PM']];
  const r = validateGrid(g, ctx()); assert.equal(r.ok, true); assert.deepEqual(r.rows.map((x) => x.staff_id), ['1001', 'E-9']);
});
test('dates: invalid, duplicate, outside month', () => {
  const g: Cell[][] = [[null, '1001'], ['not a date', 'AM'], [serial(2026, 12, 5), 'AM'], [serial(2026, 12, 5), 'PM'], [serial(2027, 1, 2), 'AM'], [serial(2026, 12, 6), 'AM']];
  const r = validateGrid(g, ctx()); const c = codesOf(r);
  assert.ok(c.includes('error:INVALID_DATE@A2')); assert.ok(c.includes('error:DUPLICATE_DATE@A4')); assert.ok(c.includes('error:DATE_OUTSIDE_MONTH@A5')); assert.equal(r.month, '2026-12-01'); assert.equal(r.ok, false);
});
test('date parsing', () => {
  assert.equal(parseDate(serial(2026, 12, 1)), '2026-12-01'); assert.equal(parseDate('2026-12-01'), '2026-12-01');
  assert.equal(parseDate('01/12/2026'), '2026-12-01');            // day first
  assert.equal(parseDate('٠١/١٢/٢٠٢٦'), '2026-12-01');            // Arabic-Indic digits
  assert.equal(parseDate('31/02/2026'), null); assert.equal(parseDate('2026-13-01'), null); assert.equal(parseDate(12), null); assert.equal(parseDate(''), null); assert.equal(parseDate('tomorrow'), null);
});
test('row with entries but no date; column without staff id', () => {
  const g: Cell[][] = [[null, '1001'], [serial(2026, 12, 1), 'AM', 'PM'], [null, 'AM', null]];
  const r = validateGrid(g, ctx()); const c = codesOf(r);
  assert.ok(c.includes('error:NO_STAFF_ID_FOR_COLUMN@C2')); assert.ok(c.includes('error:MISSING_DATE@A3'));
});
test('empty or malformed sheets', () => {
  assert.equal(validateGrid([], ctx()).ok, false); assert.equal(validateGrid([[null]], ctx()).ok, false);
  const r = validateGrid([[null, null], [serial(2026, 12, 1), 'AM']], ctx()); assert.ok(codesOf(r).includes('error:NO_STAFF_IDS@B1'));
});
test('more than 31 date rows is rejected', () => {
  const g: Cell[][] = [[null, '1001']]; for (let i = 0; i < 33; i++) g.push([serial(2026, 12, 1), 'AM']);
  assert.ok(validateGrid(g, ctx()).issues.some((i) => i.code === 'TOO_MANY_DAYS'));
});
test('missing days of the month produce a warning; nothing valid -> not ok', () => {
  const g: Cell[][] = [[null, '1001'], [serial(2028, 2, 1), 'AM'], [serial(2028, 2, 2), 'AM']];
  const r = validateGrid(g, ctx()); assert.ok(r.issues.some((i) => i.code === 'MISSING_DAYS' && i.message.startsWith('27 day'))); // Feb 2028 has 29 days
  const none = validateGrid([[null, '1001'], [serial(2026, 12, 1), null]], ctx()); assert.equal(none.ok, false);
});
test('cell references use spreadsheet notation', () => { assert.equal(cellRef(0, 0), 'A1'); assert.equal(cellRef(1, 1), 'B2'); assert.equal(cellRef(31, 8), 'I32'); assert.equal(cellRef(0, 26), 'AA1'); });

// ---- Phase 4 additions: diagnostics, case handling, leading zeros ----
const ctx2 = (employees: string[], shifts: [string, boolean][]): Ctx => ({ employees: new Set(employees), shifts: new Map(shifts) });
test('shift codes: every supported code is accepted in any letter case / spacing', () => {
  const codes = ['am', 'Pm', 'BETWEEN', 'support am', 'Support-PM', 'SUPPORT_between', 'full', 'annual leave', 'Sick_Leave'];
  const shifts: [string, boolean][] = [['AM', true], ['PM', true], ['BETWEEN', true], ['SUPPORT_AM', true], ['SUPPORT_PM', true], ['SUPPORT_BETWEEN', true], ['FULL', true]];
  const g: Cell[][] = [[null, '1001'], ...codes.map((c, i) => [serial(2026, 9, i + 1), c] as Cell[])];
  const r = validateGrid(g, ctx2(['1001'], shifts));
  assert.equal(r.ok, true, JSON.stringify(r.issues.filter((i) => i.level === 'error')));
  assert.deepEqual(r.rows.map((x) => x.code), ['AM', 'PM', 'BETWEEN', 'SUPPORT_AM', 'SUPPORT_PM', 'SUPPORT_BETWEEN', 'FULL', 'ANNUAL_LEAVE', 'SICK_LEAVE']);
});
test('unconfigured shift codes are rejected precisely (not silently accepted) and summarized', () => {
  // Only AM configured, as observed on the live project: every PM cell must be reported with its cell, staff id, date and code.
  const g: Cell[][] = [[null, '1001', '1002'], [serial(2026, 9, 1), 'pm', 'AM'], [serial(2026, 9, 2), 'Pm', 'am']];
  const r = validateGrid(g, ctx2(['1001', '1002'], [['AM', true]]));
  assert.equal(r.ok, false); assert.equal(r.errorCount, 2);
  const i = r.issues.find((x) => x.cell === 'B2')!;
  assert.deepEqual({ code: i.code, row: i.row, col: i.col, staff_id: i.staff_id, date: i.date, value: i.value }, { code: 'UNKNOWN_CODE', row: 2, col: 'B', staff_id: '1001', date: '2026-09-01', value: 'PM' });
  const sm = summarize(r.issues).find((x) => x.code === 'UNKNOWN_CODE')!;
  assert.equal(sm.count, 2); assert.deepEqual(sm.values, ['PM']); assert.deepEqual(sm.cells, ['B2', 'B3']);
  assert.deepEqual(r.rows.map((x) => x.code), ['AM', 'AM']); // valid cells are still parsed, but the file is not ok -> nothing is staged
});
test('inactive shift is reported as SHIFT_INACTIVE, never auto-enabled', () => {
  const r = validateGrid([[null, '1001'], [serial(2026, 9, 1), 'old']], ctx2(['1001'], [['OLD', false]]));
  assert.equal(r.ok, false); assert.ok(r.issues.some((x) => x.level === 'error' && x.code === 'SHIFT_INACTIVE'));
});
test('numeric staff id header recovers leading zeros only when the match is unique, and says so', () => {
  const r = validateGrid([[null, 123], [serial(2026, 9, 1), 'AM']], ctx2(['00123'], [['AM', true]]));
  assert.equal(r.ok, true); assert.deepEqual(r.rows.map((x) => x.staff_id), ['00123']);
  const w = r.issues.find((x) => x.code === 'STAFF_ID_ZERO_PADDED')!; assert.equal(w.level, 'warning'); assert.equal(w.cell, 'B1');
});
test('numeric staff id that could be several employees is an error, not a guess', () => {
  const r = validateGrid([[null, 7], [serial(2026, 9, 1), 'AM']], ctx2(['007', '0007'], [['AM', true]]));
  assert.equal(r.ok, false); assert.ok(r.issues.some((x) => x.code === 'AMBIGUOUS_STAFF_ID'));
});
test('text staff id cell is never zero-padded implicitly', () => {
  const r = validateGrid([[null, '123'], [serial(2026, 9, 1), 'AM']], ctx2(['00123'], [['AM', true]]));
  assert.equal(r.ok, false); assert.ok(r.issues.some((x) => x.code === 'UNKNOWN_STAFF'));
});
test('exact numeric match wins and produces no zero-pad warning', () => {
  const r = validateGrid([[null, 1001], [serial(2026, 9, 1), 'AM']], ctx2(['1001', '01001'], [['AM', true]]));
  assert.equal(r.ok, true); assert.equal(r.issues.some((x) => x.code === 'STAFF_ID_ZERO_PADDED'), false); assert.deepEqual(r.rows.map((x) => x.staff_id), ['1001']);
});
test('numeric and text header resolving to the same employee is a duplicate', () => {
  const r = validateGrid([[null, 123, '00123'], [serial(2026, 9, 1), 'AM', 'AM']], ctx2(['00123'], [['AM', true]]));
  assert.ok(r.issues.some((x) => x.code === 'DUPLICATE_STAFF'));
});
test('duplicate rows (same employee and date) are rejected', () => {
  const r = validateGrid([[null, '1001'], [serial(2026, 9, 1), 'AM'], [serial(2026, 9, 1), 'AM']], ctx2(['1001'], [['AM', true]]));
  assert.equal(r.ok, false); assert.ok(r.issues.some((x) => x.code === 'DUPLICATE_DATE'));
});
test('summary counts all issues, not only the first N returned to the client', () => {
  const rows: Cell[][] = [[null, '1001']]; for (let d = 1; d <= 30; d++) rows.push([serial(2026, 9, d), 'PM']);
  const r = validateGrid(rows, ctx2(['1001'], [['AM', true]]));
  assert.equal(r.errorCount, 30); const sm = r.summary.find((x) => x.code === 'UNKNOWN_CODE')!; assert.equal(sm.count, 30); assert.equal(sm.cells.length, 5);
});

// ---- OFF (monthly non-working day) ----
test('OFF is accepted in any case as a non-working entry, separate from annual and sick leave', () => {
  const g: Cell[][] = [[null, '1001'], [serial(2026, 9, 1), 'off'], [serial(2026, 9, 2), 'Off'], [serial(2026, 9, 3), 'OFF'], [serial(2026, 9, 4), 'annual leave'], [serial(2026, 9, 5), 'AM']];
  const r = validateGrid(g, ctx2(['1001'], [['AM', true]]));
  assert.equal(r.ok, true, JSON.stringify(r.issues.filter((i) => i.level === 'error')));
  assert.deepEqual(r.rows.map((x) => x.code), ['OFF', 'OFF', 'OFF', 'ANNUAL_LEAVE', 'AM']);
});
test('OFF needs no shift configuration and never becomes a shift code', () => {
  const r = validateGrid([[null, '1001'], [serial(2026, 9, 1), 'off']], ctx2(['1001'], []));
  assert.equal(r.ok, true); assert.deepEqual(r.rows, [{ staff_id: '1001', work_date: '2026-09-01', code: 'OFF' }]);
});
test('look-alikes of OFF are rejected, not guessed', () => {
  const r = validateGrid([[null, '1001'], [serial(2026, 9, 1), 'of'], [serial(2026, 9, 2), 'day off']], ctx2(['1001'], [['AM', true]]));
  assert.equal(r.ok, false); assert.equal(r.issues.filter((i) => i.code === 'UNKNOWN_CODE').length, 2);
});
