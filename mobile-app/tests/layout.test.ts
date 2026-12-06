import { breakpointFor, contentMaxWidth, formatSpan, pagePadding, shiftSpanMinutes, tileBasis, tileColumns } from '../src/utils/layout';

describe('responsive layout rules', () => {
  it('breakpoints: phone / tablet / desktop', () => {
    expect(breakpointFor(360)).toBe('compact'); expect(breakpointFor(599)).toBe('compact'); expect(breakpointFor(600)).toBe('medium');
    expect(breakpointFor(768)).toBe('medium'); expect(breakpointFor(1023)).toBe('medium'); expect(breakpointFor(1024)).toBe('expanded'); expect(breakpointFor(1440)).toBe('expanded');
  });
  it('content is capped only on wide screens and padding grows with the screen', () => {
    expect(contentMaxWidth('compact')).toBeUndefined(); expect(contentMaxWidth('medium')).toBe(760); expect(contentMaxWidth('expanded')).toBe(960);
    expect(pagePadding('compact')).toBe(16); expect(pagePadding('expanded')).toBe(24);
  });
  it('KPI tiles per row never exceed 100% of the row', () => {
    for (const bp of ['compact', 'medium', 'expanded'] as const) {
      const pct = parseInt(tileBasis(bp), 10); expect(pct * tileColumns(bp) <= 100).toBe(true); expect(pct > 15).toBe(true);
    }
    expect(tileColumns('compact')).toBe(2);
  });
});
describe('shift span display', () => {
  it('same-day, overnight and invalid spans', () => {
    expect(shiftSpanMinutes('09:00', '17:00')).toBe(480); expect(shiftSpanMinutes('22:00', '06:00')).toBe(480); expect(shiftSpanMinutes('08:30:00', '16:45:00')).toBe(495);
    expect(shiftSpanMinutes('09:00', '09:00')).toBeNull(); expect(shiftSpanMinutes('', '09:00')).toBeNull(); expect(shiftSpanMinutes('9', '10')).toBeNull();
    expect(formatSpan(480)).toBe('8h 00m'); expect(formatSpan(495)).toBe('8h 15m');
  });
});
