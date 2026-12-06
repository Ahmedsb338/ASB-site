export const EXCUSE_KINDS = ['absence', 'late_arrival', 'early_departure', 'missed_check_in', 'missed_check_out'] as const;
export type ExcuseKind = (typeof EXCUSE_KINDS)[number];
export type ExcuseStatus = 'pending' | 'approved' | 'rejected';
export type Excuse = {
  id: string; kind: ExcuseKind; status: ExcuseStatus; reason: string; escalated: boolean; created_at: string; work_date: string;
  staff_id: string; employee_name: string; store_code: string; is_mine: boolean; employee_is_manager: boolean;
  decided_at: string | null; decision_note: string | null; can_decide: boolean; can_escalate: boolean;
};
export const KIND_LABEL: Record<ExcuseKind, string> = { absence: 'excKindAbsence', late_arrival: 'excKindLate', early_departure: 'excKindEarly', missed_check_in: 'excKindMissedIn', missed_check_out: 'excKindMissedOut' };
export const STATUS_LABEL: Record<ExcuseStatus, string> = { pending: 'excPending', approved: 'excApproved', rejected: 'excRejected' };

const isIso = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** First-line client validation; the server (rpc_submit_excuse) re-validates everything, including the 30-day window in Cairo time. */
export function validateExcuse(x: { kind: string; date: string; reason: string }): 'excErrDate' | 'excErrReason' | 'errGeneric' | null {
  if (!(EXCUSE_KINDS as readonly string[]).includes(x.kind)) return 'errGeneric';
  if (!isIso(x.date.trim())) return 'excErrDate';
  const n = x.reason.trim().length;
  return n < 3 || n > 1000 ? 'excErrReason' : null;
}
/** Maps a database error code from the excuse RPCs to a localization key. */
export function excuseErrorKey(code: string | undefined, message?: string): string {
  if (code === '42501') return 'errForbidden';
  if (code === '23505') return 'excErrDuplicate';
  if (code === '22023') return /date/i.test(message ?? '') ? 'excErrServerDate' : /reason/i.test(message ?? '') ? 'excErrReason' : 'errGeneric';
  return 'errGeneric';
}
