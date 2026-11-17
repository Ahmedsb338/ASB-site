// invite-user: Master / Area Manager / Store Manager create, reissue or revoke invitations. JWT required.
// Authorization is enforced inside the database functions (svc_*). Invitations are delivered through Gmail SMTP.
// Required secrets: GMAIL_USER (the sending Gmail address), GMAIL_APP_PASSWORD (Google App Password, needs 2-Step Verification),
// APP_INVITE_URL (deep link / page that opens the app's accept screen). Without them email_delivery = "not_configured".
import { createClient } from "jsr:@supabase/supabase-js@2";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GMAIL_USER = Deno.env.get("GMAIL_USER");
const GMAIL_PASS = Deno.env.get("GMAIL_APP_PASSWORD");
const INVITE_URL = Deno.env.get("APP_INVITE_URL");

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS } });
const mapError = (code?: string) => code === "42501" ? json({ error: "forbidden" }, 403) : code === "23505" ? json({ error: "duplicate" }, 409) : code === "22023" ? json({ error: "invalid_request" }, 400) : json({ error: "server_error" }, 500);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

async function sendInvite(to: string, name: string, token: string): Promise<"sent" | "not_configured" | "failed"> {
  if (!GMAIL_USER || !GMAIL_PASS || !INVITE_URL) return "not_configured";
  const link = `${INVITE_URL}?token=${token}`;
  const client = new SMTPClient({ connection: { hostname: "smtp.gmail.com", port: 465, tls: true, auth: { username: GMAIL_USER, password: GMAIL_PASS } } });
  try {
    await client.send({
      from: `ASB Workforce <${GMAIL_USER}>`, to,
      subject: "ASB Workforce – Account Invitation",
      content: `Open: ${link}\nInvitation code: ${token}\nThis invitation expires in 72 hours.`,
      html: `<div style="font-family:Arial,sans-serif"><p>You have been invited to join ASB Workforce.</p><p>Use the link below to activate your account.</p>${link ? `<p><a href="${link}">Accept invitation</a></p>` : ""}<p>Invitation code: <code>${token}</code></p><p>This invitation expires in 72 hours.</p></div>`,
    });
    return "sent";
  } catch { return "failed"; } finally { try { await client.close(); } catch { /* ignore */ } }
}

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
  const action = body?.action ?? "create";

  if (action === "revoke") {
    const { error } = await admin.rpc("svc_revoke_invitation", { p_caller_auth: u.user.id, p_invitation_id: body?.invitation_id });
    return error ? mapError(error.code) : json({ ok: true });
  }
  let res;
  if (action === "reissue") res = await admin.rpc("svc_reissue_invitation", { p_caller_auth: u.user.id, p_invitation_id: body?.invitation_id });
  else if (action === "create") res = await admin.rpc("svc_create_invitation", { p_caller_auth: u.user.id, p_kind: body?.kind, p_data: body?.data ?? {} });
  else return json({ error: "bad_request" }, 400);
  if (res.error) return mapError(res.error.code);

  const inv = res.data as { invitation_id: string; token: string; email: string; full_name: string; expires_at: string };
  const delivery = await sendInvite(inv.email, inv.full_name, inv.token); // token is never returned to the caller or logged
  return json({ invitation_id: inv.invitation_id, expires_at: inv.expires_at, email_delivery: delivery });
});
