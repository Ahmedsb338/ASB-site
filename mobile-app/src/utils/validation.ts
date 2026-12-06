export const MIN_PASSWORD_LENGTH = 12;
const LOGIN_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const TOKEN_RE = /^[0-9a-f]{64}$/;

export const isValidLoginId = (v: string) => LOGIN_ID_RE.test(v.trim());
export const isValidEmail = (v: string) => EMAIL_RE.test(v.trim());
export const isValidInviteToken = (v: string) => TOKEN_RE.test(v.trim());
export const isStrongEnoughPassword = (v: string) => v.length >= MIN_PASSWORD_LENGTH && v.length <= 128;
export const isValidPhone = (v: string) => v.trim() === '' || /^\+?[0-9]{7,15}$/.test(v.trim());
export const isValidStaffId = isValidLoginId;
export const isValidFullName = (v: string) => v.trim().length >= 2 && v.trim().length <= 200;

export const isValidAreaCode = (v: string) => /^[A-Za-z0-9_-]{2,32}$/.test(v.trim());
/** Optional email: empty is valid. */
export const isValidOptionalEmail = (v: string) => v.trim() === '' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim());
export const isValidStoreCode = (v: string) => /^[A-Za-z0-9_-]{3,32}$/.test(v.trim());
/** Parses a decimal coordinate typed by a person (accepts Arabic-Indic digits and a comma decimal mark). Returns null when invalid or out of range. */
export function parseCoordinate(v: string, min: number, max: number): number | null {
  const norm = v.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace('٫', '.').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(norm)) return null;
  const n = Number(norm);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}
export const parseRadius = (v: string): number | null => {
  const n = parseCoordinate(v, 20, 2000);
  return n !== null && Number.isInteger(n) ? n : null;
};

const asciiDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
/** "8:00", "08:00", "٠٨:٠٠" -> "08:00"; anything else -> null. */
export function parseTime(v: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(asciiDigits(v.trim()));
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h > 23 || mi > 59 ? null : `${String(h).padStart(2, '0')}:${m[2]}`;
}
export function parseIntInRange(v: string, min: number, max: number): number | null {
  const s = asciiDigits(v.trim());
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
}
/** End time at or before start time means the shift ends the next day. */
export const isOvernight = (start: string, end: string) => start !== '' && end !== '' && end <= start;
export const MAX_SCHEDULE_FILE_BYTES = 1_048_576;
