// passkey-login: OPTIONAL sign-in with a passkey that the user already registered (attendance passkeys are discoverable credentials with user verification).
// Public endpoint (verify_jwt = false: the caller is not signed in yet). Actions: options | verify. Everything is verified server-side; failures are generic.
// Secrets (already used by attendance-api): PASSKEY_RP_ID, PASSKEY_EXPECTED_ORIGINS.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { decodeBase64Url } from "jsr:@std/encoding@1/base64url";
import { generateAuthenticationOptions, verifyAuthenticationResponse } from "npm:@simplewebauthn/server@13";
import { ipKey, UUID_RE, userHandleMatches } from "./logic.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RP_ID = Deno.env.get("PASSKEY_RP_ID");
const ORIGINS = (Deno.env.get("PASSKEY_EXPECTED_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS } });
const invalid = () => json({ error: "invalid" }, 401);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!RP_ID || ORIGINS.length === 0) return json({ error: "passkey_not_configured" }, 503);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  const ip = ipKey(req.headers.get("x-forwarded-for"));
  const action = body?.action;

  if (action === "options") {
    const rl = await admin.rpc("svc_rate_limit_hit", { p_key: `plogin-o:${ip}`, p_limit: 30, p_window_seconds: 600 });
    if (rl.error) return json({ error: "server_error" }, 500);
    if (rl.data !== true) return json({ error: "too_many_attempts" }, 429);
    // Discoverable credentials: no allowCredentials, the authenticator offers the passkeys it holds for this RP. User verification is required.
    const options = await generateAuthenticationOptions({ rpID: RP_ID, userVerification: "required" });
    const ch = await admin.rpc("svc_create_login_challenge", { p_challenge: options.challenge });
    if (ch.error) return json({ error: "server_error" }, 500);
    return json({ challenge_id: ch.data, options });
  }

  if (action === "verify") {
    const rl = await admin.rpc("svc_rate_limit_hit", { p_key: `plogin-v:${ip}`, p_limit: 10, p_window_seconds: 600 });
    if (rl.error) return json({ error: "server_error" }, 500);
    if (rl.data !== true) return json({ error: "too_many_attempts" }, 429);
    const challengeId = String(body?.challenge_id ?? ""); const assertion = body?.assertion;
    const credId = String(assertion?.id ?? "");
    if (!UUID_RE.test(challengeId) || !credId || credId.length > 1024) return invalid();
    const [chal, cred] = await Promise.all([admin.rpc("svc_get_login_challenge", { p_id: challengeId }), admin.rpc("svc_get_passkey_for_login", { p_credential_id: credId })]);
    if (chal.error || cred.error) return json({ error: "server_error" }, 500);
    if (!chal.data || !cred.data) return invalid();
    const pk = cred.data as { profile_id: string; auth_user_id: string; credential_id: string; public_key: string; counter: number; transports?: string[] };
    if (!userHandleMatches(assertion?.response?.userHandle, pk.profile_id)) return invalid();
    let v;
    try {
      v = await verifyAuthenticationResponse({
        response: assertion, expectedChallenge: chal.data as string, expectedOrigin: ORIGINS, expectedRPID: RP_ID, requireUserVerification: true,
        credential: { id: pk.credential_id, publicKey: decodeBase64Url(pk.public_key), counter: Number(pk.counter), transports: pk.transports as any },
      });
    } catch { return invalid(); }
    if (!v.verified) return invalid();
    const used = await admin.rpc("svc_consume_login_challenge", { p_id: challengeId }); // single use: a replayed assertion fails here
    if (used.error || used.data !== true) return invalid();
    const upd = await admin.rpc("svc_update_passkey_counter", { p_credential_id: credId, p_counter: v.authenticationInfo.newCounter });
    if (upd.error) return json({ error: "server_error" }, 500); // fail closed: clone detection must be persisted
    // Create the session server-side for the credential's owner (never for a client-supplied identity).
    const u = await admin.auth.admin.getUserById(pk.auth_user_id);
    const email = u.data?.user?.email;
    if (u.error || !email) return invalid();
    const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const hashed = link.data?.properties?.hashed_token;
    if (link.error || !hashed) return json({ error: "server_error" }, 500);
    const anon = createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
    const s = await anon.auth.verifyOtp({ type: "magiclink", token_hash: hashed });
    if (s.error || !s.data.session) return json({ error: "server_error" }, 500);
    await admin.rpc("svc_audit_event", { p_action: "auth.passkey_login", p_entity_type: "profile", p_entity_id: pk.profile_id, p_details: {} });
    return json({ access_token: s.data.session.access_token, refresh_token: s.data.session.refresh_token });
  }
  return json({ error: "bad_request" }, 400);
});
