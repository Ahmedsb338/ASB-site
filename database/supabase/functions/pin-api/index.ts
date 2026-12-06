// pin-api: secure PIN management for the SIGNED-IN user. JWT required (verify_jwt stays at its default, true). Actions: status | set | change | verify | reset.
// The PIN is a server-verified second factor, NOT a login method: Supabase Auth remains the credential authority and no login identity is created.
//  - The caller's profile id is derived from the JWT (never from the request body), so a user can only touch their own PIN.
//  - set / reset require a fresh password re-authentication (verified through Supabase Auth); change requires the current PIN.
//  - Only a bcrypt hash is stored (database); PINs and passwords are never logged or returned. Failed-attempt lockout lives in the database; request rate limits below add IP-independent throttling.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { isPassword, isPinShape, isStrongPin, toHttp } from "./logic.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const authz = req.headers.get("Authorization") ?? "";
  if (!authz.startsWith("Bearer ")) return json({ error: "unauthorized" }, 401);
  const userClient = createClient(URL_, ANON, { global: { headers: { Authorization: authz } }, auth: { persistSession: false } });
  const { data: u, error: ue } = await userClient.auth.getUser();
  if (ue || !u.user) return json({ error: "unauthorized" }, 401);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  const pr = await admin.rpc("svc_profile_id", { p_auth_user_id: u.user.id });
  if (pr.error) return json({ error: "server_error" }, 500);
  const profileId = pr.data as string | null;
  if (!profileId) return json({ error: "forbidden" }, 403);

  const hit = async (key: string, limit: number, seconds: number) => {
    const r = await admin.rpc("svc_rate_limit_hit", { p_key: key, p_limit: limit, p_window_seconds: seconds });
    return r.error ? "error" : r.data === true ? "ok" : "limited";
  };
  const gate = await hit(`pin:${profileId}`, 30, 600);
  if (gate === "error") return json({ error: "server_error" }, 500);
  if (gate === "limited") return json({ error: "too_many_attempts" }, 429);

  // Fresh password re-authentication against Supabase Auth (the existing credential authority). Extra throttle: the session itself must not become a password-guessing oracle.
  const reauth = async (password: unknown): Promise<"ok" | "invalid" | "limited" | "error"> => {
    if (!isPassword(password) || !u.user.email) return "invalid";
    const g = await hit(`pin-reauth:${profileId}`, 5, 3600);
    if (g === "error") return "error";
    if (g === "limited") return "limited";
    const anon = createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await anon.auth.signInWithPassword({ email: u.user.email, password });
    return error || !data.session ? "invalid" : "ok";
  };
  const reauthFail = (r: string) => r === "limited" ? json({ error: "too_many_attempts" }, 429) : r === "error" ? json({ error: "server_error" }, 500) : json({ error: "invalid_credentials" }, 401);

  const action = body?.action;
  if (action === "status") {
    const r = await admin.rpc("svc_pin_status", { p_profile: profileId });
    if (r.error) return json({ error: "server_error" }, 500);
    return json(r.data);
  }
  if (action === "set") {
    if (!isStrongPin(body?.pin)) return json({ error: "pin_weak" }, 400);
    const a = await reauth(body?.password); if (a !== "ok") return reauthFail(a);
    const r = await admin.rpc("svc_pin_set", { p_profile: profileId, p_pin: body.pin });
    if (r.error) return json({ error: "server_error" }, 500);
    const h = toHttp(r.data); return json(h.body, h.status);
  }
  if (action === "change") {
    if (!isPinShape(body?.current_pin)) return json({ error: "pin_invalid" }, 401);
    if (!isStrongPin(body?.new_pin)) return json({ error: "pin_weak" }, 400);
    const r = await admin.rpc("svc_pin_change", { p_profile: profileId, p_current: body.current_pin, p_new: body.new_pin });
    if (r.error) return json({ error: "server_error" }, 500);
    const h = toHttp(r.data); return json(h.body, h.status);
  }
  if (action === "verify") {
    if (!isPinShape(body?.pin)) return json({ error: "pin_invalid" }, 401);
    const r = await admin.rpc("svc_pin_verify", { p_profile: profileId, p_pin: body.pin });
    if (r.error) return json({ error: "server_error" }, 500);
    const h = toHttp(r.data); return json(h.body, h.status);
  }
  if (action === "reset") { // forgotten PIN: authorized by the account password
    if (!isStrongPin(body?.new_pin)) return json({ error: "pin_weak" }, 400);
    const a = await reauth(body?.password); if (a !== "ok") return reauthFail(a);
    const r = await admin.rpc("svc_pin_reset", { p_profile: profileId, p_new: body.new_pin });
    if (r.error) return json({ error: "server_error" }, 500);
    const h = toHttp(r.data); return json(h.body, h.status);
  }
  return json({ error: "bad_request" }, 400);
});
