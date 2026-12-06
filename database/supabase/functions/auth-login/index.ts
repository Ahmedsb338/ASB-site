// auth-login: login gateway. Employees sign in with Staff ID; store managers with their Store ID only (a Store Manager Staff ID is not a login identifier, migration 0028).
// Supabase Auth stays the credential authority. Public endpoint (verify_jwt=false) with its own protection.
import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS, ...extra },
  });

async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const LOGIN_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const INVALID = { error: "invalid_credentials" }; // identical for every failure cause

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) return json({ error: "server_misconfigured" }, 500);

  let loginId = "", password = "";
  try {
    const b = await req.json();
    loginId = String(b?.login_id ?? b?.store_code ?? "").trim();
    password = String(b?.password ?? "");
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  if (!loginId || !password || password.length > 256) return json({ error: "bad_request" }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

  // Rate limiting: per client IP and per login id (hashed keys; no raw IPs stored).
  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  const ipKey = "login:ip:" + (await sha256Hex(ip));
  const idKey = "login:id:" + (await sha256Hex(loginId.toLowerCase()));
  const [ipOk, idOk] = await Promise.all([
    admin.rpc("svc_rate_limit_hit", { p_key: ipKey, p_limit: 20, p_window_seconds: 600 }),
    admin.rpc("svc_rate_limit_hit", { p_key: idKey, p_limit: 10, p_window_seconds: 600 }),
  ]);
  if (ipOk.error || idOk.error) return json({ error: "server_error" }, 500);
  if (ipOk.data !== true || idOk.data !== true) {
    return json({ error: "too_many_attempts" }, 429, { "Retry-After": "600" });
  }

  // Resolve login id -> internal identity (never returned to the client).
  let email: string | null = null;
  if (LOGIN_ID_RE.test(loginId)) {
    const r = await admin.rpc("svc_resolve_login", { p_login_id: loginId });
    if (r.error) return json({ error: "server_error" }, 500);
    email = (r.data as string | null) ?? null;
  }
  // Unknown/revoked/suspended: still attempt a sign-in against a decoy address so timing and response are alike.
  const loginEmail = email ?? `${crypto.randomUUID()}@login.asb.invalid`;

  const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await anon.auth.signInWithPassword({ email: loginEmail, password });
  if (error || !data.session || !email) return json(INVALID, 401);

  await admin.rpc("svc_audit_event", {
    p_action: "auth.login", p_entity_type: "login", p_entity_id: loginId.toUpperCase(),
    p_details: { auth_user_id: data.user?.id ?? null },
  });

  const s = data.session;
  return json({
    access_token: s.access_token,
    refresh_token: s.refresh_token,
    expires_in: s.expires_in,
    expires_at: s.expires_at,
    token_type: s.token_type,
  });
});
