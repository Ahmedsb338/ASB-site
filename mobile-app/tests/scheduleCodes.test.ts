import { checkScheduleCode, displayScheduleCode, LEAVE_CODES, normalizeScheduleCode, SHIFT_CODES } from '../src/utils/scheduleCodes';
import { en } from '../src/localization/en';
import { ar } from '../src/localization/ar';

const configured = SHIFT_CODES.map((code) => ({ code: code as string, active: true }));

describe('canonical schedule codes', () => {
  it('uppercase, lowercase and mixed case are equivalent and normalize to the canonical code', () => {
    for (const c of SHIFT_CODES) {
      for (const v of [c, c.toLowerCase(), c[0] + c.slice(1).toLowerCase(), c.split('').map((ch, i) => (i % 2 ? ch.toLowerCase() : ch)).join('')]) {
        expect(normalizeScheduleCode(v)).toBe(c);
      }
    }
  });
  it('spaces and hyphens normalize to underscores, surrounding whitespace is ignored', () => {
    expect(normalizeScheduleCode(' support am ')).toBe('SUPPORT_AM');
    expect(normalizeScheduleCode('Support-PM')).toBe('SUPPORT_PM');
    expect(normalizeScheduleCode('support - between')).toBe('SUPPORT_BETWEEN');
    expect(normalizeScheduleCode('annual leave')).toBe('ANNUAL_LEAVE');
    expect(normalizeScheduleCode('Sick_Leave')).toBe('SICK_LEAVE');
    expect(normalizeScheduleCode('-am-')).toBe('AM');
    expect(normalizeScheduleCode(null)).toBe('');
    expect(normalizeScheduleCode(undefined)).toBe('');
  });
  it('is idempotent', () => { for (const c of [...SHIFT_CODES, ...LEAVE_CODES]) expect(normalizeScheduleCode(normalizeScheduleCode(c))).toBe(c); });
  it('never maps different codes to the same value', () => {
    const all = [...SHIFT_CODES, ...LEAVE_CODES].map((c) => normalizeScheduleCode(c)); expect(new Set(all).size).toBe(all.length);
  });
});

describe('validation against configured shifts', () => {
  it('accepts every supported code in any case when configured and active', () => {
    for (const c of SHIFT_CODES) for (const v of [c, c.toLowerCase()]) expect(checkScheduleCode(v, configured)).toEqual({ ok: true, code: c });
    expect(checkScheduleCode('annual leave', [])).toEqual({ ok: true, code: 'ANNUAL_LEAVE' });
    expect(checkScheduleCode('sick_leave', [])).toEqual({ ok: true, code: 'SICK_LEAVE' });
  });
  it('rejects unknown codes (never auto-creates a shift)', () => {
    expect(checkScheduleCode('xx', configured)).toEqual({ ok: false, reason: 'unknown', code: 'XX' });
    expect(checkScheduleCode('pm', [{ code: 'AM', active: true }])).toEqual({ ok: false, reason: 'unknown', code: 'PM' });
    expect(checkScheduleCode('', configured)).toEqual({ ok: false, reason: 'unknown', code: '' });
  });
  it('rejects inactive shifts', () => {
    expect(checkScheduleCode('pm', [{ code: 'PM', active: false }])).toEqual({ ok: false, reason: 'inactive', code: 'PM' });
  });
  it('Arabic-letter or translated names are not codes', () => {
    expect(checkScheduleCode('صباحي', configured).ok).toBe(false);
    expect(checkScheduleCode(ar.leaveAnnual, configured).ok).toBe(false); // Arabic label is not a code
    expect(checkScheduleCode(ar.leaveSick, configured).ok).toBe(false);
    // The English words "Annual leave" are the same identifier as ANNUAL_LEAVE after normalization (same as the Excel path); the stored value is the canonical code.
    expect(checkScheduleCode(en.leaveAnnual, configured)).toEqual({ ok: true, code: 'ANNUAL_LEAVE' });
  });
});

describe('stored/displayed codes never depend on the UI language', () => {
  const stored = [...SHIFT_CODES, ...LEAVE_CODES, null];
  for (const lang of ['ar', 'en'] as const) {
    it(`display in ${lang} mode equals the stored canonical code`, () => {
      for (const c of stored) expect(displayScheduleCode(c)).toBe(c ?? '');
    });
    it(`normalizing mixed-case input typed in ${lang} mode yields the same stored code`, () => {
      // the language selects only UI text; it is not an input to normalization (function signature has no language parameter)
      expect(normalizeScheduleCode('Support Am')).toBe('SUPPORT_AM');
      expect(normalizeScheduleCode.length).toBe(1);
      expect(displayScheduleCode.length).toBe(1);
    });
  }
  it('Arabic and English dictionaries define the same validation message keys (message text may differ, codes never do)', () => {
    for (const k of ['schedErrUnknownCode', 'schedErrInactiveCode', 'schedErrEmptyCode'] as const) {
      expect(typeof (en as Record<string, string>)[k]).toBe('string'); expect(typeof (ar as Record<string, string>)[k]).toBe('string');
      expect((en as Record<string, string>)[k]).not.toBe((ar as Record<string, string>)[k]);
    }
  });
});

describe('OFF (monthly day off)', () => {
  it('is a canonical non-working code in every case and needs no configured shift', () => {
    for (const v of ['off', 'Off', 'OFF', ' oFF ']) expect(checkScheduleCode(v, [])).toEqual({ ok: true, code: 'OFF' });
    expect(LEAVE_CODES.includes('OFF')).toBe(true);
  });
  it('is distinct from annual and sick leave and is never translated', () => {
    expect(normalizeScheduleCode('off')).not.toBe(normalizeScheduleCode('annual leave'));
    expect(displayScheduleCode('OFF')).toBe('OFF');
    expect(checkScheduleCode('day off', []).ok).toBe(false);
  });
  it('has localized messages while the code itself stays OFF', () => {
    expect((en as Record<string, string>).att_DAY_OFF).not.toBe((ar as Record<string, string>).att_DAY_OFF);
    expect(en.leaveOff.includes('OFF') && ar.leaveOff.includes('OFF')).toBe(true);
  });
});
