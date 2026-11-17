import { csvCell, isIsoDate, toCsv, validRange } from '../src/utils/csv';
describe('csv export', () => {
  it('escapes quotes, commas and newlines', () => { expect(csvCell('a,b')).toBe('"a,b"'); expect(csvCell('he said "x"')).toBe('"he said ""x"""'); expect(csvCell('l1\nl2')).toBe('"l1\nl2"'); });
  it('neutralizes formula injection but keeps plain numbers', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`); expect(csvCell('+1+1')).toBe("'+1+1"); expect(csvCell('@SUM(1)')).toBe("'@SUM(1)"); expect(csvCell('-5')).toBe('-5'); expect(csvCell(12)).toBe('12');
    expect(csvCell(null)).toBe('');
  });
  it('builds rows with CRLF', () => { expect(toCsv(['a', 'b'], [[1, 'x,y']])).toBe('a,b\r\n1,"x,y"\r\n'); });
  it('Arabic text is preserved verbatim', () => { expect(csvCell('محمد')).toBe('محمد'); });
});
describe('report date range', () => {
  it('validates ISO dates', () => { expect(isIsoDate('2026-02-28')).toBe(true); expect(isIsoDate('2026-02-30')).toBe(false); expect(isIsoDate('26-1-1')).toBe(false); });
  it('enforces ordering and the 92 day limit like the server', () => {
    expect(validRange('2026-09-01', '2026-09-30')).toBe('ok'); expect(validRange('2026-09-30', '2026-09-01')).toBe('range');
    expect(validRange('2026-01-01', '2026-04-03')).toBe('ok'); expect(validRange('2026-01-01', '2026-04-04')).toBe('range'); expect(validRange('x', '2026-01-01')).toBe('date');
  });
});
