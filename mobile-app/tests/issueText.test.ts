import { cellEditMessage, fmt, issueText, summaryLine } from '../src/utils/issueText';
import { en } from '../src/localization/en';
import { ar } from '../src/localization/ar';

const codes = ['EMPTY_SHEET', 'NO_STAFF_IDS', 'MISSING_STAFF_ID', 'AMBIGUOUS_STAFF_ID', 'DUPLICATE_STAFF', 'UNKNOWN_STAFF', 'STAFF_ID_ZERO_PADDED', 'MISSING_DATE',
  'INVALID_DATE', 'DATE_OUTSIDE_MONTH', 'DUPLICATE_DATE', 'TOO_MANY_DAYS', 'TOO_MANY_COLUMNS', 'NO_STAFF_ID_FOR_COLUMN', 'UNKNOWN_CODE', 'SHIFT_INACTIVE', 'BLANK_CELLS', 'MISSING_DAYS', 'NO_ENTRIES_FOR_STAFF'];

describe('upload diagnostics are localized, structured and language-safe', () => {
  it('every validator code has an explanation and a corrective action in both languages', () => {
    for (const code of codes) for (const t of [en, ar]) {
      const x = issueText(t, { level: 'error', cell: 'B2', code, message: 'raw', row: 2, col: 'B', staff_id: '1001', date: '2026-09-01', value: 'PM' });
      expect(x.what.includes('{')).toBe(false); expect(x.fix.includes('{')).toBe(false); expect(x.what.length > 3).toBe(true); expect(x.fix.length > 3).toBe(true);
    }
  });
  it('UNKNOWN_CODE shows row, column, staff id, date and the offending code; the code itself is never translated', () => {
    const i = { level: 'error' as const, cell: 'B2', code: 'UNKNOWN_CODE', message: 'x', row: 2, col: 'B', staff_id: '1001', date: '2026-09-01', value: 'PM' };
    for (const t of [en, ar]) {
      const x = issueText(t, i);
      expect(x.what.includes('"PM"')).toBe(true); expect(x.what.includes('1001')).toBe(true); expect(x.what.includes('2026-09-01')).toBe(true);
      expect(x.where.includes('2')).toBe(true); expect(x.where.includes('B')).toBe(true);
    }
    expect(issueText(en, i).what).not.toBe(issueText(ar, i).what);
  });
  it('unknown server codes fall back to a generic localized text, never to English-only raw text', () => {
    const x = issueText(ar, { level: 'error', cell: 'A1', code: 'SOMETHING_NEW', message: 'English only' });
    expect(x.what.includes('English only')).toBe(false); expect(x.what.includes('SOMETHING_NEW')).toBe(true);
  });
  it('summary names the unconfigured codes', () => {
    const s = { code: 'UNKNOWN_CODE', level: 'error' as const, count: 30, cells: ['B2'], values: ['PM', 'FULL'] };
    expect(summaryLine(en, s)).toBe('30 cells use codes that are not configured: PM, FULL.');
    expect((summaryLine(ar, s) ?? '').includes('PM, FULL')).toBe(true);
    expect(summaryLine(en, { ...s, code: 'DUPLICATE_DATE' })).toBeNull();
  });
});

describe('cell-edit messages', () => {
  it('map every server result code to a localized message that keeps the typed code verbatim', () => {
    for (const code of ['UNKNOWN_CODE', 'SHIFT_INACTIVE', 'STALE_ENTRY', 'HAS_ATTENDANCE', 'DATE_IN_PAST', 'DATE_TOO_FAR', 'EMPLOYEE_INACTIVE', 'STORE_INACTIVE']) {
      for (const t of [en, ar]) expect(cellEditMessage(t, code, 'PM').includes('{')).toBe(false);
    }
    expect(cellEditMessage(en, 'UNKNOWN_CODE', 'XX').includes('"XX"')).toBe(true);
    expect(cellEditMessage(ar, 'UNKNOWN_CODE', 'XX').includes('"XX"')).toBe(true);
    expect(cellEditMessage(ar, 'UNKNOWN_CODE', 'XX')).not.toBe(cellEditMessage(en, 'UNKNOWN_CODE', 'XX'));
    expect(cellEditMessage(en, 'nope')).toBe(en.errGeneric);
  });
  it('fmt fills placeholders and shows a dash for missing values', () => { expect(fmt('a {x} b {y}', { x: 1 })).toBe('a 1 b —'); });
});

describe('fmt in Arabic templates', () => {
  it('keeps dates, times and numbers left-to-right (embedding) and leaves English templates untouched', () => {
    expect(fmt('تاريخ {date}', { date: '2026-11-18' })).toBe('تاريخ \u202A2026-11-18\u202C');
    expect(fmt('حتى {time}', { time: '09:33' })).toBe('حتى \u202A09:33\u202C');
    expect(fmt('اسم {n}', { n: 'أحمد' })).toBe('اسم أحمد');
    expect(fmt('on {date}', { date: '2026-11-18' })).toBe('on 2026-11-18');
    expect(fmt('تاريخ {d}', {})).toBe('تاريخ —');
  });
});
