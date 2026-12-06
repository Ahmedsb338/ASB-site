import { ar } from '../src/localization/ar';
import { en } from '../src/localization/en';
import {
  authRevocationProblemKey,
  canDeactivate,
  deactivationFailureKey,
  deactivationOutcome,
  deactivationPayload,
  deactivationSuccessKey,
  statusTextKey,
  storeName,
  type DeactivateResult,
  type DirectoryRow,
} from '../src/utils/userAdmin';

declare const require: (id: string) => unknown;
const fs = require('fs') as { readFileSync: (path: string, encoding: 'utf8') => string };
const path = require('path') as { join: (...parts: string[]) => string };
const proc = require('process') as { cwd: () => string };

const row = (patch: Partial<DirectoryRow> = {}): DirectoryRow => ({
  profile_id: 'p1',
  employee_id: 'e1',
  full_name: 'Employee One',
  staff_id: 'S-001',
  store_id: 's1',
  store_code: 'ST-001',
  store_name: 'Store One',
  store_name_ar: 'متجر واحد',
  profile_status: 'active',
  employee_status: 'active',
  can_deactivate: true,
  ...patch,
});

const result = (patch: Partial<DeactivateResult['auth_revocation']> = {}, already = false): DeactivateResult => ({
  ok: true,
  deactivation: { committed: true, profile_id: 'p1', already },
  auth_revocation: {
    status: 'completed',
    verified: true,
    task_id: 'task-1',
    attempts: 1,
    next_attempt_at: null,
    completed_at: '2026-01-01T00:00:00.000Z',
    error: null,
    ...patch,
  },
});

describe('user directory presentation', () => {
  it('maps profile and employee statuses to localized keys', () => {
    expect(statusTextKey('invited')).toBe('stInvited');
    expect(statusTextKey('active')).toBe('stActive');
    expect(statusTextKey('inactive')).toBe('stInactive');
    expect(statusTextKey('suspended')).toBe('stSuspended');
    expect(statusTextKey('deactivated')).toBe('stDeactivated');
    expect(statusTextKey(null)).toBeNull();
  });

  it('only enables deactivation for active, server-authorized rows', () => {
    expect(canDeactivate(row())).toBe(true);
    expect(canDeactivate(row({ can_deactivate: false }))).toBe(false);
    expect(canDeactivate(row({ profile_status: 'deactivated' }))).toBe(false);
    expect(canDeactivate(row({ profile_status: 'suspended' }))).toBe(false);
  });

  it('chooses the Arabic store name only for Arabic', () => {
    expect(storeName(row(), 'ar')).toBe('متجر واحد');
    expect(storeName(row({ store_name_ar: null }), 'ar')).toBe('Store One');
    expect(storeName(row(), 'en')).toBe('Store One');
  });
});

describe('deactivation payload and feedback', () => {
  it('trims an optional reason and omits it when blank', () => {
    expect(deactivationPayload('p1', '  duplicate account  ')).toEqual({
      action: 'deactivate',
      profile_id: 'p1',
      reason: 'duplicate account',
    });
    expect(deactivationPayload('p1', '   ')).toEqual({ action: 'deactivate', profile_id: 'p1' });
  });

  it('maps server failures to safe localized messages', () => {
    expect(deactivationFailureKey(403, 'forbidden')).toBe('errDeactivateForbidden');
    expect(deactivationFailureKey(0, 'network_error')).toBe('errNetwork');
    expect(deactivationFailureKey(502, 'auth_ban_failed')).toBe('errDeactivateAuthPending');
    expect(deactivationFailureKey(502, 'session_revoke_failed')).toBe('errDeactivateAuthPending');
    expect(deactivationFailureKey(502, 'server_error')).toBe('errGeneric');
    expect(deactivationFailureKey(503, 'server_error')).toBe('errGeneric');
    expect(deactivationFailureKey(500, 'server_error')).toBe('errGeneric');
    expect(deactivationFailureKey(409, 'auth_revocation_dead')).toBe('errDeactivateAuthDead');
  });

  it('never treats an arbitrary 502 as proof that deactivation committed', () => {
    expect(deactivationFailureKey(502, 'bad_gateway')).toBe('errGeneric');
    expect(deactivationFailureKey(502, '')).toBe('errGeneric');
  });

  it('reports pending, processing and dead Auth states without claiming success', () => {
    expect(authRevocationProblemKey('completed')).toBeNull();
    expect(authRevocationProblemKey('not_required')).toBeNull();
    expect(authRevocationProblemKey('pending')).toBe('errDeactivateAuthPending');
    expect(authRevocationProblemKey('processing')).toBe('errDeactivateAuthPending');
    expect(authRevocationProblemKey('not_started')).toBe('errDeactivateAuthPending');
    expect(authRevocationProblemKey(null)).toBe('errDeactivateAuthPending');
    expect(authRevocationProblemKey('dead')).toBe('errDeactivateAuthDead');
  });

  it('derives an outcome from the durable Auth status', () => {
    expect(deactivationOutcome(result())).toEqual({ key: 'deactivateDone', ok: true });
    expect(deactivationOutcome(result({ status: 'not_required', verified: true }, true))).toEqual({
      key: 'deactivateAlready',
      ok: true,
    });
    expect(deactivationOutcome(result({ status: 'pending', verified: false }))).toEqual({
      key: 'errDeactivateAuthPending',
      ok: false,
    });
    expect(deactivationOutcome(result({ status: 'dead', verified: false }))).toEqual({
      key: 'errDeactivateAuthDead',
      ok: false,
    });
  });

  it('distinguishes a completed deactivation from an idempotent retry', () => {
    expect(deactivationSuccessKey(false)).toBe('deactivateDone');
    expect(deactivationSuccessKey(true)).toBe('deactivateAlready');
  });

  it('has matching deactivation and paging labels in Arabic and English', () => {
    const keys = [
      'stActive', 'stInactive', 'stDeactivated',
      'deactivateUser', 'deactivateTitle', 'deactivateReason', 'deactivateConfirm',
      'deactivateDone', 'deactivateAlready',
      'errDeactivateForbidden', 'errDeactivateAuthPending', 'errDeactivateAuthDead',
      'empLoaded', 'empSearchAction', 'loadMore',
    ] as const;
    for (const key of keys) {
      expect(ar[key]).toBeTruthy();
      expect(en[key]).toBeTruthy();
    }
  });
});

describe('Employees screen and user-admin integration', () => {
  const src = path.join(proc.cwd(), 'src');
  const read = (file: string) => fs.readFileSync(path.join(src, file), 'utf8');
  const repo = path.join(proc.cwd(), '..');
  const readRepo = (file: string) => fs.readFileSync(path.join(repo, file), 'utf8');

  it('loads bounded, server-searched directory pages', () => {
    const source = read('app/main/employees.tsx');
    expect(source).toContain("supabase.rpc('rpc_employee_directory'");
    expect(source).toContain('p_limit');
    expect(source).toContain('p_offset');
    expect(source).toContain('p_search');
    expect(source).toContain('loadMore');
    expect(source).not.toContain(".from('employees')");
    expect(source).toContain("invokeFunction<DeactivateResult>('user-admin'");
    expect(source).toContain('deactivationOutcome');
    expect(source).toContain('canDeactivate(r)');
  });

  it('does not render removed role metadata or internal block codes', () => {
    const source = read('app/main/employees.tsx');
    expect(source).not.toContain('roleTextKey');
    expect(source).not.toContain('deactivation_block_code');
    expect(source).toContain('storeName(r, lang)');
  });

  it('keeps the shared Add User panel unchanged on the Employees screen', () => {
    const source = read('app/main/employees.tsx');
    expect(source).toContain("import { AddUserPanel } from '../../components/AddUserPanel';");
    expect(source.match(/<AddUserPanel\s*\/>/g) ?? []).toHaveLength(1);
  });

  it('uses caller identity from the verified JWT and verifies Auth revocation', () => {
    const index = readRepo('database/supabase/functions/user-admin/index.ts');
    const handler = readRepo('database/supabase/functions/user-admin/handler.ts');
    expect(index).toContain('auth.getUser()');
    expect(index).toContain('ban_duration: "876000h"');
    expect(index).toContain('getUserById');
    expect(index).toContain('svc_revoke_user_sessions_verified');
    expect(handler).toContain('p_caller_auth: userId');
    expect(handler).toContain('svc_deactivate_user');
    expect(handler).not.toContain('result(502');
    expect(handler).not.toContain('body?.caller');
  });
});
