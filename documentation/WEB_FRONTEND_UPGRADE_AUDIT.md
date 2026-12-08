# ASB Workforce Web Frontend Upgrade — Audit and Baseline

Audit date: 2026-12-07. The current target is `ASB-WORKFORCE-FINAL`, baseline commit `a37692b`. This audit is based on repository source and documented deployment evidence. No live Supabase reads or writes were performed. Local migrations and historical reports are not treated as current deployed backend proof.

## Architecture

- The web application is a dependency-free JavaScript single-page app. `web/index.html` is the entry point; `web/app.js` owns auth, local view routing, Supabase calls, page renderers and event handlers; `web/core.mjs` has pure helpers; `web/app.css` provides the layout and styling; `web/build.mjs` emits static files to `web/dist`.
- The mobile application is Expo Router / React Native / TypeScript in `mobile-app/`. It has its own screens, localization, backend client and Jest setup. Keep web changes isolated from mobile.
- `web/package.json` configures Node tests, a static build and Python's development server. It does not configure web TypeScript, lint, integration tests or browser automation.
- Web requests use the public Supabase URL/key and signed-in bearer token against Auth REST, PostgREST, RPC and Edge Function endpoints. No service-role key belongs in the browser. Authentication persists access and refresh tokens in `localStorage`; boot checks expiry, refreshes, and retries one 401.
- Role assignment is read from profile/role tables and resolved using `pickRole`; local route lists control visibility only. RLS, RPC and Edge Function checks must be authoritative.

## Screen inventory and status

| Screen | Existing behavior | Gaps observed in source |
|---|---|---|
| Login | Staff/store ID or email and password; forgot-password request; EN/AR switch | Browser session is localStorage-backed and susceptible to same-origin XSS token access. Runtime auth not exercised. |
| Password reset | Static reset page exists; SPA renders token/password inputs | Reset form has no submit handler; existing `reset-password` Edge Function is not called by the web form. |
| Invitation acceptance | Static bridge currently offers mobile app/deep-link code handoff | Web SPA form and `accept-invitation` call are absent, despite mobile using that existing endpoint. |
| Dashboard | Summary RPC for managers; employee self attendance/schedule queries | Real calls exist; no live-role/runtime verification. |
| Areas / Stores | RLS-backed lists and create RPCs | Edit/suspend controls absent; expanded administration relies on local-only migration 0025. |
| Employees | Scoped directory query and loaded-row search; invite action | Search is limited to up to 250 fetched records; no pagination; status changes require local-only 0024. |
| Schedule | Employee own monthly entries; manager month RPC, cell edit, month navigation | Server scope not live-tested. Wide month grid needs touch-friendly horizontal scrolling on narrow screens. OFF writes gated pending migration 0020. |
| Schedule upload | Excel size/type check, Edge preview/confirm/cancel and history | `preview-upload` handler is assigned in both `bindUpload` and `bindActions`; errors/confirmation behavior differ. |
| Attendance | Own event history; precheck, GPS, WebAuthn challenge/assertion and submit through `attendance-api` | Existing browser flow not runtime-tested; RP/origin configuration, deployed authorization, OFF blocking/result contract remain unverified. |
| Justifications | Explanatory blocked page | Migration 0021 is local-only/unverified deployed; local SQL lacks server-side required-comment enforcement. Keep blocked. |
| Reports | Attendance report RPC and CSV export with date, staff, area, store controls | Form has no submit binding. No XLSX/PDF export. |
| Invitations | List RPC; create/reissue/revoke via `invite-user` | Existing server is intended authority; live scopes/email delivery not verified. |
| Profile | Reads and updates own display name/phone through RPC | Not browser tested. |
| Settings / policy | Language/security links; read-only shift and attendance policy view | Sparse settings; policy editing not implemented. |
| Security | Passkey list/enrollment | RP config unverified; revocation and PIN rely on local-only 0031/0029. |
| Notifications | Explicit blocked notice | Preferences/device tokens rely on local-only migration 0030. |

## Existing role visibility

The client route table (`web/app.js:7-8`) omits schedule for Master/HR; gives Area Manager stores, employees, schedule, excuses, reports, invitations; Store Manager employee/schedule/upload/attendance/excuses/report/invitation; and Employee dashboard/schedule/attendance/excuses/profile/settings/security/notifications. This is presentation behavior, not authorization. The report RPC, schedule RPCs, invitation Edge Function and table RLS must enforce scope. Cross-store, cross-area, self-approval and schedule isolation have not been verified against current deployed backend in this phase.

## Supabase contracts referenced by web source

Auth REST sign-in/refresh/logout/user; `auth-login`; `request-password-reset`; `rpc_dashboard_summary`; `rpc_my_store`; `rpc_schedule_month`; `rpc_set_schedule_cell`; `rpc_attendance_report`; `rpc_list_invitations`; `rpc_create_area`; `rpc_create_store`; `rpc_update_my_profile`; `rpc_my_passkeys`; `attendance-api`; `schedule-import`; and `invite-user`.

Historical/local-only or unverified blockers from existing deployment records include `20261116000019_dashboard_segments.sql`, `20261116000020_off_shift.sql`, `20261116000021_excuses_workflow.sql`, `20261116000022_report_excuses.sql`, `20261116000023_passkey_login.sql`, `20261116000024_user_status.sql`, `20261117000025_area_branch_admin.sql`, `20261118000020_user_deactivation_remediation.sql`, `20261118000021_off_day_schedule_status.sql`, `20261118000022_justification_review_escalation.sql`, and `20261118000029_pin_security.sql`, `20261118000030_notification_prefs_device_tokens.sql`, `20261118000031_passkey_revoke_hardening.sql`. Check each full filename and header; numeric suffixes repeat across timestamped sequences. Current deployed metadata could not be retrieved in Phase 3.1; these files do not prove deployment.

The local OFF contract has diverged across prepared files: `database/supabase/migrations/20261116000020_off_shift.sql` stores OFF in `leave_status` and returns `DAY_OFF`; later `database/supabase/migrations/20261118000021_off_day_schedule_status.sql` introduces `is_off` and returns `OFF_DAY`, with its header explicitly marked prepared locally / not applied. Mobile localization currently maps `DAY_OFF`. Web now attempts to read `is_off` and falls back to the older column only when the API specifically reports that column missing; it displays OFF as a schedule status and maps either attendance result code to an OFF-day message. This compatibility code has not been run against the deployed schema/function. Deployed behavior remains unverified. Client OFF writes remain blocked. No attendance writes or backend test calls were made.

The local justification lineage also has multiple proposals. The older `20261116000021_excuses_workflow.sql` defines `rpc_decide_excuse` / `rpc_escalate_excuse`, with missing-comment enforcement gaps described in prior reports. The later `20261118000022_justification_review_escalation.sql` proposes `rpc_review_justification` / `rpc_escalate_justification` and explicitly rejects blank/whitespace rejection comments and escalation explanations in local source. Its header says prepared locally / not applied. Neither local proposal establishes the deployed contract.

## Security and UX findings

- `web/app.js:4,9-15` stores access/refresh tokens in localStorage and uses user bearer tokens in direct API calls. This allows same-origin injected JavaScript to steal tokens. An HttpOnly-cookie session would require a trusted same-origin BFF/server to perform token exchange and refresh, plus CSRF/origin handling; a static client cannot set HttpOnly cookies itself. No remediation is implemented in this phase.
- Route hiding is client-only; server RLS/RPC/Edge enforcement remains essential. Do not interpret route omissions as authorization.
- The reset and invitation landing pages are mobile bridges, though mobile has actual acceptance logic. Adding a web flow can reuse the existing `accept-invitation` Edge contract without changing backend.
- `web/app.js:41` creates report filters, but no submit handler serializes them. `web/app.js:62` has an export handler only for the currently rendered report table.
- `web/app.js:63-64` each bind upload preview. Duplicate registration can cause conflicting behavior.
- `web/app.js:54` has an empty `bindUserActions`. Organization editing/status mutation and some admin controls are absent or backend-blocked.
- Translation dictionaries cover only common labels. Literal English remains in many views; root `dir=rtl` and a small set of mirrored CSS rules do not establish full RTL correctness. Existing responsive layouts include mobile navigation and scroll wrappers; there is no browser verification.

## Implementation sequence

1. Fix incomplete browser flows only where repository contains the matching Edge/RPC contract: password reset, invitation acceptance, report filter submission; remove duplicate upload binding and surface request errors.
2. Improve shared visual primitives, form/dialog focus and narrow-screen behavior without changing page/module responsibilities or backend data rules.
3. Extend translations for new and commonly used UI text; preserve root RTL direction and use direction-aware CSS.
4. Improve existing supported report, invitation, organization-create, profile, schedule-upload and attendance interactions; server remains authoritative.
5. Keep unverified justification/OFF/PIN/notification/revocation features blocked. Record the exact backend evidence needed; do not invent contracts.
6. Run configured web tests, syntax checks and production build; run existing mobile Jest and typecheck. Separate static verification from browser/RLS/live backend results.

## QA plan

- Web: `cd web && npm test`, `node --check app.js`, `node --check core.mjs`, `node --check link.js`, `node --check build.mjs`, `npm run build`.
- Mobile: `cd mobile-app && npm test -- --runInBand`, `npm run typecheck` if dependencies are installed.
- Browser/responsive/RTL: run only if a browser runtime is available. Check desktop/tablet/mobile widths, focus order, dialogs, schedule scrolling, EN/AR and RTL mirroring.
- Backend authorization: requires isolated test users per role and current deployed contract evidence. Do not write to production. Tests for cross-store/area access, self-action, OFF check-in, and comment enforcement remain blocked absent an authorized isolated environment.

No project change had been made at the time this audit report was written. Implementation changes will remain in web frontend/documentation files only.
