// accept-invitation: invitee sets a password using the emailed single-use token. Public endpoint (own protection).
// Employees and store managers get an internal login identity (they sign in by Staff ID / Store ID);
// area managers keep email login.
import { createClient } from "jsr:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS, ...h } });
const INVALID = { error: "invitation_invalid" }; // same for unknown / used / expired / revoked
async function sha256Hex(s: string) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join(""); }

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let token = "", password = "";
  try { const b = await req.json(); token = String(b?.token ?? "").trim(); password = String(b?.password ?? ""); } catch { return json({ error: "bad_request" }, 400); }
  if (!/^[0-9a-f]{64}$/.test(token)) return json(INVALID, 400);
  if (password.length < 12 || password.length > 128) return json({ error: "weak_password", min_length: 12 }, 400);

  const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  const [a, b] = await Promise.all([
    admin.rpc("svc_rate_limit_hit", { p_key: "accept:ip:" + (await sha256Hex(ip)), p_limit: 15, p_window_seconds: 600 }),
    admin.rpc("svc_rate_limit_hit", { p_key: "accept:tok:" + (await sha256Hex(token)), p_limit: 5, p_window_seconds: 600 }),
  ]);
  if (a.error || b.error) return json({ error: "server_error" }, 500);
  if (a.data !== true || b.data !== true) return json({ error: "too_many_attempts" }, 429, { "Retry-After": "600" });

  const peek = await admin.rpc("svc_peek_invitation", { p_token: token });
  if (peek.error) return json({ error: "server_error" }, 500);
  if (!peek.data) return json(INVALID, 400);
  const kind = peek.data.kind as string;
  const internal = kind !== "area_manager";
  const authEmail = internal ? `${crypto.randomUUID()}@login.asb.invalid` : (peek.data.email as string);

  const created = await admin.auth.admin.createUser({ email: authEmail, password, email_confirm: true });
  if (created.error || !created.data.user) return json(INVALID, 400);
  const uid = created.data.user.id;

  const done = await admin.rpc("svc_complete_invitation", { p_token: token, p_auth_user_id: uid, p_synthetic_email: internal ? authEmail : null });
  if (done.error || !done.data?.ok) {
    await admin.auth.admin.deleteUser(uid); // compensation: no orphan Auth user
    return done.error ? json({ error: "server_error" }, 500) : json(INVALID, 400);
  }
  if (done.data.replaced_auth_user_id) { // replaced manager: block old credentials immediately
    await admin.auth.admin.updateUserById(done.data.replaced_auth_user_id, { ban_duration: "876000h" });
  }
  return json({ ok: true, kind, login_method: internal ? "login_id" : "email" });
});
