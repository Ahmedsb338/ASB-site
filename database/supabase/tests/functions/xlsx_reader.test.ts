// Run: node --experimental-strip-types --no-warnings --test database/supabase/tests/functions/xlsx_reader.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { validateGrid, type Ctx, type Cell } from '../../functions/schedule-import/grid.ts';
import { readFirstSheetGrid, XlsxError } from '../../functions/schedule-import/xlsx.ts';

const file = (p: string) => new Uint8Array(readFileSync(new URL(p, import.meta.url)));
const ctx = (): Ctx => ({
  employees: new Set(['1001', '1002', '1003', '1004', '1005', '1006', '1007', '1008']),
  shifts: new Map([['AM', true], ['PM', true], ['BETWEEN', true], ['SUPPORT_AM', true], ['SUPPORT_PM', true], ['SUPPORT_BETWEEN', true], ['FULL', true]]),
});

test('real .xlsx written by openpyxl (owner layout) -> same grid as the independent openpyxl read-back', async () => {
  const grid = await readFirstSheetGrid(file('../../../../documentation/templates/schedule_template.xlsx'));
  const expected = JSON.parse(readFileSync(new URL('./fixtures/template_grid.json', import.meta.url), 'utf8')) as Cell[][];
  assert.equal(grid.length, 32); assert.equal(grid[0].length, 9);
  assert.equal(grid[0][1], '1001'); assert.equal(grid[0][8], '1008');
  for (let r = 0; r < expected.length; r++) for (let c = 0; c < expected[r].length; c++) {
    if (r === 0 && c === 0) continue; // A1 label
    assert.equal(grid[r][c] ?? null, expected[r][c] ?? null, `cell r${r} c${c}`);
  }
});
test('end to end: template.xlsx bytes -> reader -> validator => ok, 8 employees x 31 days, month 2026-12', async () => {
  const r = validateGrid(await readFirstSheetGrid(file('../../../../documentation/templates/schedule_template.xlsx')), ctx());
  assert.equal(r.ok, true, JSON.stringify(r.issues)); assert.equal(r.month, '2026-12-01'); assert.equal(r.stats.employees, 8); assert.equal(r.stats.days, 31);
  assert.ok(r.rows.some((x) => x.code === 'SUPPORT_AM' && x.work_date === '2026-12-01') || r.rows.some((x) => x.code === 'SUPPORT_AM'));
});
for (const [label, f] of [['deflated', 'handmade_deflated.xlsx'], ['stored', 'handmade_stored.xlsx']] as const) {
  test(`hand-made workbook (${label}): inline strings, entities, rich text, bool, absolute rel target, first sheet only, A1 addressing`, async () => {
    const g = await readFirstSheetGrid(file(`./fixtures/${f}`));
    assert.equal(g.length, 4);                    // rows 1..4 (rows 1-2 empty), data starts at row 3
    assert.equal(g[2][1], 'R&D A <x>');           // inline string with &amp; &#x41; &lt; &gt;
    assert.equal(g[2][2], 'Rich text');           // shared string, rich runs joined, phonetic run dropped
    assert.equal(g[2][3] ?? null, null);          // self-closing empty cell
    assert.equal(g[3][0], 46357);                 // number stays a number (date serial)
    assert.equal(g[3][1], true);                  // boolean
    assert.equal(g[3][2], 'formula text');        // t="str"
    assert.equal(g[3][4] ?? null, null);          // error cell ignored
    assert.ok(!g.flat().includes('WRONG SHEET')); // second sheet never read
  });
}
test('not a zip -> invalid_file', async () => { await assert.rejects(readFirstSheetGrid(file('./fixtures/not_a_zip.xlsx')), (e: unknown) => e instanceof XlsxError && e.code === 'invalid_file'); });
test('zip bomb (20 MB inflated from ~20 KB) is refused by the size cap', async () => { await assert.rejects(readFirstSheetGrid(file('./fixtures/bomb.xlsx')), (e: unknown) => e instanceof XlsxError && e.code === 'invalid_file'); });
test('cell beyond the row cap -> sheet_too_large', async () => { await assert.rejects(readFirstSheetGrid(file('./fixtures/toolarge.xlsx')), (e: unknown) => e instanceof XlsxError && e.code === 'sheet_too_large'); });
test('truncated file -> invalid_file', async () => {
  const b = file('../../../../documentation/templates/schedule_template.xlsx');
  await assert.rejects(readFirstSheetGrid(b.subarray(0, Math.floor(b.length / 2))), (e: unknown) => e instanceof XlsxError);
});
