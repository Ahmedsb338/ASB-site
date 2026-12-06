// Pure helpers for passkey-login (unit-tested with plain Node).
/** First client IP from X-Forwarded-For, restricted to a safe character set and length (used only as a rate-limit key). */
export function ipKey(forwardedFor: string | null): string {
  const first = (forwardedFor ?? '').split(',')[0].trim();
  return /^[0-9a-fA-F:.]{3,45}$/.test(first) ? first : 'unknown';
}
const b64urlToBytes = (s: string): Uint8Array | null => {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  const b = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  try { return Uint8Array.from(atob(b), (c) => c.charCodeAt(0)); } catch { return null; }
};
/** The credential's user handle was set to the profile id at registration; when the authenticator returns one it MUST match the credential's owner. */
export function userHandleMatches(handle: unknown, profileId: string): boolean {
  if (handle === undefined || handle === null || handle === '') return true; // not returned by every authenticator; the stored credential still decides identity
  if (typeof handle !== 'string') return false;
  const bytes = b64urlToBytes(handle); if (!bytes) return false;
  return new TextDecoder().decode(bytes) === profileId;
}
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
