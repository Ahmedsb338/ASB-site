# ASB Workforce Web Frontend Upgrade — Implementation and QA Report

Date: 2026-12-07. Worktree: `ASB-WORKFORCE-FINAL`. Overall: **CONDITIONAL PASS**.

The web frontend audit is in [WEB_FRONTEND_UPGRADE_AUDIT.md](WEB_FRONTEND_UPGRADE_AUDIT.md). This implementation did not change backend contracts. Work is local-only and remains incomplete where the deployed backend contract or a browser/runtime test is required.

## Implemented

- Added a real browser invitation acceptance form using the existing mobile-used `accept-invitation` Edge Function contract. The original mobile deep-link handoff remains available. The web continuation takes the single-use token into app memory and removes it from browser history.
- Wired the password reset form to the existing `reset-password` Edge Function, validating token length/format and password limits before submission. The reset bridge preserves its mobile handoff and adds web continuation.
- Wired report filters to the existing attendance report RPC. Date values are calendar-validated, reversed ranges are rejected, optional staff/area/store filters are serialized, and unknown/RLS-invisible staff returns an empty result rather than a malformed UUID request. CSV export remains formula-escaped.
- Removed the duplicate schedule upload preview binder. Preview, cancel and confirm now prevent duplicate submissions, show request errors, refresh upload history after success, and retain visible success feedback.
- Added compatibility handling for the two local OFF representations (`leave_status='OFF'` and `is_off=true`) on employee schedule reads. The newer field is tried first; fallback occurs only when PostgREST reports that field missing. Both `DAY_OFF` and `OFF_DAY` precheck responses display as an OFF-day message. OFF writes remain disabled pending deployed-contract verification.
- Used stored Arabic area/store names in existing list/filter choices where the schema has `name_ar`; translated the new flows and touched status/field labels. Improved focus-visible styling, 44px control targets, mobile overflow containment, schedule scrolling, dialog sizing, and RTL alignment.
- Added user-visible error feedback for invitation list-data/action failures and store-create option loading. Failed report option queries now surface as errors rather than empty filters.

No new package or dependency was added. No backend endpoint/RPC name was invented. The application still uses the existing direct Supabase client contracts and localStorage session design.

## Screens reviewed

Login; password-reset bridge/form; invitation bridge/form; dashboard; areas; stores; employees; schedule; schedule upload/history; attendance; justifications; reports; invitations; profile; settings; attendance policy; passkeys/PIN; notifications. Role navigation is in `web/app.js`; it remains a presentation rule only. The complete existing route/role and backend findings are in the audit report and prior `documentation/WEB_ARCHITECTURE_AUDIT.md` / `reports/WEB_PHASE2_FINAL_REPORT.md`.

## Verification

| Check | Result | Evidence |
|---|---|---|
| Web unit tests | **PASS** | `cd web && npm test` — 6 tests passed, 0 failed. |
| Web JavaScript syntax | **PASS** | `cd web && node --check app.js && node --check core.mjs && node --check link.js && node --check build.mjs` — exit 0. |
| Web production build | **PASS** | `cd web && npm run build` — emitted `web/dist`. |
| Diff whitespace check | **PASS** | `git diff --check` — exit 0. |
| Web TypeScript / lint | **NOT CONFIGURED** | Web is plain JavaScript; no web TypeScript or lint script exists. |
| Mobile Jest | **CONDITIONAL / BASELINE FAILURES** | `cd mobile-app && npm test -- --runInBand --silent` — 20 suites passed, 6 failed; 160 tests passed, 15 failed (175 total). Failures include existing source/test contract drift in user admin, phase 4 frontend, justification review, Add User entry points and OFF day, plus missing `@babel/runtime/helpers/interopRequireDefault` for an Edge handler test. No mobile source was changed. |
| Mobile TypeScript | **BLOCKED BY EXISTING ERRORS** | `cd mobile-app && npm run typecheck` — exit 2, 38 TypeScript errors, including missing justification localization keys, missing `OFF_CODE`, and missing `react-dom/client` types. No mobile source was changed. |
| Browser/responsive/Arabic RTL | **BLOCKED** | No browser automation/runtime is configured or exposed in this workspace. Static CSS/build does not verify rendered layout. |
| Auth, Supabase/RLS, role-scope, attendance/OFF, justification end-to-end | **BLOCKED / UNVERIFIED** | No live test accounts or current deployed backend metadata/runtime evidence. No production requests or writes were made. |

No authorization test is claimed as passed. Existing web unit tests verify role route visibility, OFF helper recognition/write gate, CSV escaping and report-filter validation/serialization; they do not verify server-side authorization.

## Security findings and remaining blockers

- Access and refresh tokens remain in `localStorage` in `web/app.js`. Same-origin injected script can read them. Resolving this requires an approved trusted same-origin BFF/session architecture with HttpOnly cookies, refresh handling, and CSRF/origin protection. This static frontend cannot set HttpOnly cookies. No architecture/backend change was made.
- Role and route checks remain presentation only. Store/area scope, self-action prevention, schedule visibility, attendance roles, upload authorization and report scope depend on deployed RLS/RPC/Edge enforcement. Those definitions were not verified in this phase.
- OFF local source has conflicting generations: one returns `DAY_OFF`; a later prepared migration returns `OFF_DAY` and changes the schema representation. Mobile currently localizes `DAY_OFF`; web handles either result for display but has not been tested against deployed code. Server check-in prevention and the actual result code are **UNVERIFIED**.
- The web justification page remains blocked. The repository has older `rpc_decide_excuse`/`rpc_escalate_excuse` local definitions and later prepared `rpc_review_justification`/`rpc_escalate_justification` definitions. Neither establishes deployment. Do not enable the workflow until deployed comments, role scopes, Master read-only access and self-action rules are verified.
- Area/store edit and user status changes, XLSX/PDF reporting, PIN, notification preferences/push and passkey revocation remain missing or backend-contract blocked. These were not simulated with fake data/actions.
- Responsive desktop/mobile and full Arabic/RTL visual verification remain outstanding. Newly touched strings are translated; the entire legacy UI is not yet fully localized.

Required next evidence before enabling gated workflows: current read-only migration/function/policy metadata for expected project `ksxyvuxjnrmyyigwdbdh`; verified deployed function versions and configuration; isolated role accounts; and approved, non-production integration tests for cross-scope access, self-actions, required comments, OFF-day rejection/result code, and attendance WebAuthn/GPS.

## Files changed

Modified:

- `web/app.js` — web invitation/reset actions, report filter handling, upload handler cleanup and UX/localization changes.
- `web/app.css` — keyboard focus, touch targets, RTL and small-screen guardrails.
- `web/core.mjs` — report filter validation and support for both local OFF object shapes.
- `web/core.test.mjs` — report query tests and OFF representation case.
- `web/link.js` — web continuation link alongside existing mobile deep link.
- `web/accept-invite/index.html` — web continuation action.
- `web/reset-password/index.html` — web continuation action.

Created:

- `documentation/WEB_FRONTEND_UPGRADE_AUDIT.md` — audit/baseline.
- This implementation and QA report.

The build generated ignored local output under `web/dist`. No package files changed. No mobile, SQL/migration, RLS, Edge Function, environment, Supabase, EAS, Cloudflare production, or Git remote files/resources were modified. There was no deploy, push or commit.

## Run locally

```sh
cd web
npm test
npm run build
npm run dev
```

Open `http://localhost:4173` when local port binding is available. Public configuration is documented in `web/.env.example`; never add a service-role key to browser configuration.
