import type { Session } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { callFunction } from '../lib/api';
import { getPasskeyAssertion } from '../lib/passkeys';
import { unregisterStoredDeviceToken } from '../lib/deviceToken';
import { supabase } from '../lib/supabase';
import type { Role } from '../utils/roles';
import { classifyProfile, classifyRoles, type AuthStatus, type Profile } from './identity';

export type { AuthStatus, Profile } from './identity';

export type SignInError = 'invalid' | 'too_many' | 'network' | 'generic';
export type PasskeySignInResult = SignInError | 'cancelled' | null;

/**
 * Authentication state machine.
 *  initializing : reading the persisted session; nothing is known yet.
 *  signed_out   : no session.
 *  resolving    : a session exists, profile/role are being resolved (protected content must NOT render).
 *  ready        : session + profile + active role resolved.
 *  no_profile   : session exists but no profile row is visible for this auth user.
 *  inactive     : profile exists but has no active role assignment.
 *  error        : identity could not be resolved (network/server); retry is offered, nothing is assumed.
 */
type Ctx = {
  status: AuthStatus;
  /** True while the app cannot yet decide what to show (initializing or resolving). */
  loading: boolean;
  session: Session | null; profile: Profile | null; role: Role | null;
  /** True for the two "signed in but not usable" states; kept for existing consumers. */
  inactive: boolean;
  retryIdentity: () => void;
  signInWithId: (loginId: string, password: string) => Promise<SignInError | null>;
  signInWithEmail: (email: string, password: string) => Promise<SignInError | null>;
  /** Optional passkey sign-in: the server verifies the passkey and returns a session; null = signed in, 'cancelled' = the user dismissed the system prompt. */
  signInWithPasskey: () => Promise<PasskeySignInResult>;
  signOut: () => Promise<void>;
};
const AuthCtx = createContext<Ctx | null>(null);

type Identity = { status: AuthStatus; profile: Profile | null; role: Role | null };
const SIGNED_OUT: Identity = { status: 'signed_out', profile: null, role: null };

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [identity, setIdentity] = useState<Identity>({ status: 'initializing', profile: null, role: null });
  const seq = useRef(0);                       // identifies the latest resolution; stale results are discarded
  const resolvedUser = useRef<string | null>(null); // auth user id whose identity is currently resolved

  const resolveIdentity = useCallback(async (s: Session) => {
    const mine = ++seq.current;
    setIdentity((cur) => (cur.status === 'ready' && resolvedUser.current === s.user.id ? cur : { status: 'resolving', profile: null, role: null }));
    // RLS lets a user read their own profile and role rows; filters keep Master (who can read all) scoped to self.
    const apply = async (o: ReturnType<typeof classifyRoles>) => {
      if (o.kind === 'expired') { await supabase.auth.signOut({ scope: 'local' }); return; } // -> onAuthStateChange(SIGNED_OUT)
      resolvedUser.current = o.status === 'ready' ? s.user.id : null;
      setIdentity({ status: o.status, profile: o.profile, role: o.role });
    };
    const p = await supabase.from('profiles').select('id, full_name, language').eq('auth_user_id', s.user.id).maybeSingle();
    if (mine !== seq.current) return;
    const c1 = classifyProfile(p as never);
    if (c1.kind !== 'continue') { await apply(c1); return; }
    const rr = await supabase.from('role_assignments').select('role').eq('profile_id', c1.profile.id).is('revoked_at', null);
    if (mine !== seq.current) return;
    await apply(classifyRoles(c1.profile, rr as never));
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      if (data.session) void resolveIdentity(data.session);
      else { seq.current++; resolvedUser.current = null; setIdentity(SIGNED_OUT); }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((evt, s) => {
      setSession(s);
      if (!s) { seq.current++; resolvedUser.current = null; setIdentity(SIGNED_OUT); return; }
      // Token refreshes / profile metadata updates for an already-resolved user must not re-enter "resolving".
      if ((evt === 'TOKEN_REFRESHED' || evt === 'USER_UPDATED') && resolvedUser.current === s.user.id) return;
      // Mark "resolving" synchronously so protected UI never renders with a session but no identity.
      setIdentity((cur) => (cur.status === 'ready' && resolvedUser.current === s.user.id ? cur : { status: 'resolving', profile: null, role: null }));
      // Supabase calls must not run inside the auth callback (deadlock risk); defer to the next tick.
      setTimeout(() => { void resolveIdentity(s); }, 0);
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [resolveIdentity]);

  const retryIdentity = useCallback(() => { if (session) void resolveIdentity(session); }, [session, resolveIdentity]);

  const signInWithId = useCallback(async (loginId: string, password: string): Promise<SignInError | null> => {
    const r = await callFunction<{ access_token: string; refresh_token: string }>('auth-login', { login_id: loginId.trim(), password });
    if (!r.ok) return r.status === 401 ? 'invalid' : r.status === 429 ? 'too_many' : r.error === 'network_error' ? 'network' : 'generic';
    const { error } = await supabase.auth.setSession({ access_token: r.data.access_token, refresh_token: r.data.refresh_token });
    return error ? 'generic' : null;
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<SignInError | null> => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (!error) return null;
    return error.status === 429 ? 'too_many' : error.status === 400 ? 'invalid' : error.message?.toLowerCase().includes('fetch') ? 'network' : 'generic';
  }, []);

  const signInWithPasskey = useCallback(async (): Promise<PasskeySignInResult> => {
    const fail = (r: { status: number; error: string }): SignInError => (r.status === 401 ? 'invalid' : r.status === 429 ? 'too_many' : r.error === 'network_error' ? 'network' : 'generic');
    const o = await callFunction<{ challenge_id: string; options: Record<string, unknown> }>('passkey-login', { action: 'options' });
    if (!o.ok) return fail(o);
    let assertion: Record<string, unknown>;
    try { assertion = await getPasskeyAssertion(o.data.options); } catch { return 'cancelled'; }
    const v = await callFunction<{ access_token: string; refresh_token: string }>('passkey-login', { action: 'verify', challenge_id: o.data.challenge_id, assertion });
    if (!v.ok) return fail(v);
    const { error } = await supabase.auth.setSession({ access_token: v.data.access_token, refresh_token: v.data.refresh_token });
    return error ? 'generic' : null;
  }, []);

  const signOut = useCallback(async () => { await unregisterStoredDeviceToken(); await supabase.auth.signOut(); }, []); // the token is unbound from this user while the session still exists

  const value = useMemo<Ctx>(() => ({
    status: identity.status,
    loading: identity.status === 'initializing' || identity.status === 'resolving',
    session, profile: identity.profile, role: identity.role,
    inactive: identity.status === 'inactive' || identity.status === 'no_profile',
    retryIdentity, signInWithId, signInWithEmail, signInWithPasskey, signOut,
  }), [identity, session, retryIdentity, signInWithId, signInWithEmail, signInWithPasskey, signOut]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth(): Ctx {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}
