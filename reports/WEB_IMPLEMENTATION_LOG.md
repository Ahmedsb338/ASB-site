# Web implementation log

## 2026-12-04 — Initial web implementation

- Audited mobile route/role map, available migrations, RPCs, Edge Functions, localization and existing test sources.
- Replaced the static splash-only web entry with the workforce SPA, preserving invite/reset link routes.
- Added responsive shell, English/Arabic UI, authentication, dashboard, scoped lists, schedule, uploads, attendance, reports/CSV, invitations, profile, passkey list/enrollment and blocked notices for unsupported modules.
- No mobile source, schema, RLS, production, EAS or deployment changes made.

## 2026-12-05 — Phase 2 verification and completion

- Added `web/core.mjs` and Node tests for mobile role precedence, route presentation rules, OFF classification, and formula-safe CSV escaping.
- Corrected employee dashboard to use personal store/attendance/schedule reads rather than the management-only dashboard RPC.
- Corrected profile form to preserve and send its editable phone value.
- Constrained report screen to the applied attendance report contract; the unapproved justification report RPC is not exposed.
- Kept justification, OFF-specific behavior (write guard added; local migration response `DAY_OFF` conflicts with requested `OFF_DAY`), user suspension, organization edit/suspension extensions, PIN and notification preferences blocked where their migrations are documented as unapplied.
- Replaced inline invite/reset-page scripts with `web/link.js`, removed Google Fonts import, and added CSP/security response headers in `web/_headers` (hosting behavior remains unverified).
- Security review found client route restrictions are presentation only; API authorization must remain RLS/RPC/Edge enforced. Session tokens remain in localStorage. Local justification SQL permits missing rejection/escalation comments; migration is unapplied and was not modified.
- Files changed/created in this phase: `web/app.js`, `web/app.css`, `web/_headers`, `web/build.mjs`, `web/accept-invite/index.html`, `web/reset-password/index.html`, `web/core.mjs`, `web/core.test.mjs`, `web/link.js`, `documentation/WEB_ARCHITECTURE_AUDIT.md`, `reports/WEB_IMPLEMENTATION_LOG.md`. `web/dist/` is generated build output and ignored. The original `web/index.html` was transiently deleted and recreated during the initial implementation; final state is a SPA and no file is currently deleted. Original mobile source is unchanged.
- No remote Supabase calls, browser tests, deployment, push or production changes were performed.

## Phase 2 validation record

Commands executed from `web/`:

- `npm test` — PASS, 4 tests / 4 passed, 0 failed.
- `node --check app.js`, `node --check core.mjs`, `node --check link.js`, `node --check build.mjs` — PASS (all exit 0).
- `npm run build` — PASS; output: `Static web build created at .../web/dist`.
- `npm run dev` — BLOCKED by sandbox: Python raised `PermissionError: [Errno 1] Operation not permitted` while binding port 4173.

Commands executed from `mobile-app/`:

- `NODE_PATH=/Users/t-box/Downloads/ASB-WORKFORCE-complete/mobile-app/node_modules /Users/t-box/Downloads/ASB-WORKFORCE-complete/mobile-app/node_modules/.bin/jest --runInBand` — PASS, 19 suites / 128 tests passed.
- `/Users/t-box/Downloads/ASB-WORKFORCE-complete/mobile-app/node_modules/.bin/tsc --noEmit` — BLOCKED, missing `jest` type definitions and `expo/tsconfig.base` in the selected snapshot.

Not run: browser automation, visual desktop/mobile checks, signed-in role/RLS tests, live backend/Edge tests, OFF-day check-in integration tests, RTL browser checks. No local server could bind and no scoped test accounts were supplied. These are not reported as passing.
