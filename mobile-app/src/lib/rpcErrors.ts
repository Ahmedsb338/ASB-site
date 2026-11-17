import type { Dict } from '../localization/ar';

/** Maps a PostgREST / Postgres error from an RPC call to a localized message. */
export function rpcErrorMessage(t: Dict, err: { code?: string; message?: string } | null | undefined): string {
  const code = err?.code;
  if (code === '23505') return t.errDuplicate;
  if (code === '42501') return t.errForbidden;
  if (code === '22023' || code === '23514' || code === '22P02' || code === '23503') return t.errInvalidRequest;
  if (err?.message?.toLowerCase().includes('fetch')) return t.errNetwork;
  return t.errGeneric;
}
