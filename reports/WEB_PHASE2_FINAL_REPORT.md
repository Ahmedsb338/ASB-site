# ASB Workforce Web — Phase 2 verification report

Date: 2026-12-05. Workspace remains local; no deployment, push, backend mutation, production configuration or mobile source edit was performed.

## Change audit

The supplied workspace has no Git metadata, so an authoritative base-to-head patch cannot be generated. The implementation records and final working tree show the following file-level changes:

**Created:** `web/app.css`, `web/app.js`, `web/build.mjs`, `web/package.json`, `web/config.js`, `web/.env.example`, `web/.gitignore`, `web/core.mjs`, `web/core.test.mjs`, `web/link.js`, `documentation/WEB_ARCHITECTURE_AUDIT.md`, `reports/WEB_IMPLEMENTATION_LOG.md`, `reports/WEB_PHASE2_FINAL_REPORT.md`.

**Modified:** `README.md`, `web/index.html`, `web/accept-invite/index.html`, `web/reset-password/index.html`, `web/_headers`. `web/package.json` and `web/build.mjs` were authored as web files and subsequently extended with the test script and `link.js` build copy.

**Deleted:** no files are deleted in the final workspace. During the initial implementation, `web/index.html` was deleted temporarily and recreated as the SPA entry point. The net result replaces the original bilingual static splash HTML with the application shell. Invite and password deep-link pages remain present and were changed to load an external `link.js` file.

Generated `web/dist/` output is ignored build output, not source. The mobile source is unchanged: all edits were limited to `web/`, `README.md`, the audit and implementation reports. No source-control metadata was available for an independent hash/diff comparison.

The web-source scan found no service-role key or privileged credential. `web/config.js` and `.env.example` contain only the Supabase URL and public publishable/anon key. No credentials were printed or used for remote access.

## Security findings

1. **High — browser session token exposure.** Access/refresh tokens are persisted in `localStorage`, accessible to same-origin script injection. `web/app.js:9-15`. Recommend a future security design review of session persistence and stronger XSS controls; this implementation does not claim localStorage is equivalent to mobile secure storage.
2. **High — justification backend comments are optional.** The local-only SQL checks note length only when a note is present, so rejected decisions and escalations can be submitted without comments: `database/supabase/migrations/20261116000021_excuses_workflow.sql:144-170`. Server helpers perform reviewer-scope and self-decision checks, but this does not satisfy required-comment policy. Migration is not applied; web justification screen stays blocked. Backend correction needs explicit approval.
3. **High — OFF status contract mismatch and deployment gap.** Migration 0020 is recorded as unapplied; its local attendance evaluator returns `DAY_OFF` (`database/supabase/migrations/20261116000020_off_shift.sql:8-10,53`) while the requirement specifies `OFF_DAY`. Web check-in denial for OFF is therefore unverified. OFF schedule writes are blocked in the web client until the backend contract is approved, but this is not an authorization boundary.
4. **Medium — authorization cannot be proven live.** UI role filtering is presentation only (`web/app.js:7-8,23-24`). Store/area scope, invitation, schedule, report, profile, attendance and upload operations rely on RLS/RPC/Edge enforcement (`web/app.js:9-10,14,37-44,52-64`). No live requests or cross-scope tests were made. The deployed migration/function records indicate server guards, but runtime behavior remains unverified.
5. **Medium — hosting headers need validation.** CSP, no-store/no-referrer for token pages, content type, referrer and permissions headers are declared in `web/_headers:1-17`; hosting interpretation was not tested. Inline style allowance remains for existing generated markup.
6. **Passkey/attendance configuration is unverified.** Browser code submits authenticated WebAuthn and geolocation details to existing `attendance-api` (`web/app.js:60-61`); project report says passkey runtime/configuration is unverified. The server endpoint must enforce authorization and OFF rules; no browser/device tests were possible.
7. **File and export safeguards.** Schedule upload has client type/size checks (`web/app.js:49,63`); server-side auth, scope, validation and atomic behavior must remain authoritative. CSV formula prefixes are escaped (`web/core.mjs:6-9`). Neither workflow was tested against the live backend.
8. **No service-role credential or remote resource changes.** Browser configuration is public-key-only; no SQL, RLS, migration, production, EAS or mobile file changes were made.

## Test results

Full outputs are recorded in `reports/WEB_IMPLEMENTATION_LOG.md`.

| Check | Result | Evidence |
|---|---|---|
| Web unit tests | PASS | `npm test`: 4/4 |
| Web JS syntax | PASS | `node --check app.js core.mjs link.js build.mjs`: all zero exit |
| Web production build | PASS | `npm run build`: static output in `web/dist/` |
| Mobile tests | PASS | Jest: 19/19 suites, 128/128 tests, using supplied dependency cache |
| Mobile TypeScript check | BLOCKED | Missing `jest` type definitions and `expo/tsconfig.base` |
| Local web server | BLOCKED | Sandbox denied Python bind to port 4173 |
| Browser/responsive/RTL checks | BLOCKED | No browser runtime could be started |
| Role/RLS/backend/OFF integration tests | BLOCKED | No authenticated scoped test accounts; no remote calls made |
| Web TypeScript check | NOT CONFIGURED | Web client is plain JavaScript |

## Feature matrix

See the full per-feature, per-role matrix in [WEB_ARCHITECTURE_AUDIT.md](../documentation/WEB_ARCHITECTURE_AUDIT.md#mobile-to-web-compatibility-matrix). No feature is marked complete solely because a route exists. The web is still a partial implementation; unresolved items include browser attendance proof, OFF semantics, justifications, user suspension, organization edit/suspension, policy editing, richer reports, PIN, notification preferences/push, acceptance flow parity and full Arabic copy/layout validation.

## Local run

```sh
cd web
npm test
npm run build
npm run dev
```

Open `http://localhost:4173` when the host permits local binding. To configure a different Supabase project, copy `web/.env.example` to `web/.env` and set only a public URL and anon/publishable key. Never add service-role credentials to browser config. `npm run build` emits static files into `web/dist/`.

## Approval-gated blockers

No backend or production changes have been made. Approval is needed before applying/deploying required migrations or functions. Specifically, resolve the OFF result code contract; correct server-side required justification comments and execute scope/self-approval authorization tests; apply only the approved backend contracts for OFF, justification, user status, admin extensions, PIN, notification preferences and passkey revocation. After that, test against authenticated role-specific accounts and browser/device contexts before any production decision.
