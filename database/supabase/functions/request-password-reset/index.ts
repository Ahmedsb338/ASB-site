// request-password-reset: sends a one-hour reset code to the person's real email. Public endpoint.
// ALWAYS answers the same way (no account enumeration). Works for every role (email, Staff ID or Store ID as identifier).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GMAIL_USER = Deno.env.get("GMAIL_USER");
const GMAIL_PASS = Deno.env.get("GMAIL_APP_PASSWORD");
const RESET_URL = Deno.env.get("APP_RESET_URL") ?? Deno.env.get("APP_INVITE_URL")?.replace("accept-invite", "reset-password");

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS, ...h } });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
async function sha256Hex(s: string) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join(""); }

async function sendReset(to: string, name: string, token: string) {
  if (!GMAIL_USER || !GMAIL_PASS) return;

  const link = RESET_URL ? `${RESET_URL}?token=${token}` : null;
  const client = new SMTPClient({ connection: { hostname: "smtp.gmail.com", port: 465, tls: true, auth: { username: GMAIL_USER, password: GMAIL_PASS } } });

  try {
    await client.send({
      from: `ASB Workforce <${GMAIL_USER}>`,
      to,
      subject: "ASB Workforce – Password Reset",
      content: `${link ? `Open: ${link}\n` : ""}Reset code: ${token}\nThis code expires in 1 hour. If you did not request this, ignore this email.`,
      html: `<div style="font-family:Arial,sans-serif"><p>Use the code below to reset your ASB Workforce password.</p>${link ? `<p><a href="${link}">Reset password</a></p>` : ""}<p>Reset code: <code>${token}</code></p><p>This code expires in 1 hour. If you did not request this, ignore this email.</p></div>`,
    });
  } catch { /* delivery failure must not reveal anything to the caller */ }
  finally { try { await client.close(); } catch { /* ignore */ } }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let identifier = "";
  try { identifier = String((await req.json())?.identifier ?? "").trim(); } catch { return json({ error: "bad_request" }, 400); }
  if (!identifier || identifier.length > 254) return json({ error: "bad_request" }, 400);

  const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  const [a, b] = await Promise.all([
    admin.rpc("svc_rate_limit_hit", { p_key: "reset:ip:" + (await sha256Hex(ip)), p_limit: 10, p_window_seconds: 3600 }),
    admin.rpc("svc_rate_limit_hit", { p_key: "reset:id:" + (await sha256Hex(identifier.toLowerCase())), p_limit: 3, p_window_seconds: 3600 }),
  ]);
  if (a.error || b.error) return json({ error: "server_error" }, 500);
  if (a.data !== true || b.data !== true) return json({ error: "too_many_attempts" }, 429, { "Retry-After": "3600" });

  const r = await admin.rpc("svc_create_password_reset", { p_identifier: identifier });
  if (r.error) return json({ error: "server_error" }, 500);
  if (r.data) {
    const work = sendReset(r.data.email as string, r.data.full_name as string, r.data.token as string);
    // deno-lint-ignore no-explicit-any
    const rt = (globalThis as any).EdgeRuntime;
    if (rt?.waitUntil) rt.waitUntil(work); else await work; // do not let response timing reveal whether the account exists
  }
  return json({ ok: true });
});
