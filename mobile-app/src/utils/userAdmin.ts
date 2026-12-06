import type { Dict } from '../localization/ar';

export type DirectoryRow = {
  profile_id: string;
  employee_id: string | null;
  full_name: string;
  staff_id: string | null;
  store_id: string | null;
  store_code: string | null;
  store_name: string | null;
  store_name_ar: string | null;
  profile_status: string;
  employee_status: string | null;
  can_deactivate: boolean;
};

export type DeactivatePayload = {
  action: 'deactivate';
  profile_id: string;
  reason?: string;
};

export type AuthRevocationStatus =
  | 'not_required'
  | 'not_started'
  | 'pending'
  | 'processing'
  | 'completed'
  | 'dead';

export type AuthRevocation = {
  status: AuthRevocationStatus;
  verified: boolean;
  task_id: string | null;
  attempts: number;
  next_attempt_at: string | null;
  completed_at: string | null;
  error: string | null;
};

export type DeactivateResult = {
  ok: true;
  deactivation: {
    committed: true;
    profile_id: string;
    already: boolean;
  };
  auth_revocation: AuthRevocation;
};

export type DeactivateFailureKey =
  | 'errDeactivateForbidden'
  | 'errDeactivateAuthPending'
  | 'errDeactivateAuthDead'
  | 'errNetwork'
  | 'errGeneric';
export type DeactivateSuccessKey = 'deactivateDone' | 'deactivateAlready';

const STATUS_KEYS: Record<string, keyof Dict> = {
  invited: 'stInvited',
  active: 'stActive',
  inactive: 'stInactive',
  suspended: 'stSuspended',
  deactivated: 'stDeactivated',
};

export function statusTextKey(status: string | null): keyof Dict | null {
  return status ? STATUS_KEYS[status] ?? null : null;
}

export function canDeactivate(row: DirectoryRow): boolean {
  return row.can_deactivate === true && row.profile_status === 'active';
}

export function storeName(row: DirectoryRow, lang: 'ar' | 'en'): string | null {
  return lang === 'ar' && row.store_name_ar ? row.store_name_ar : row.store_name;
}

export function deactivationPayload(profileId: string, reason: string): DeactivatePayload {
  const trimmed = reason.trim();
  return trimmed
    ? { action: 'deactivate', profile_id: profileId, reason: trimmed }
    : { action: 'deactivate', profile_id: profileId };
}

export function authRevocationProblemKey(status: string | null | undefined): DeactivateFailureKey | null {
  if (status === 'dead') return 'errDeactivateAuthDead';
  if (!status || status === 'not_started' || status === 'pending' || status === 'processing') {
    return 'errDeactivateAuthPending';
  }
  if (status !== 'completed' && status !== 'not_required') return 'errDeactivateAuthPending';
  return null;
}

export function deactivationFailureKey(status: number, error: string): DeactivateFailureKey {
  if (status === 403) return 'errDeactivateForbidden';
  if (status === 0 || error === 'network_error') return 'errNetwork';
  if (error === 'auth_revocation_dead') return 'errDeactivateAuthDead';
  if (
    error === 'auth_ban_failed'
    || error === 'auth_ban_unverified'
    || error === 'session_revoke_failed'
    || error === 'session_revoke_unverified'
    || error === 'auth_revocation_task_missing'
    || error === 'auth_revocation_pending'
    || error === 'claim_failed'
    || error === 'complete_pending'
  ) return 'errDeactivateAuthPending';
  return 'errGeneric';
}

export function deactivationSuccessKey(already: boolean): DeactivateSuccessKey {
  return already ? 'deactivateAlready' : 'deactivateDone';
}

export type DeactivateOutcome = {
  key: DeactivateSuccessKey | DeactivateFailureKey;
  ok: boolean;
};

/** A committed deactivation is not reported as fully successful until Auth is verified. */
export function deactivationOutcome(data: DeactivateResult): DeactivateOutcome {
  const problem = authRevocationProblemKey(data.auth_revocation?.status);
  return problem
    ? { key: problem, ok: false }
    : { key: deactivationSuccessKey(data.deactivation.already), ok: true };
}
