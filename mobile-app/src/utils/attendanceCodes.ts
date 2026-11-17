import type { Dict } from '../localization/ar';

/** Maps a server rejection code to a localized message; unknown codes fall back to the generic error. */
export function attendanceMessage(t: Dict, code: string | null | undefined): string {
  if (!code) return t.errGeneric;
  const v = (t as unknown as Record<string, string>)[`att_${code}`];
  return v ?? t.errGeneric;
}
