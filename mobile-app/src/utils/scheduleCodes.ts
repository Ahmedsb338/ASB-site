/**
 * Schedule codes are FIXED IDENTIFIERS, never translated. The same canonical code is typed, stored, sent to the server and
 * displayed in Arabic and English UI modes. Matching is case-insensitive; input is normalized to the canonical uppercase code
 * BEFORE validation. This mirrors database/supabase/functions/schedule-import/grid.ts (normCode) and the SQL function
 * app_private.normalize_schedule_code, so the client, the Edge Function and the database agree.
 */
/** Non-working entries (no shift): approved leave and OFF (monthly day off, separate from both leave types). */
export const LEAVE_CODES = ['ANNUAL_LEAVE', 'SICK_LEAVE', 'OFF'] as const;
/** Codes that may exist as shift definitions (database CHECK constraint). Whether each is configured/active is decided by the server. */
export const SHIFT_CODES = ['AM', 'PM', 'BETWEEN', 'SUPPORT_AM', 'SUPPORT_PM', 'SUPPORT_BETWEEN', 'FULL'] as const;

/** "am" / "Pm" / "support am" / "Support-PM" / " annual leave " -> AM / PM / SUPPORT_AM / SUPPORT_PM / ANNUAL_LEAVE. */
export function normalizeScheduleCode(input: string | null | undefined): string {
  return String(input ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '');
}

export type CodeCheck = { ok: true; code: string } | { ok: false; reason: 'unknown' | 'inactive'; code: string };

/** Client-side pre-check against the shift list the server returned (rpc_schedule_month). The server re-validates every write. */
export function checkScheduleCode(input: string, shifts: { code: string; active: boolean }[]): CodeCheck {
  const code = normalizeScheduleCode(input);
  if ((LEAVE_CODES as readonly string[]).includes(code)) return { ok: true, code };
  const s = shifts.find((x) => x.code === code);
  if (!s) return { ok: false, reason: 'unknown', code };
  return s.active ? { ok: true, code } : { ok: false, reason: 'inactive', code };
}

/** What a schedule cell shows. Deliberately takes NO language argument: the displayed value never depends on the UI language. */
export function displayScheduleCode(code: string | null | undefined): string {
  return code ?? '';
}
