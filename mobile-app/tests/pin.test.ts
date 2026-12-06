import { isPinShape, isStrongPin, pinErrorKey } from '../src/utils/pin';
import { DEFAULT_PREFS, parsePrefs, remindersAllowed } from '../src/utils/notificationPrefs';

describe('PIN client validation', () => {
  it('accepts strong 6-digit PINs only', () => {
    for (const ok of ['135790', '480261', '908172']) expect(isStrongPin(ok)).toBe(true);
    for (const bad of ['111111', '123456', '654321', '012345', '567890', '12345', '1234567', 'abcdef', '12 456', '']) expect(isStrongPin(bad)).toBe(false);
    expect(isPinShape('123456')).toBe(true); expect(isPinShape('12345a')).toBe(false);
  });
  it('maps server error codes to localization keys without leaking details', () => {
    expect(pinErrorKey('pin_invalid', 401)).toBe('errPinInvalid'); expect(pinErrorKey('pin_locked', 423)).toBe('errPinLocked');
    expect(pinErrorKey('invalid_credentials', 401)).toBe('errReauth'); expect(pinErrorKey('too_many_attempts', 429)).toBe('errTooMany');
    expect(pinErrorKey('whatever', 429)).toBe('errTooMany'); expect(pinErrorKey('whatever', 500)).toBe('errGeneric'); expect(pinErrorKey('network_error', 0)).toBe('errNetwork');
  });
});
describe('notification preferences', () => {
  it('missing or malformed data falls back to safe defaults', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS); expect(parsePrefs({})).toEqual(DEFAULT_PREFS); expect(parsePrefs({ optional: { attendance_reminders: 'no' } }).attendanceReminders).toBe(true);
  });
  it('reads the saved optional preference and always keeps the mandatory categories', () => {
    const p = parsePrefs({ optional: { attendance_reminders: false }, mandatory: ['security_alerts', 'account_notices'] });
    expect(p.attendanceReminders).toBe(false); expect(remindersAllowed(p)).toBe(false); expect(p.mandatory).toEqual(['security_alerts', 'account_notices']);
    expect(parsePrefs({ optional: { attendance_reminders: false }, mandatory: 5 }).mandatory).toEqual(['security_alerts', 'account_notices']);
  });
});
