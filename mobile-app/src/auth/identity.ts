import { pickRole, type Role } from '../utils/roles';

export type AuthStatus = 'initializing' | 'signed_out' | 'resolving' | 'ready' | 'no_profile' | 'inactive' | 'error';
export type Profile = { id: string; full_name: string; language: string };
type QErr = { status?: number; code?: string; message?: string } | null;
type Res<T> = { data: T | null; error: QErr };

export function isAuthFailure(e: QErr): boolean {
  if (!e) return false;
  return e.status === 401 || e.code === 'PGRST301' || /jwt (expired|invalid)/i.test(e.message ?? '');
}

export type Outcome =
  | { kind: 'expired' }                                              // session no longer valid: sign out locally
  | { kind: 'state'; status: AuthStatus; profile: Profile | null; role: Role | null };

/** Pure decision: maps the two identity queries to a distinct, explicit state. Never guesses on errors. */
export function classifyProfile(p: Res<Profile>): Outcome | { kind: 'continue'; profile: Profile } {
  if (p.error) return isAuthFailure(p.error) ? { kind: 'expired' } : { kind: 'state', status: 'error', profile: null, role: null };
  if (!p.data) return { kind: 'state', status: 'no_profile', profile: null, role: null };
  return { kind: 'continue', profile: p.data };
}

export function classifyRoles(profile: Profile, r: Res<{ role: string }[]>): Outcome {
  if (r.error) return isAuthFailure(r.error) ? { kind: 'expired' } : { kind: 'state', status: 'error', profile: null, role: null };
  const role = pickRole((r.data ?? []).map((x) => x.role));
  return role
    ? { kind: 'state', status: 'ready', profile, role }
    : { kind: 'state', status: 'inactive', profile, role: null };
}
