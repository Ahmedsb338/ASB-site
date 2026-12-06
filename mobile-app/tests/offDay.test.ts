import { ar } from '../src/localization/ar';
import { en } from '../src/localization/en';
import { attendanceMessage } from '../src/utils/attendanceCodes';
import { checkScheduleCode, displayScheduleCode, LEAVE_CODES, normalizeScheduleCode, OFF_CODE } from '../src/utils/scheduleCodes';

describe('explicit OFF day', () => {
  it('is a canonical non-working code, not leave', () => {
    expect(OFF_CODE).toBe('OFF');
    expect(LEAVE_CODES).not.toContain(OFF_CODE);
    expect(checkScheduleCode('off', [])).toEqual({ ok: true, code: OFF_CODE });
    expect(displayScheduleCode(OFF_CODE)).toBe('OFF');
  });

  it('does not silently turn a blank or a translated label into OFF', () => {
    expect(normalizeScheduleCode('')).toBe('');
    expect(checkScheduleCode('', [])).toEqual({ ok: false, reason: 'unknown', code: '' });
    expect(checkScheduleCode('Day off', [])).toEqual({ ok: false, reason: 'unknown', code: 'DAY_OFF' });
    expect(checkScheduleCode('يوم راحة', [])).toEqual({ ok: false, reason: 'unknown', code: 'يوم_راحة' });
  });

  it('maps the attendance rejection to localized messages', () => {
    expect(attendanceMessage(en, 'OFF_DAY')).toBe(en.att_OFF_DAY);
    expect(attendanceMessage(ar, 'OFF_DAY')).toBe(ar.att_OFF_DAY);
    expect(attendanceMessage(en, 'OFF_DAY')).not.toBe(en.errGeneric);
    expect(attendanceMessage(ar, 'OFF_DAY')).not.toBe(ar.errGeneric);
  });

  it('provides English and Arabic labels for OFF in schedules and the dashboard', () => {
    for (const key of ['offDay', 'dashOff', 'att_OFF_DAY'] as const) {
      expect(typeof (en as Record<string, string>)[key]).toBe('string');
      expect(typeof (ar as Record<string, string>)[key]).toBe('string');
      expect((en as Record<string, string>)[key]).not.toBe((ar as Record<string, string>)[key]);
    }
  });
});
