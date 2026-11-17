// reset-password: completes a password reset with the emailed one-hour token. Public endpoint (own protection).
import { createClient } from "jsr:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS, ...h } });
const INVALID = { error: "reset_invalid" }; // same for unknown / used / expired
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
    admin.rpc("svc_rate_limit_hit", { p_key: "resetdo:ip:" + (await sha256Hex(ip)), p_limit: 15, p_window_seconds: 600 }),
    admin.rpc("svc_rate_limit_hit", { p_key: "resetdo:tok:" + (await sha256Hex(token)), p_limit: 5, p_window_seconds: 600 }),
  ]);
  if (a.error || b.error) return json({ error: "server_error" }, 500);
  if (a.data !== true || b.data !== true) return json({ error: "too_many_attempts" }, 429, { "Retry-After": "600" });

  const claim = await admin.rpc("svc_claim_password_reset", { p_token: token });
  if (claim.error) return json({ error: "server_error" }, 500);
  if (!claim.data) return json(INVALID, 400);
  const uid = claim.data as string;

  const upd = await admin.auth.admin.updateUserById(uid, { password });
  if (upd.error) {
    await admin.rpc("svc_unclaim_password_reset", { p_token: token }); // let the person retry with a better password
    return upd.error.status === 422 ? json({ error: "weak_password", min_length: 12 }, 400) : json({ error: "server_error" }, 500);
  }
  await admin.rpc("svc_revoke_user_sessions", { p_auth_user_id: uid }); // sign out every existing session
  return json({ ok: true });
});
