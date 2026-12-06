import { excuseErrorKey, KIND_LABEL, STATUS_LABEL, validateExcuse, EXCUSE_KINDS } from '../src/utils/excuses';
import { en } from '../src/localization/en';
import { ar } from '../src/localization/ar';
describe('excuse form validation and messages', () => {
  it('accepts a valid excuse', () => { expect(validateExcuse({ kind: 'absence', date: '2026-11-10', reason: 'Family emergency' })).toBeNull(); });
  it('rejects bad dates, short and long reasons and unknown kinds', () => {
    expect(validateExcuse({ kind: 'absence', date: '10/11/2026', reason: 'ok reason' })).toBe('excErrDate');
    expect(validateExcuse({ kind: 'absence', date: '2026-02-30', reason: 'ok reason' })).toBe('excErrDate');
    expect(validateExcuse({ kind: 'absence', date: '2026-11-10', reason: 'ab' })).toBe('excErrReason');
    expect(validateExcuse({ kind: 'absence', date: '2026-11-10', reason: 'x'.repeat(1001) })).toBe('excErrReason');
    expect(validateExcuse({ kind: 'bogus', date: '2026-11-10', reason: 'valid reason' })).toBe('errGeneric');
  });
  it('maps database errors to localized message keys', () => {
    expect(excuseErrorKey('42501')).toBe('errForbidden'); expect(excuseErrorKey('23505')).toBe('excErrDuplicate');
    expect(excuseErrorKey('22023', 'invalid date')).toBe('excErrServerDate'); expect(excuseErrorKey('22023', 'invalid reason')).toBe('excErrReason'); expect(excuseErrorKey('XX000')).toBe('errGeneric');
  });
  it('every kind and status has Arabic and English labels', () => {
    for (const k of EXCUSE_KINDS) { expect(typeof (en as Record<string, string>)[KIND_LABEL[k]]).toBe('string'); expect(typeof (ar as Record<string, string>)[KIND_LABEL[k]]).toBe('string'); }
    for (const s of Object.values(STATUS_LABEL)) { expect(typeof (en as Record<string, string>)[s]).toBe('string'); expect(typeof (ar as Record<string, string>)[s]).toBe('string'); }
  });
});
