import {
  handleUserAdmin,
  type UserAdminDeps,
} from '../../database/supabase/functions/user-admin/handler';

type RpcMap = Record<string, (args: Record<string, unknown>) => { data: unknown; error: unknown }>;

const deact = (patch: Record<string, unknown> = {}) => ({
  ok: true,
  profile_id: 'profile-1',
  auth_user_id: 'auth-1',
  already: false,
  auth_revocation_id: 'task-1',
  auth_revocation_status: 'pending',
  auth_revocation_attempts: 0,
  ...patch,
});

const claim = (patch: Record<string, unknown> = {}) => ({
  claimed: true,
  task_id: 'task-1',
  profile_id: 'profile-1',
  auth_user_id: 'auth-1',
  status: 'processing',
  attempts: 1,
  next_attempt_at: null,
  completed_at: null,
  lease_expires_at: '2026-01-01T00:02:00.000Z',
  last_error_code: null,
  ...patch,
});

const complete = (patch: Record<string, unknown> = {}) => ({
  ok: true,
  already: false,
  task_id: 'task-1',
  status: 'completed',
  attempts: 1,
  completed_at: '2026-01-01T00:00:01.000Z',
  ...patch,
});

function request(body: unknown, headers: Record<string, string> = { Authorization: 'Bearer token' }) {
  return {
    method: 'POST',
    headers: { get: (name: string) => headers[name] ?? headers[name.toLowerCase()] ?? null },
    json: async () => body,
  };
}

function deps(responses: RpcMap, patch: Partial<UserAdminDeps> = {}): UserAdminDeps {
  const rpc = jest.fn(async (name: string, args: Record<string, unknown>) => {
    const response = responses[name];
    if (!response) throw new Error(`unexpected rpc ${name}`);
    return response(args);
  });
  return {
    workerId: 'worker-test',
    verifyUser: async () => ({ id: 'caller-auth' }),
    rpc: rpc as unknown as UserAdminDeps['rpc'],
    banAndVerify: jest.fn(async () => ({ ok: true as const })),
    revokeSessionsAndVerify: jest.fn(async () => ({ ok: true as const, remaining: 0 as const })),
    ...patch,
  };
}

describe('user-admin Edge handler', () => {
  it('handles CORS preflight and method guards', async () => {
    const d = deps({});
    const options = await handleUserAdmin({
      method: 'OPTIONS',
      headers: { get: () => null },
      json: async () => ({}),
    }, d);
    expect(options.status).toBe(204);
    const get = await handleUserAdmin({
      method: 'GET',
      headers: { get: () => null },
      json: async () => ({}),
    }, d);
    expect(get.status).toBe(405);
  });

  it('rejects missing or invalid caller tokens', async () => {
    const d = deps({}, { verifyUser: async () => null });
    const missing = await handleUserAdmin({
      method: 'POST',
      headers: { get: () => null },
      json: async () => ({ action: 'deactivate', profile_id: 'profile-1' }),
    }, d);
    expect(missing.status).toBe(401);
    const invalid = await handleUserAdmin(request({ action: 'deactivate', profile_id: 'profile-1' }), d);
    expect(invalid.status).toBe(401);
  });

  it('returns a structured 400 for malformed bodies', async () => {
    const res = await handleUserAdmin(request({ action: 'deactivate' }), deps({}));
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      ok: false,
      error: 'invalid_request',
      deactivation: { committed: false },
    });
  });

  it('commits deactivation and verifies Auth before reporting success', async () => {
    const calls: string[] = [];
    const d = deps({
      svc_deactivate_user: () => { calls.push('deactivate'); return { data: deact(), error: null }; },
      svc_claim_auth_revocation: () => { calls.push('claim'); return { data: claim(), error: null }; },
      svc_complete_auth_revocation: () => { calls.push('complete'); return { data: complete(), error: null }; },
    });
    const res = await handleUserAdmin(request({ action: 'deactivate', profile_id: 'profile-1' }), d);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ok: true,
      deactivation: { committed: true, profile_id: 'profile-1', already: false },
      auth_revocation: { status: 'completed', verified: true, task_id: 'task-1' },
    });
    expect(calls).toEqual(['deactivate', 'claim', 'complete']);
  });

  it('reports a committed deactivation with pending Auth revocation as 202', async () => {
    const d = deps({
      svc_deactivate_user: () => ({ data: deact(), error: null }),
      svc_claim_auth_revocation: () => ({ data: claim(), error: null }),
      svc_fail_auth_revocation: () => ({
        data: {
          ok: true, already: false, task_id: 'task-1', status: 'pending', attempts: 1,
          next_attempt_at: '2026-01-01T00:00:15.000Z', completed_at: null, dead_at: null,
          last_error_code: 'auth_ban_failed', retryable: true,
        },
        error: null,
      }),
    }, { banAndVerify: async () => ({ ok: false, code: 'auth_ban_failed' }) });
    const res = await handleUserAdmin(request({ action: 'deactivate', profile_id: 'profile-1' }), d);
    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({
      ok: true,
      deactivation: { committed: true },
      auth_revocation: { status: 'pending', verified: false, error: 'auth_ban_failed' },
    });
  });

  it('returns 202 with dead Auth state instead of an upstream failure', async () => {
    const rpc = jest.fn(async () => ({ data: deact({ auth_revocation_status: 'dead' }), error: null }));
    const d = deps({}, { rpc: rpc as unknown as UserAdminDeps['rpc'] });
    const res = await handleUserAdmin(request({ action: 'deactivate', profile_id: 'profile-1' }), d);
    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({
      ok: true,
      deactivation: { committed: true },
      auth_revocation: { status: 'dead', verified: false, error: 'auth_revocation_dead' },
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('does not claim a task that another worker already owns', async () => {
    const d = deps({
      svc_deactivate_user: () => ({ data: deact(), error: null }),
      svc_claim_auth_revocation: () => ({ data: claim({ claimed: false, status: 'processing' }), error: null }),
    });
    const res = await handleUserAdmin(request({ action: 'deactivate', profile_id: 'profile-1' }), d);
    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({
      ok: true,
      deactivation: { committed: true },
      auth_revocation: { status: 'processing', verified: false },
    });
    expect(d.banAndVerify).not.toHaveBeenCalled();
  });

  it('returns 403 for a forbidden deactivation', async () => {
    const d = deps({}, {
      rpc: jest.fn(async () => ({ data: null, error: { code: '42501', message: 'forbidden' } })) as unknown as UserAdminDeps['rpc'],
    });
    const res = await handleUserAdmin(request({ action: 'deactivate', profile_id: 'profile-1' }), d);
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ ok: false, error: 'forbidden', deactivation: { committed: false } });
  });

  it('marks unknown database failures as uncommitted-unknown and never 502', async () => {
    const d = deps({}, {
      rpc: jest.fn(async () => ({ data: null, error: { code: 'XX000', message: 'network' } })) as unknown as UserAdminDeps['rpc'],
    });
    const res = await handleUserAdmin(request({ action: 'deactivate', profile_id: 'profile-1' }), d);
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({
      ok: false,
      error: 'server_error',
      deactivation: { committed: 'unknown' },
    });
    expect(res.status).not.toBe(502);
  });

  it('processes master reconciliation tasks returned by the RPC', async () => {
    const d = deps({
      svc_master_reconcile_auth_revocations: () => ({
        data: {
          ok: true, reclaimed: 1, dead: 0, claimed: 1,
          tasks: [claim()],
        },
        error: null,
      }),
      svc_complete_auth_revocation: () => ({ data: complete(), error: null }),
    });
    const res = await handleUserAdmin(request({ action: 'reconcile' }), d);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ok: true,
      reconcile: { reclaimed: 1, dead: 0, claimed: 1 },
      processed: [{ task_id: 'task-1', profile_id: 'profile-1', auth_revocation: { status: 'completed' } }],
    });
  });
});
