import { isStrongEnoughPassword, isValidEmail, isValidInviteToken, isValidLoginId } from '../src/utils/validation';

describe('validation', () => {
  it('login id', () => { expect(isValidLoginId('1001')).toBe(true); expect(isValidLoginId('ST-01_a')).toBe(true); expect(isValidLoginId('a b')).toBe(false); expect(isValidLoginId('')).toBe(false); expect(isValidLoginId('x'.repeat(33))).toBe(false); });
  it('email', () => { expect(isValidEmail('a@b.co')).toBe(true); expect(isValidEmail('a@b')).toBe(false); });
  it('invite token', () => { expect(isValidInviteToken('a'.repeat(64))).toBe(true); expect(isValidInviteToken('A'.repeat(64))).toBe(false); expect(isValidInviteToken('abc')).toBe(false); });
  it('password policy (min 12)', () => { expect(isStrongEnoughPassword('a'.repeat(12))).toBe(true); expect(isStrongEnoughPassword('a'.repeat(11))).toBe(false); });
});

import { isValidFullName, isValidPhone, isValidStaffId } from '../src/utils/validation';
describe('invite form validation', () => {
  it('phone optional but must be E.164-like when given', () => { expect(isValidPhone('')).toBe(true); expect(isValidPhone('+201000000000')).toBe(true); expect(isValidPhone('12-34')).toBe(false); });
  it('staff id', () => { expect(isValidStaffId('E-001')).toBe(true); expect(isValidStaffId('bad id')).toBe(false); });
  it('full name', () => { expect(isValidFullName('Al')).toBe(true); expect(isValidFullName('A')).toBe(false); });
});

import { ar } from '../src/localization/ar';
import { en } from '../src/localization/en';
import { attendanceMessage } from '../src/utils/attendanceCodes';
describe('attendance messages', () => {
  it('maps known server codes in both languages', () => {
    for (const c of ['OUTSIDE_RADIUS', 'POOR_ACCURACY', 'PASSKEY_REQUIRED', 'JUSTIFICATION_REQUIRED', 'NO_SCHEDULE', 'ALREADY_CHECKED_IN']) {
      expect(attendanceMessage(ar, c)).not.toBe(ar.errGeneric);
      expect(attendanceMessage(en, c)).not.toBe(en.errGeneric);
    }
  });
  it('falls back for unknown codes', () => { expect(attendanceMessage(en, 'WHATEVER')).toBe(en.errGeneric); expect(attendanceMessage(en, null)).toBe(en.errGeneric); });
  it('Arabic and English dictionaries have identical keys', () => { expect(Object.keys(en).sort()).toEqual(Object.keys(ar).sort()); });
});

import { isValidAreaCode, isValidStoreCode, parseCoordinate, parseRadius } from '../src/utils/validation';
describe('area / store creation validation', () => {
  it('codes', () => { expect(isValidAreaCode('AREA-01')).toBe(true); expect(isValidAreaCode('A')).toBe(false); expect(isValidStoreCode('ST-001')).toBe(true); expect(isValidStoreCode('ab')).toBe(false); expect(isValidStoreCode('has space')).toBe(false); });
  it('coordinates incl. Arabic digits and comma decimal', () => {
    expect(parseCoordinate('30.0444', -90, 90)).toBeCloseTo(30.0444);
    expect(parseCoordinate('٣١٫٢٣٥٧', -180, 180)).toBeCloseTo(31.2357);
    expect(parseCoordinate('31,2357', -180, 180)).toBeCloseTo(31.2357);
    expect(parseCoordinate('-12.5', -90, 90)).toBe(-12.5);
    expect(parseCoordinate('91', -90, 90)).toBeNull(); expect(parseCoordinate('abc', -90, 90)).toBeNull(); expect(parseCoordinate('', -90, 90)).toBeNull();
  });
  it('radius is an integer between 20 and 2000', () => { expect(parseRadius('100')).toBe(100); expect(parseRadius('19')).toBeNull(); expect(parseRadius('2001')).toBeNull(); expect(parseRadius('50.5')).toBeNull(); });
});

import { bytesToBase64 } from '../src/utils/base64';
import { isOvernight, parseIntInRange, parseTime } from '../src/utils/validation';
describe('shift settings helpers', () => {
  it('parseTime', () => { expect(parseTime('8:00')).toBe('08:00'); expect(parseTime('08:30')).toBe('08:30'); expect(parseTime('٠٨:٣٠')).toBe('08:30'); expect(parseTime('24:00')).toBeNull(); expect(parseTime('8')).toBeNull(); expect(parseTime('08:60')).toBeNull(); });
  it('parseIntInRange', () => { expect(parseIntInRange('15', 0, 240)).toBe(15); expect(parseIntInRange('241', 0, 240)).toBeNull(); expect(parseIntInRange('1.5', 0, 9)).toBeNull(); expect(parseIntInRange('', 0, 9)).toBeNull(); expect(parseIntInRange('١٥', 0, 240)).toBe(15); });
  it('overnight detection', () => { expect(isOvernight('22:00', '06:00')).toBe(true); expect(isOvernight('08:00', '16:00')).toBe(false); expect(isOvernight('', '16:00')).toBe(false); });
  it('base64 matches the standard encoding', () => { expect(bytesToBase64(new Uint8Array([]))).toBe(''); expect(bytesToBase64(new Uint8Array([77]))).toBe('TQ=='); expect(bytesToBase64(new Uint8Array([77, 97]))).toBe('TWE='); expect(bytesToBase64(new Uint8Array([77, 97, 110]))).toBe('TWFu'); });
});

import { isValidOptionalEmail } from '../src/utils/validation';
import { matchesBranch } from '../src/utils/branchSearch';
describe('optional email / branch search', () => {
  it('optional email', () => { expect(isValidOptionalEmail('')).toBe(true); expect(isValidOptionalEmail('a@b.co')).toBe(true); expect(isValidOptionalEmail('a@b')).toBe(false); });
  it('branch search by name or Store ID', () => {
    const s = { store_code: 'ST-001', name: 'Maadi Branch', name_ar: 'فرع المعادي' };
    expect(matchesBranch(s, '')).toBe(true); expect(matchesBranch(s, 'st-001')).toBe(true); expect(matchesBranch(s, 'maadi')).toBe(true); expect(matchesBranch(s, 'المعادي')).toBe(true); expect(matchesBranch(s, 'nasr')).toBe(false);
  });
});
