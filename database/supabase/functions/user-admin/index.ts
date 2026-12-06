import { createClient } from "jsr:@supabase/supabase-js@2";
import { handleUserAdmin, type RpcError, type UserAdminDeps } from "./handler.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS },
});

function deps(): UserAdminDeps {
  const admin = createClient(URL_, SERVICE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    workerId: `user-admin:${crypto.randomUUID()}`,
    async verifyUser(authorization) {
      const userClient = createClient(URL_, ANON, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false },
      });
      const { data, error } = await userClient.auth.getUser();
      return error || !data.user ? null : { id: data.user.id };
    },
    async rpc<T>(name: string, args: Record<string, unknown>) {
      const response = await admin.rpc(name, args);
      return {
        data: response.data as T | null,
        error: response.error as RpcError,
      };
    },
    async banAndVerify(authUserId) {
      const banned = await admin.auth.admin.updateUserById(authUserId, {
        ban_duration: "876000h",
      });
      if (banned.error) return { ok: false, code: "auth_ban_failed" };

      const fetched = await admin.auth.admin.getUserById(authUserId);
      if (fetched.error || !fetched.data.user) {
        return { ok: false, code: "auth_ban_unverified" };
      }
      const bannedUntil = (fetched.data.user as { banned_until?: string | null }).banned_until;
      if (!bannedUntil || new Date(bannedUntil).getTime() <= Date.now()) {
        return { ok: false, code: "auth_ban_unverified" };
      }
      return { ok: true };
    },
    async revokeSessionsAndVerify(authUserId) {
      const revoked = await admin.rpc("svc_revoke_user_sessions_verified", {
        p_auth_user_id: authUserId,
      });
      if (revoked.error) return { ok: false, code: "session_revoke_failed" };
      const remaining = Number(revoked.data);
      if (!Number.isFinite(remaining) || remaining !== 0) {
        return { ok: false, code: "session_revoke_unverified" };
      }
      return { ok: true, remaining: 0 };
    },
  };
}

Deno.serve(async (req: Request) => {
  const response = await handleUserAdmin(req, deps());
  if (response.status === 204) return new Response(null, { status: 204, headers: CORS });
  return json(response.body, response.status);
});
