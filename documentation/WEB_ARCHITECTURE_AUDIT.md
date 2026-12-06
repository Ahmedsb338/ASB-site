# ASB Workforce web audit and phase 2 status

Audit snapshot: 2026-12-05. Reviewed source: supplied `ASB-WORKFORCE-Updated` tree. The tree has no Git metadata, so a repository baseline diff is unavailable; the file inventory in the phase 2 report is based on the implementation log and files present. No mobile source, Supabase schema, migration, RLS, production or EAS file was edited.

## Architecture and existing application

- Mobile client: Expo Router, React Native and TypeScript; role-aware routes in `mobile-app/src/navigation/config.ts`; Supabase Auth, PostgREST, RPCs, Edge Functions and storage. English/Arabic dictionaries and Jest coverage exist.
- Before the web work, `web/index.html` was a static bilingual splash page with invitation and password deep-link pages. There was no authenticated workforce web client, app routing, shell or build script.
- Web client: dependency-free JavaScript SPA in `web/`, with responsive CSS, local view routing, Supabase Auth/PostgREST/RPC/Edge Function HTTP calls, EN/AR dictionaries and static build in `web/dist`.
- Sessions use browser `localStorage`; the mobile secure-storage design is not available to a browser. The browser stores only user access/refresh tokens and the public anon/publishable key is used for API access. No service-role key is present.
- There are no web TypeScript types or configured browser/E2E harness. Four Node unit tests cover role precedence/navigation, OFF schedule recognition and CSV formula escaping.

## Mobile-to-web compatibility matrix

Statuses reflect implemented code and available verification, not just route presence. `PARTIAL` means some real behavior exists but parity or runtime proof is absent. `BLOCKED` means the implementation depends on backend work/configuration explicitly documented as unapplied/unconfigured. `MISSING` means no equivalent behavior is implemented.

| Mobile feature | Master / Company HR | Area Manager | Store Manager | Employee | Web evidence / limitation |
|---|---|---|---|---|---|
| Login, session, password reset | PARTIAL | PARTIAL | PARTIAL | PARTIAL | Auth flows, refresh, ID/email login exist; browser runtime not exercised; tokens in localStorage. Invite acceptance remains mobile deep-link handoff. |
| Dashboard / role home | PARTIAL | PARTIAL | PARTIAL | PARTIAL | Real RPC for management roles; employee personal query. No live account verification or dashboard parity. |
| Areas list/create | PARTIAL | BLOCKED | BLOCKED | BLOCKED | Master list and create via existing RPC; edit/suspend require unapproved migration 0025. |
| Stores/branches list/create | PARTIAL | PARTIAL | BLOCKED | BLOCKED | Master/area list, create via existing RPC; edit/suspend require unapproved migration 0025. Area manager assigned scope depends on RLS/RPC. |
| Employee directory | PARTIAL | PARTIAL | PARTIAL | BLOCKED | Manager list/search based on RLS; status actions need unapproved migration 0024. |
| Invitations create/list/reissue/revoke | PARTIAL | PARTIAL | PARTIAL | BLOCKED | Calls documented deployed `invite-user` / lifecycle RPCs. Server is authority; email delivery is recorded as not configured. Live edge behavior not tested. |
| Attendance history | BLOCKED | BLOCKED | PARTIAL | PARTIAL | Employee/store manager own-history view and RLS query. Not runtime tested. |
| Check-in/check-out with GPS/passkey | BLOCKED | BLOCKED | BLOCKED | BLOCKED | Browser calls deployed `attendance-api`; the project report says PASSKEY_* configuration is not verified and API may return `passkey_not_configured`. No browser/device/backend test. |
| Schedule view and manager edits | BLOCKED | PARTIAL | PARTIAL | PARTIAL | Server `rpc_schedule_month` / `rpc_set_schedule_cell`; employee own entries. Master has no screen. Scope not live-tested. OFF semantics and writes remain blocked by unapplied migration 0020; client does not promise OFF behavior. |
| Schedule upload/history | BLOCKED | BLOCKED | PARTIAL | BLOCKED | Store Manager uses existing `schedule-import` preview/confirm/cancel and history Edge contracts. Not live tested; OFF-specific support cannot be assumed. |
| Justification submission/review/escalation/history | BLOCKED | BLOCKED | BLOCKED | BLOCKED | Screen deliberately blocked because migration 0021 is documented not applied. No client substitute. SQL definition has comment-enforcement issue (security findings below). |
| Attendance reports/CSV | PARTIAL | PARTIAL | PARTIAL | BLOCKED | Attendance report RPC and scoped filters/CSV; no XLSX/PDF/analysis parity or live scoped verification. Justification report depends on unapplied 0022 and is disabled. |
| Attendance settings/policy | PARTIAL | BLOCKED | BLOCKED | BLOCKED | Master read-only display; editing not implemented. |
| Profile | PARTIAL | PARTIAL | PARTIAL | PARTIAL | Display-name/phone update via existing RPC; RLS and live behavior not verified. |
| Language / settings | PARTIAL | PARTIAL | PARTIAL | PARTIAL | EN/AR switch and root RTL direction exist; no browser visual/layout test, some copy is untranslated. |
| Passkey list/enrollment/revocation | PARTIAL | PARTIAL | PARTIAL | PARTIAL | List/add calls existing passkey contracts. RP/origin config is unverified; revocation hardening 0031 is unapplied, so no revoke action is exposed. |
| PIN management | BLOCKED | BLOCKED | BLOCKED | BLOCKED | Migration 0029/pin-api are local-only and not deployed. |
| Notification preferences/browser push | BLOCKED | BLOCKED | BLOCKED | BLOCKED | Migration 0030 is local-only and not applied. No web push support. |
| Storage/file upload | BLOCKED | BLOCKED | PARTIAL | BLOCKED | Schedule upload only. Client limit is 1 MiB; server function authenticates/scope-checks. No general document upload module in mobile route map. |

## Backend integration and known deployment state

The deployment records report migrations 0014–0018 applied and `attendance-api` active v10. The implementation report records `invite-user` v2 and invitation lifecycle support deployed, with email delivery not configured. `schedule-import` is an existing backend function; no remote call was made during this review. The supplied report says attendance Edge Function behavior is not executed and passkey secrets/RP/origins are unverified.

The following local SQL is explicitly documented as not applied / not approved for production use: 0020 OFF shift; 0021 justification workflow; 0022 justification report; 0024 user status; 0025 area/branch administration extensions; 0029 PIN; 0030 notification/device token preferences; 0031 passkey revoke hardening. Web modules depending on these are marked blocked and no database/config change was made.

## Security review

- Authentication: sign-in uses Supabase Auth password flow or `auth-login`; role discovery reads current profile and non-revoked role assignments. `pickRole` applies the mobile precedence. Route lists are presentation only. The API uses the signed-in bearer token; 401 can refresh and retry. Session tokens persist in localStorage (XSS exposure). References: `web/app.js:9-15`.
- Role/navigation: client default-denies routes not allowed by role. This is not authorization. Data/mutations use RLS-backed PostgREST, server RPCs, or Edge Functions. Do not treat hidden navigation as protection. References: `web/app.js:7-8,14,23-24`; authoritative route map `mobile-app/src/navigation/config.ts:4-7`.
- Schedule: Master route is absent; Employee query filters by own profile; managers call `rpc_schedule_month` and cell updates call `rpc_set_schedule_cell`, whose deployed migration 0015/0016 records describe server authorization. Browser filters are not a boundary. OFF feature is unavailable until migration 0020 is approved/applied. References: `web/app.js:37-39,64`; client OFF write gate is tested but is not a security boundary. `database/supabase/migrations/20261113000015_schedule_authorization.sql`; `...00016_schedule_cell_edit_and_month_view.sql`.
- Attendance: the browser sends precheck, WebAuthn challenge/assertion, GPS coordinates, accuracy and idempotency key to existing attendance Edge Function. The server must remain authoritative. OFF-day check-in denial cannot be asserted because 0020 is unapplied and Edge/passkey runtime is unverified. The local migration 0020 returns code `DAY_OFF`, which conflicts with the requested `OFF_DAY` result; approval is needed to resolve/fix the backend contract. References: `web/app.js:42,60-61`; `database/supabase/functions/attendance-api/index.ts`.
- Invitations and organization creation: web calls existing Edge/RPC contracts; no client privilege is embedded. Scope must be enforced in server endpoints. References: `web/app.js:52-53`; `database/supabase/functions/invite-user/index.ts`; migration 0006 create RPCs.
- Reports: uses attendance report RPC, with UI filters and RLS-scoped option lists; does not rely on hidden routes for data authorization. CSV escapes spreadsheet formula prefixes. References: `web/app.js:41,62`; `web/core.mjs:5-9`.
- Justifications: UI is blocked because 0021 is not deployed. Static review of the local-only SQL shows server authorization helpers prevent self-decision and check reviewer scope (`20261116000021_excuses_workflow.sql`, `excuse_can_decide` / `excuse_can_escalate`), but `rpc_decide_excuse` allows null note for rejected decisions at lines 144–157 and `rpc_escalate_excuse` allows null note at lines 159–170. This fails the required server-side comment rule. Do not enable this workflow until approved backend correction/deployment and tests.
- Upload: browser uses existing schedule Edge Function and client checks file size/type. Server must enforce size, parse/validate, scope, conflict handling and atomic write. References: `web/app.js:49,63,65`; `database/supabase/functions/schedule-import/index.ts`.
- Profile: self-update RPC; profile read filters auth user ID. References: `web/app.js:44,62`; migration 0018.
- No service-role credential was added. `web/config.js` contains only project URL and public publishable/anon key. CSP was added to hosting `_headers`, with invite/reset token pages no-store and no-referrer. Hosting header behavior is not verified in a browser/server. References: `web/config.js`, `web/_headers`, `web/link.js`.

## Testing and status

Local web unit tests, JS syntax checks and static build run in phase 2; mobile Jest is run against supplied dependency cache. Web typecheck is not configured (plain JS). The local sandbox refuses the HTTP server bind, and there is no browser automation or signed-in test account; browser/responsive/RPC/RLS tests are blocked, not passed. Exact latest outputs are in `reports/WEB_IMPLEMENTATION_LOG.md`.

## Remaining blockers

1. Approval and deployment/verification of backend migrations/features 0020–0031 as needed; no such operation was performed.
2. Approval to fix server-side justification comment requirement and verify its authorization tests before enabling the screen.
3. Configured/verified attendance WebAuthn RP/origins and real browser/device test.
4. Live role-scoped accounts and browser test runner/permissions for RLS and responsive/RTL verification.
5. Feature parity for edit/suspend, policy editing, richer reporting exports, PIN, notification preferences/push, full translations and invite acceptance in browser.

No production deployment or push performed.
