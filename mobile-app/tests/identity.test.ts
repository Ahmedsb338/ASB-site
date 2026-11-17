import { classifyProfile, classifyRoles, isAuthFailure } from '../src/auth/identity';

const prof = { id: 'p1', full_name: 'A', language: 'ar' };

describe('identity resolution state machine', () => {
  it('missing profile is "no_profile", not a generic inactive state', () => {
    expect(classifyProfile({ data: null, error: null })).toEqual({ kind: 'state', status: 'no_profile', profile: null, role: null });
  });
  it('a network/server error never degrades into "inactive"', () => {
    expect(classifyProfile({ data: null, error: { message: 'fetch failed' } })).toEqual({ kind: 'state', status: 'error', profile: null, role: null });
    expect(classifyRoles(prof, { data: null, error: { status: 500 } })).toEqual({ kind: 'state', status: 'error', profile: null, role: null });
  });
  it('an expired/invalid JWT is reported as expired (forces local sign-out)', () => {
    expect(classifyProfile({ data: null, error: { status: 401 } })).toEqual({ kind: 'expired' });
    expect(classifyRoles(prof, { data: null, error: { message: 'JWT expired' } })).toEqual({ kind: 'expired' });
    expect(isAuthFailure({ code: 'PGRST301' })).toBe(true);
    expect(isAuthFailure(null)).toBe(false);
  });
  it('profile without an active role is "inactive"', () => {
    expect(classifyRoles(prof, { data: [], error: null })).toEqual({ kind: 'state', status: 'inactive', profile: prof, role: null });
    expect(classifyRoles(prof, { data: [{ role: 'hacker' }], error: null })).toEqual({ kind: 'state', status: 'inactive', profile: prof, role: null });
  });
  it('resolves each of the four database roles to ready, using highest privilege', () => {
    for (const r of ['master', 'area_manager', 'store_manager', 'employee']) {
      expect(classifyRoles(prof, { data: [{ role: r }], error: null })).toEqual({ kind: 'state', status: 'ready', profile: prof, role: r });
    }
    expect(classifyRoles(prof, { data: [{ role: 'employee' }, { role: 'store_manager' }], error: null })).toEqual({ kind: 'state', status: 'ready', profile: prof, role: 'store_manager' });
  });
  it('continues to the role query when the profile exists', () => {
    expect(classifyProfile({ data: prof, error: null })).toEqual({ kind: 'continue', profile: prof });
  });
});
