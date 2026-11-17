// attendance-api: passkey registration + passkey-gated attendance. JWT required. Actions: precheck | challenge | register | submit.
// Server-authoritative: GPS distance, schedule, time and the passkey signature are all verified here / in the database.
// Secrets: PASSKEY_RP_ID (domain, e.g. asbworkforce.online), PASSKEY_EXPECTED_ORIGINS (comma list: https://<rp-domain>, android:apk-key-hash:<hash>), PASSKEY_RP_NAME.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { decodeBase64Url, encodeBase64Url } from "jsr:@std/encoding@1/base64url";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "npm:@simplewebauthn/server@13";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RP_ID = Deno.env.get("PASSKEY_RP_ID");
const RP_NAME = Deno.env.get("PASSKEY_RP_NAME") ?? "ASB Workforce";
const ORIGINS = (Deno.env.get("PASSKEY_EXPECTED_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS } });
const isEvent = (v: unknown): v is "check_in" | "check_out" => v === "check_in" || v === "check_out";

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

  const action = body?.action;
  const rl = await admin.rpc("svc_rate_limit_hit", { p_key: `att:${profileId}`, p_limit: 40, p_window_seconds: 600 });
  if (rl.error) return json({ error: "server_error" }, 500);
  if (rl.data !== true) return json({ error: "too_many_attempts" }, 429);

  if (action === "precheck") {
    if (!isEvent(body?.event_type)) return json({ error: "bad_request" }, 400);
    const r = await admin.rpc("svc_attendance_precheck", { p_profile_id: profileId, p_event_type: body.event_type });
    if (r.error) return json({ error: "server_error" }, 500);
    const d = r.data as Record<string, unknown>;
    return json({ code: d.code ?? null, requires_justification: d.requires_justification ?? false, late_minutes: d.late_minutes ?? 0, early_minutes: d.early_minutes ?? 0 });
  }

  if (!RP_ID || ORIGINS.length === 0) return json({ error: "passkey_not_configured" }, 503);

  if (action === "challenge") {
    const purpose = body?.purpose;
    if (purpose !== "register" && !isEvent(purpose)) return json({ error: "bad_request" }, 400);
    const list = await admin.rpc("svc_list_passkeys", { p_profile: profileId });
    if (list.error) return json({ error: "server_error" }, 500);
    const creds = (list.data ?? []) as { credential_id: string; transports?: string[] }[];
    let options: any;
    if (purpose === "register") {
      options = await generateRegistrationOptions({
        rpName: RP_NAME, rpID: RP_ID, userName: `asb-${profileId.slice(0, 8)}`, userID: new TextEncoder().encode(profileId), attestationType: "none",
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
        excludeCredentials: creds.map((c) => ({ id: c.credential_id, transports: c.transports as any })),
      });
    } else {
      if (creds.length === 0) return json({ error: "no_passkey" }, 409);
      options = await generateAuthenticationOptions({
        rpID: RP_ID, userVerification: "required", allowCredentials: creds.map((c) => ({ id: c.credential_id, transports: c.transports as any })),
      });
    }
    const ch = await admin.rpc("svc_create_passkey_challenge", { p_profile: profileId, p_purpose: purpose, p_challenge: options.challenge });
    if (ch.error) return json({ error: "server_error" }, 500);
    return json({ challenge_id: ch.data, options });
  }

  if (action === "register") {
    const challengeId = String(body?.challenge_id ?? "");
    const got = await admin.rpc("svc_get_passkey_challenge", { p_id: challengeId, p_profile: profileId, p_purpose: "register" });
    if (got.error) return json({ error: "server_error" }, 500);
    if (!got.data) return json({ error: "challenge_invalid" }, 400);
    let v;
    try {
      v = await verifyRegistrationResponse({ response: body.response, expectedChallenge: got.data as string, expectedOrigin: ORIGINS, expectedRPID: RP_ID, requireUserVerification: true });
    } catch { return json({ error: "passkey_verification_failed" }, 400); }
    if (!v.verified || !v.registrationInfo) return json({ error: "passkey_verification_failed" }, 400);
    const used = await admin.rpc("svc_consume_passkey_challenge", { p_id: challengeId, p_profile: profileId, p_purpose: "register" });
    if (used.error || used.data !== true) return json({ error: "challenge_invalid" }, 400);
    const c = v.registrationInfo.credential;
    const save = await admin.rpc("svc_save_passkey", { p_profile: profileId, p_credential_id: c.id, p_public_key: encodeBase64Url(c.publicKey), p_counter: c.counter, p_transports: c.transports ?? [], p_label: String(body?.device_label ?? "") });
    if (save.error) return json({ error: save.error.code === "23505" ? "duplicate" : "server_error" }, save.error.code === "23505" ? 409 : 500);
    return json({ ok: true });
  }

  if (action === "submit") {
    const ev = body?.event_type;
    if (!isEvent(ev)) return json({ error: "bad_request" }, 400);
    const challengeId = String(body?.challenge_id ?? "");
    const assertion = body?.assertion;
    const credId = String(assertion?.id ?? "");
    if (!credId || typeof body?.idempotency_key !== "string") return json({ error: "bad_request" }, 400);
    const [chal, cred] = await Promise.all([
      admin.rpc("svc_get_passkey_challenge", { p_id: challengeId, p_profile: profileId, p_purpose: ev }),
      admin.rpc("svc_get_passkey", { p_profile: profileId, p_credential_id: credId }),
    ]);
    if (chal.error || cred.error) return json({ error: "server_error" }, 500);
    if (!chal.data || !cred.data) return json({ code: "PASSKEY_REQUIRED" }, 401);
    const pk = cred.data as { credential_id: string; public_key: string; counter: number; transports?: string[] };
    let v;
    try {
      v = await verifyAuthenticationResponse({
        response: assertion, expectedChallenge: chal.data as string, expectedOrigin: ORIGINS, expectedRPID: RP_ID, requireUserVerification: true,
        credential: { id: pk.credential_id, publicKey: decodeBase64Url(pk.public_key), counter: Number(pk.counter), transports: pk.transports as any },
      });
    } catch { return json({ code: "PASSKEY_REQUIRED" }, 401); }
    if (!v.verified) return json({ code: "PASSKEY_REQUIRED" }, 401);
    const used = await admin.rpc("svc_consume_passkey_challenge", { p_id: challengeId, p_profile: profileId, p_purpose: ev });
    if (used.error || used.data !== true) return json({ code: "PASSKEY_REQUIRED" }, 401);
    // Fail closed: if the signature counter cannot be persisted, clone detection would be silently skipped, so the attendance is NOT recorded.
    // The challenge is already consumed, so the user simply requests a new one.
    const upd = await admin.rpc("svc_update_passkey_counter", { p_credential_id: credId, p_counter: v.authenticationInfo.newCounter });
    if (upd.error) return json({ error: "server_error" }, 500);
    const rec = await admin.rpc("svc_record_attendance", {
      p_profile_id: profileId, p_event_type: ev, p_lat: body.latitude, p_lng: body.longitude, p_accuracy_m: body.accuracy_m,
      p_idempotency_key: body.idempotency_key, p_credential_id: credId, p_challenge_id: challengeId, p_justification: body.justification ?? null,
    });
    if (rec.error) return json({ error: "server_error" }, 500);
    const out = rec.data as { status: string };
    return json(out, out.status === "rejected" ? 422 : 200);
  }
  return json({ error: "bad_request" }, 400);
});
