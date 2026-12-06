/** Client-side PIN input checks. They only give fast feedback: the server (pin-api + app_private.pin_format_ok) validates and hashes; nothing here is a credential. */
export const isPinShape = (p: string): boolean => /^[0-9]{6}$/.test(p);
/** Exactly 6 digits, not all the same digit, not a straight ascending or descending run (mirror of the server rule). */
export function isStrongPin(p: string): boolean {
  if (!isPinShape(p) || /^(.)\1{5}$/.test(p)) return false;
  let asc = true, desc = true;
  for (let i = 1; i < 6; i++) { const d = Number(p[i]), prev = Number(p[i - 1]); if (d !== (prev + 1) % 10) asc = false; if (d !== (prev + 9) % 10) desc = false; }
  return !(asc || desc);
}
export type PinErrorKey = 'errPinInvalid' | 'errPinLocked' | 'errPinFormat' | 'errPinSame' | 'errPinExists' | 'errPinNotSet' | 'errReauth' | 'errTooMany' | 'errNetwork' | 'errForbidden' | 'errGeneric';
/** Maps a pin-api error code (and HTTP status) to a localization key. Unknown codes fall back to a generic message. */
export function pinErrorKey(error: string, status: number): PinErrorKey {
  switch (error) {
    case 'pin_invalid': return 'errPinInvalid';
    case 'pin_locked': return 'errPinLocked';
    case 'pin_weak': return 'errPinFormat';
    case 'pin_same': return 'errPinSame';
    case 'pin_exists': return 'errPinExists';
    case 'pin_not_set': return 'errPinNotSet';
    case 'invalid_credentials': return 'errReauth';
    case 'too_many_attempts': return 'errTooMany';
    case 'network_error': return 'errNetwork';
    case 'forbidden': case 'unauthorized': return 'errForbidden';
    default: return status === 429 ? 'errTooMany' : 'errGeneric';
  }
}
