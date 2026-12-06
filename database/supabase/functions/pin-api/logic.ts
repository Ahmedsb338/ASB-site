// Pure helpers for pin-api (unit-tested with plain Node). The database re-validates everything (app_private.pin_format_ok); these checks only fail fast.
/** Exactly 6 digits, not all the same digit, not a straight ascending or descending run (mirror of app_private.pin_format_ok). */
export function isStrongPin(p: unknown): p is string {
  if (typeof p !== 'string' || !/^[0-9]{6}$/.test(p)) return false;
  if (/^(.)\1{5}$/.test(p)) return false;
  let asc = true, desc = true;
  for (let i = 1; i < 6; i++) {
    const d = Number(p[i]), prev = Number(p[i - 1]);
    if (d !== (prev + 1) % 10) asc = false;
    if (d !== (prev + 9) % 10) desc = false;
  }
  return !(asc || desc);
}
/** Basic shape check used for a PIN that is only being VERIFIED (current PIN): 6 digits, nothing else (strength is not re-checked). */
export const isPinShape = (p: unknown): p is string => typeof p === 'string' && /^[0-9]{6}$/.test(p);
export const isPassword = (p: unknown): p is string => typeof p === 'string' && p.length >= 1 && p.length <= 256;

export type DbResult = { ok: boolean; code?: string | null; locked_until?: string | null };
/** Maps a database result to the HTTP response. Failure bodies are deliberately generic (code only); lock-out reports its end time so the user knows when to retry. */
export function toHttp(r: DbResult): { status: number; body: Record<string, unknown> } {
  if (r.ok) return { status: 200, body: { ok: true } };
  switch (r.code) {
    case 'INVALID': return { status: 401, body: { error: 'pin_invalid' } };
    case 'LOCKED': return { status: 423, body: { error: 'pin_locked', locked_until: r.locked_until ?? null } };
    case 'NO_PIN': return { status: 409, body: { error: 'pin_not_set' } };
    case 'PIN_WEAK': return { status: 400, body: { error: 'pin_weak' } };
    case 'PIN_SAME': return { status: 400, body: { error: 'pin_same' } };
    case 'PIN_EXISTS': return { status: 409, body: { error: 'pin_exists' } };
    default: return { status: 403, body: { error: 'forbidden' } };
  }
}
