// Round-trip: workbooks written by the mobile XLSX writer must be readable by the independent reader used by the schedule-import function.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildXlsx, safeSheetName, toBase64 } from '../../../../mobile-app/src/utils/xlsxWriter.ts';
import { readFirstSheetGrid } from '../../functions/schedule-import/xlsx.ts';

test('a workbook round-trips: strings, numbers, Arabic text, escaping', async () => {
  const bytes = buildXlsx([{ name: 'Raw Data', rows: [[{ v: 'Staff ID', s: 'header' }, { v: 'الاسم', s: 'header' }, { v: 'Late', s: 'header' }], ['1001', 'محمد <&> "x"', 12], ['1002', null, { v: 7.5, s: 'number1' }]], freezeHeaderRow: 1, autoFilter: true, colWidths: [12, 24, 8] }]);
  assert.ok(bytes[0] === 0x50 && bytes[1] === 0x4b); // ZIP signature
  const grid = await readFirstSheetGrid(bytes);
  assert.deepEqual(grid[0], ['Staff ID', 'الاسم', 'Late']);
  assert.deepEqual(grid[1], ['1001', 'محمد <&> "x"', 12]);
  assert.equal(grid[2][0], '1002'); assert.equal(grid[2][2], 7.5);
});
test('the first of several sheets is the one a reader sees, and sheet names are made valid and unique', async () => {
  const bytes = buildXlsx([{ name: 'Analysis', rows: [['A1']] }, { name: 'Raw Data', rows: [['B1']] }]);
  assert.deepEqual(await readFirstSheetGrid(bytes), [['A1']]);
  const used = new Set<string>();
  assert.equal(safeSheetName('A/B:C*D?[E]', used), 'A B C D  E'); assert.equal(safeSheetName('a b c d  e', used), 'a b c d  e 2'); assert.equal(safeSheetName('x'.repeat(40), used).length, 31);
});
test('control characters are stripped and formulas stay plain text', async () => {
  const grid = await readFirstSheetGrid(buildXlsx([{ name: 'S', rows: [['=SUM(1,1)\u0001ok', '@x']] }]));
  assert.equal(grid[0][0], '=SUM(1,1)ok'); assert.equal(grid[0][1], '@x'); // inline strings are never evaluated by Excel
});
test('base64 encoder matches Buffer', () => { for (const s of ['', 'a', 'ab', 'abc', 'abcd', 'مرحبا']) { const b = new TextEncoder().encode(s); assert.equal(toBase64(b), Buffer.from(b).toString('base64')); } });
test('empty workbook is rejected', () => { assert.throws(() => buildXlsx([])); });
