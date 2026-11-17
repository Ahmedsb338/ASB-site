// schedule-import: monthly schedule upload (Excel). JWT required. Actions: preview | confirm | cancel.
// preview: parse + validate the .xlsx, stage the rows in the database (nothing live changes). confirm: apply atomically.
// Layout: row 1 = Staff IDs from B1, column A = dates of one month from A2, body = shift code / leave status.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { type Cell, validateGrid } from "./grid.ts";
import { readFirstSheetGrid, XlsxError } from "./xlsx.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MAX_BYTES = 1_048_576;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS } });
const fromDb = (e: { code?: string; message?: string }) =>
  e.code === "42501" ? json({ error: "forbidden" }, 403) : e.code === "22023" ? json({ error: "invalid_request" }, 400) :
  e.code === "23505" ? json({ error: "duplicate_cells" }, 400) : e.message === "UPLOAD_NOT_PENDING" ? json({ error: "upload_not_pending" }, 409) : json({ error: "server_error" }, 500);
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");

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
  if (!pr.data) return json({ error: "forbidden" }, 403);
  const profileId = pr.data as string;
  const rl = await admin.rpc("svc_rate_limit_hit", { p_key: `sched:${profileId}`, p_limit: 30, p_window_seconds: 3600 });
  if (rl.error) return json({ error: "server_error" }, 500);
  if (rl.data !== true) return json({ error: "too_many_attempts" }, 429);
  const action = body?.action;

  if (action === "confirm" || action === "cancel") {
    const id = String(body?.upload_id ?? "");
    if (!UUID_RE.test(id)) return json({ error: "bad_request" }, 400);
    if (action === "cancel") { const r = await admin.rpc("svc_cancel_schedule_upload", { p_caller_auth: u.user.id, p_upload_id: id }); return r.error ? fromDb(r.error) : json({ ok: true }); }
    const r = await admin.rpc("svc_confirm_schedule_upload", { p_caller_auth: u.user.id, p_upload_id: id, p_replace: body?.replace === true });
    return r.error ? fromDb(r.error) : json(r.data);
  }

  if (action !== "preview") return json({ error: "bad_request" }, 400);
  const storeId = String(body?.store_id ?? ""); const fileName = String(body?.file_name ?? "");
  const b64 = typeof body?.file_base64 === "string" ? body.file_base64 : "";
  if (!UUID_RE.test(storeId) || !/\.xlsx$/i.test(fileName) || fileName.length > 200 || !b64) return json({ error: "bad_request" }, 400);
  if (b64.length > Math.ceil(MAX_BYTES * 4 / 3) + 8) return json({ error: "file_too_large", max_bytes: MAX_BYTES }, 413);
  // Authorize first (Store Manager of this store only, enforced inside svc_store_roster) so no unauthorized caller can make the server decode or parse a file.
  const roster = await admin.rpc("svc_store_roster", { p_caller_auth: u.user.id, p_store_id: storeId });
  if (roster.error) return fromDb(roster.error);
  const employees = new Set<string>((roster.data.employees as string[]).map((s) => s.toLowerCase()));
  const shifts = new Map<string, boolean>((roster.data.shifts as { code: string; active: boolean }[]).map((s) => [s.code, s.active]));

  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); } catch { return json({ error: "invalid_file" }, 400); }
  if (bytes.length === 0 || bytes.length > MAX_BYTES) return json({ error: "file_too_large", max_bytes: MAX_BYTES }, 413);
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04)) return json({ error: "invalid_file" }, 400); // .xlsx is a ZIP

  let grid: Cell[][];
  try { grid = await readFirstSheetGrid(bytes); }
  catch (e) { return json({ error: e instanceof XlsxError && e.code === "sheet_too_large" ? "sheet_too_large" : "invalid_file" }, 400); }

  const result = validateGrid(grid, { employees, shifts });
  const sha = hex(await crypto.subtle.digest("SHA-256", bytes));
  if (!result.ok || !result.month) {
    // Audit keeps counts per error code and the distinct unrecognized shift codes (<= 10, each <= 30 chars). No staff ids, names or cell dump.
    const byCode: Record<string, number> = {};
    for (const it of result.summary) if (it.level === "error") byCode[it.code] = it.count;
    const unknown = result.summary.find((it) => it.code === "UNKNOWN_CODE" || it.code === "SHIFT_INACTIVE");
    await admin.rpc("svc_audit_event", { p_action: "schedule.upload_rejected", p_entity_type: "store", p_entity_id: storeId,
      p_details: { profile_id: profileId, file_name: fileName, errors: result.errorCount, by_code: byCode, unrecognized_codes: unknown?.values ?? [], sha256: sha } });
    return json({ ok: false, errors: result.errorCount, warnings: result.warningCount, issues: result.issues.filter((i) => i.level === "error").slice(0, 100), summary: result.summary, stats: result.stats, month: result.month });
  }
  const created = await admin.rpc("svc_create_schedule_upload", { p_caller_auth: u.user.id, p_store_id: storeId, p_file_name: fileName, p_file_sha256: sha, p_month: result.month, p_rows: result.rows });
  if (created.error) return fromDb(created.error);
  return json({ ok: true, upload_id: created.data.upload_id, month: result.month, stats: result.stats, row_count: created.data.row_count,
    conflicts: created.data.conflicts, issues: result.issues.filter((i) => i.level === "warning").slice(0, 20), summary: result.summary.filter((i) => i.level === "warning") });
});
