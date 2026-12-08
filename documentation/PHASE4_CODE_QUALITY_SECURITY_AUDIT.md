# ASB Workforce Phase 4 Code Quality & Security Audit

**Audit date:** 2026-12-07
**Overall verdict:** **CONDITIONAL PASS** for a source-level audit; **BLOCKED** for deployed authorization and runtime security verification.
**Scope:** Read-only inspection of the current working tree. No tests or builds were run in this phase. No deployed Supabase access was attempted.

## 1. Executive verdict

The current frontend has meaningful protections: the public Supabase key is used as an anonymous API key, signed-in requests use the user access token, request errors are mostly surfaced, user-visible HTML values are commonly escaped, CSV cells are protected against common spreadsheet formulas, and current justification/OFF mutations are intentionally gated. These facts do not establish backend authorization or deployed behavior.

The principal confirmed design risk is that access and refresh tokens are persisted in `localStorage`, making them readable by any script executing in the same origin. There are also source-level HTML construction paths where API-returned numeric/count fields and identifiers are interpolated without context escaping. A separate invitation/reset bridge leaves the original token-bearing URL in browser history when the user continues to the web application. These require focused frontend/hosting verification and fixes in a later authorized phase.

Role checks in the browser control route visibility only. Cross-store, cross-area, schedule, attendance, invite, profile, report, upload, passkey, and justification enforcement must be verified at the deployed RLS/RPC/Edge Function layer. That verification is **UNVERIFIED** here. No production or unauthorized tests were performed.

## 2. Baseline

- **Repository:** `~/Downloads/ASB-WORKFORCE-FINAL`
- **Branch:** `main`
- **Commit:** `a37692b7cea20098ba8956fb25f5fbd0f19a0b65`
- **Starting working tree:** modified `web/accept-invite/index.html`, `web/app.css`, `web/app.js`, `web/core.mjs`, `web/core.test.mjs`, `web/link.js`, `web/reset-password/index.html`; untracked `documentation/WEB_FRONTEND_UPGRADE_AUDIT.md` and `documentation/WEB_FRONTEND_UPGRADE_IMPLEMENTATION.md`.
- These pre-existing changes were preserved. This report is the sole file created by this audit.
- **No test/build commands were run in this phase.** Existing scripts: `web/package.json:5-9` offers `build`, `dev`, `test`; web has no configured TypeScript check, lint, integration test, or browser runner. `mobile-app/package.json:31-37` offers Jest and `tsc --noEmit`; mobile was not inspected beyond scripts and was not modified or tested.
- Current `web/core.test.mjs` contains focused unit tests for role selection/route visibility, OFF helper behavior/write gate, CSV formula escaping, report filters, URL token extraction/cleanup, and error token redaction. These are helper-level tests, not browser or backend authorization tests.
- The existing upgrade implementation report (`documentation/WEB_FRONTEND_UPGRADE_IMPLEMENTATION.md:23-37`) records prior test/build results, including web test/build passes and mobile baseline failures. They are **HISTORICAL EVIDENCE**, not checks run for this audit and not evidence of current runtime or deployed backend behavior.

### Existing documentation drift

The pre-existing `documentation/WEB_FRONTEND_UPGRADE_AUDIT.md` describes an earlier source state in several places: it says reset and invitation forms are absent (`:17-19`), report submission is not wired (`:27,53`), upload preview has duplicate binders (`:24,54`), and `bindUserActions` is empty (`:55`). Current source contains reset/invitation handlers, report submit handling, one upload preview binder, and an empty `bindUserActions` function that is still called; see `web/app.js:20-25, 81, 90-106`. The implementation report describes the newer flows (`documentation/WEB_FRONTEND_UPGRADE_IMPLEMENTATION.md:9-15`). Treat the older audit’s statements as historical, not current facts.

## 3. Code quality findings

| Severity | Finding and evidence | Status |
|---|---|---|
| Medium | `web/app.js:1-113` combines routing, auth/session lifecycle, API transport, role display, all page renderers, localization, forms, exports, uploads, attendance, WebAuthn and event binding. Many functions are compressed into single long lines. This makes review, targeted tests, and safe changes harder. | CONFIRMED SOURCE FINDING |
| Medium | Event binding is repeated after shell render and page render: `web/app.js:27, 90`. Assigning `onclick` replaces a prior property handler rather than stacking listeners, so this is redundant rebinding, not proven duplicate execution. Async event handlers and dynamic page replacement still make lifecycle/race behavior difficult to reason about. | CONFIRMED redundancy; runtime impact unverified |
| Low | `bindUserActions()` is empty (`web/app.js:81`) but called on every page bind (`:90`). Old justification handlers remain (`:90,107-108`) while `excusesPage()` presents a blocked notice (`:45`). Dead/legacy paths can mislead future maintainers and should only be removed after checking intended feature ownership. | CONFIRMED SOURCE FINDING |
| Medium | `loadPage()` / route rendering can race when users rapidly navigate or change filters/month/store; no request cancellation or stale-result guard is apparent in the page load and event paths (`web/app.js:27, 33, 42-47, 90, 110`). An older response may render after a newer navigation. No browser test was run. | POTENTIAL RACE; runtime unverified |
| Medium | Refresh is not serialized (`web/app.js:11-14`). Multiple simultaneous 401 responses can refresh the same rotating refresh token concurrently. A failed refresh clears local session; depending on backend token rotation, another request can invalidate a newly saved token. No refresh-concurrency test exists. | POTENTIAL RACE; backend/runtime unverified |
| Medium | Upload preview validates filename extension and a 1 MiB client-side size limit (`web/app.js:91-100`) but does not inspect workbook MIME/container structure in the browser. Client validation is bypassable; deployed `schedule-import` must validate actual bytes, size, parsing, store scope and confirmation ownership. | Client limitation confirmed; server controls unverified |
| Low | The web package has only helper unit tests and no configured lint, typecheck, DOM, browser, accessibility, integration, or role-scope test commands (`web/package.json:5-9`). | CONFIRMED CONFIGURATION GAP |
| Low | Full accessibility and RTL behavior cannot be established from the current tests. Dialog code creates a dialog without consistently setting focus, trapping focus, handling Escape, or restoring focus (`web/app.js:55,109`). Direction-sensitive arrows and the wide schedule table need browser inspection. | SOURCE REVIEW; visual/runtime status unverified |
| Informational | The current i18n dictionaries are embedded in `web/app.js:4-5`; many page labels and validation messages are still literal English (`:42-57,67-72,87-89`). This increases translation inconsistency risk. | CONFIRMED SOURCE FINDING |

## 4. Security findings

Severity uses Critical / High / Medium / Low / Informational. “Confirmed” means the code path is directly present; it does not imply that an exploit was executed.

### 4.1 Confirmed source-level risks

| Severity | Finding | Evidence and limits |
|---|---|---|
| High | **Session tokens are accessible to same-origin JavaScript.** The complete session object, including access and refresh tokens, is serialized to `localStorage`. | `web/app.js:13-17` stores/restores the session; `:11` uses its bearer token. Any successful same-origin script injection or compromised dependency can read it. This is an architectural exposure, not proof that an XSS exploit exists. A secure HttpOnly-cookie design requires a trusted server-side/BFF component to exchange and refresh tokens and CSRF/origin protections; a static SPA cannot set HttpOnly cookies. No such change is proposed or implemented here. |
| Medium | **Token-bearing bridge URL can remain in history.** `web/link.js` reads a `token` query and generates the web continuation URL (`:2-3,14-17`). The user’s browser opens that continuation as a new navigation. The SPA then calls `history.replaceState` for the continuation entry (`web/app.js:2`), which does not remove the earlier bridge entry. | Confirmed from navigation/history mechanics in source; actual email-client/browser history behavior varies. A still-valid single-use token may remain available through Back/history. Bridge pages already apply `no-store` and `no-referrer` headers in `_headers:10-17`, but delivery is not verified. |
| Medium | **Some API-derived values are inserted into HTML without contextual escaping.** Dashboard `stat()` interpolates label/value/icon/foot (`web/app.js:32`, callers `:34-35`); management counts come from RPC response fields. `uploadPreview()` interpolates `errors`, `warnings`, and stats from `schedule-import` response (`:112`). These values are response data and are not HTML-escaped or type-checked. | This is an exploitable sink if a backend response field can contain attacker-controlled markup; the current response schemas and deployed function behavior were not verified, so exploitability is conditional. Escape/validate values by context. |
| Low | **Backend identifiers are interpolated into HTML attribute values without attribute escaping.** Examples include `value="${s.id}"` (`web/app.js:44,54`), area/store options (`:57,65-66`), and invitation record action attributes (`:48`). | The expected identifiers are UUIDs, reducing ordinary user influence, but response integrity is not a substitute for contextual encoding. No confirmed malicious identifier source was found. |
| Low | **Same-origin referrer policy on general pages may carry a query string to same-origin resources before SPA cleanup.** General policy is `strict-origin-when-cross-origin` (`web/_headers:5-9`). The SPA removes tokens only when its module runs (`web/app.js:2`), after HTML parsing begins; `web/index.html:9` loads config before the module. | Header syntax and hosting delivery are unverified. Whether a query reaches a same-origin request depends on browser and hosting details. Token routes have specific `no-referrer` headers in `_headers:10-17`; bridge-to-root continuation still leaves the original history entry. |
| Low | **HTML construction is broad and difficult to audit.** `innerHTML` and `insertAdjacentHTML` are used for the shell, pages, dialogs and feedback (`web/app.js:19-27, 33, 55, 58, 86, 89-112`). Many data fields are escaped with `esc()` and error text is generally escaped; the raw value cases above are specific exceptions found in review. | No universal sanitizer is used. A string-by-string contextual audit is needed when templates change. No payload was executed. |

### 4.2 Protections observed in source

- `esc()` escapes `& < > " '` (`web/app.js:7`). Most names, comments, status text, report values and error messages are passed through it in the renderers (`:38-54, 58, 65-66, 86, 89, 95-104, 109`). Escaping must remain context-appropriate; HTML text escaping is not a general URL/JS/CSS encoder.
- Flow tokens are captured and sensitive parameters removed from the current URL before `boot()` renders forms (`web/core.mjs:12-39`, called at `web/app.js:2`). Error messages redact the current token (`web/app.js:20,25`; `web/core.mjs:41-46`). Helper tests exist, but no browser history/referrer test was run. The bridge history issue above remains.
- CSV export uses `csvCell()` to quote values and prefix formula-leading whitespace/`= + - @ tab CR` values (`web/core.mjs:6-10`), and export builds from rendered report cells (`web/app.js:90`). Unit coverage exists for formula escaping; actual Excel/LibreOffice behavior and report scoping are not verified.
- Client upload size/extension checks and duplicate-submit disabling are present (`web/app.js:91-104`). These are UX protections only and cannot replace server validation.
- No browser service-role credential is used by the visible API code; requests use the configured public key and the current user’s bearer token (`web/app.js:3,11`). This source review did not read `.env` files or print configuration values.

### 4.3 Authentication/session lifecycle

- Sign-in supports password Auth REST and the existing `auth-login` function (`web/app.js:15`). Profile and active role assignments are loaded after login (`:16`).
- Session is restored from localStorage at boot; near-expiry sessions are refreshed, and API 401 is retried once after refresh (`:11,13,17`). Refresh errors are swallowed and clear the local session (`:13`); UI generally returns to login on boot errors (`:17`). No expiry, refresh rotation, logout failure, or concurrent refresh test was run.
- Logout calls the Auth endpoint and clears local session even if remote logout fails (inspect `web/app.js:27`); local token removal is useful but does not prove server-side token revocation.
- Token route cleanup runs in the SPA before form rendering, but a static bridge’s previous history entry remains (`web/link.js:2,14-17`; `web/app.js:2`). Tokens are retained in module memory/form state to complete the single-use flow. They are not intentionally logged by current source; errors are redacted on reset/invitation actions (`web/app.js:20,25`).
- Do not implement HttpOnly cookies in a frontend-only cleanup. That requires an approved BFF/session architecture and backend/hosting work.

### 4.4 Authorization and privilege boundaries

`routes` and `allowed()` filter the UI (`web/app.js:9-10`); `pickRole()` chooses the first role in a fixed client-side priority (`web/core.mjs:1-3`). Neither is authorization. A caller can invoke REST/RPC/Edge Function endpoints directly with their own bearer token. The backend must check `auth.uid()`, active role membership, ownership/scope, and action rules.

Sensitive client calls observed include `rpc_create_area`, `rpc_create_store`, `rpc_schedule_month`, `rpc_set_schedule_cell`, `rpc_attendance_report`, `rpc_list_invitations`, `rpc_update_my_profile`, `rpc_my_passkeys`, and Edge Functions `attendance-api`, `schedule-import`, `invite-user`, `accept-invitation`, `reset-password` (`web/app.js:20,25,34-57,71-78,86-87,99-103`). This audit did not inspect current deployed definitions or perform live requests. Local migration files and historical deployment reports are not proof of what is deployed.

The justification UI is blocked (`web/app.js:45`), but old handler code remains (`:90,107-108`). Its client-side comment check cannot enforce rejection/escalation comments, prevent self-action, or enforce store/area scope. Any direct invocation still depends on deployed RPC/RLS enforcement. Do not enable this flow based on client code.

The schedule route is omitted for Master in the UI and shown to Area Manager, Store Manager and Employee (`web/app.js:9`). The client passes a selected store ID to `rpc_schedule_month` (`:44`) and target employee/date/code to `rpc_set_schedule_cell` (`:109`). Those caller-supplied identifiers must be constrained server-side. Employee reads add their profile-derived employee ID as a filter (`:37,43`), but filters are caller-controlled and RLS remains mandatory. No cross-scope behavior is verified.

### 4.5 API, upload, exports and WebAuthn

- `api()` concatenates fixed Supabase URL and route strings, JSON-serializes bodies, uses bearer auth, and surfaces non-OK status/message (`web/app.js:11`). User filters/IDs are URL-encoded in most direct REST filters (`:16,36-37,46`); fixed table/RPC names are source-defined. Backend validation remains required.
- `attendance-api` receives event type, challenge ID/assertion, location, accuracy and idempotency key (`web/app.js:83-87`). Client does not send employee ID; server should derive the actor/employee from authenticated identity. Challenge origin, RP ID, replay handling, role checks, OFF-day logic, and idempotency are **UNVERIFIED DEPLOYED**.
- Schedule upload uses browser-supplied store ID, file name and base64 content (`web/app.js:91-103`). Client limits are bypassable. Server must validate the true XLSX format/size, parser resource bounds, store scope, upload ownership, and confirm/cancel authorization.
- CSV formula escaping is present (`web/core.mjs:6-10`) and report filters are date-validated (`:48-66`). The report RPC’s scope and exported dataset completeness are unverified. Exports contain only rendered table cells, but those rows can only be trusted if the underlying RPC is correctly scoped.

### 4.6 Browser/hosting security

`web/_headers:5-17` declares CSP (`script-src 'self'`, no objects, no framing, constrained connects), `nosniff`, a referrer policy, permissions policy, and no-store/no-referrer rules for token pages. This is **LOCAL ONLY** evidence: the audit did not verify that the production host serves these headers. The CSP permits inline styles; there is no HSTS declaration in this file (HSTS may be configured elsewhere and is unverified). Secure transport, header delivery, MIME types and caching require host-level verification. No hosting setting was changed.

## 5. Authorization matrix

“Client restriction” below means UI presentation only. Server status is **UNVERIFIED** unless explicitly noted as local source behavior; this phase did not query deployed metadata or execute backend tests.

| Role | Client-visible restrictions observed | Sensitive server enforcement required | Evidence status |
|---|---|---|---|
| Master / Company HR | Areas, stores, employees, reports, invitations and policy routes; no schedule, attendance or justification route in `web/app.js:9`. | Must deny schedule/attendance writes and enforce company scope for admin/report/invitation endpoints; justification read-only all-record access only if supported. | UI restriction **LOCAL ONLY**; all effective deployed policy/RPC/function behavior **UNVERIFIED**. |
| Area Manager | Stores, employees, schedule, justifications (currently blocked), reports, invitations (`:9`). | Must enforce assigned-area scope on every read/write; prevent unrelated store/area access and unauthorized invitation/report actions. | UI restriction **LOCAL ONLY**; scope and role membership **UNVERIFIED**. |
| Store Manager | Employees, own schedule/upload/attendance/justifications (blocked), reports and invitations (`:9`). Schedule/report/upload requests carry store IDs in client data (`:44,46,99`). | Must bind manager to exactly the permitted store, prevent cross-store reads/writes, constrain staff/report scope, and enforce one-active-manager rules if part of backend contract. | UI restriction **LOCAL ONLY**; server ownership/scope **UNVERIFIED**. |
| Employee | Dashboard, own schedule/attendance/justifications (blocked), profile/settings/security/notifications (`:9`). Queries filter by profile/employee (`:37,43,47,49`). | Must enforce own-record access in RLS/RPC/Edge, prevent changing target IDs, and deny privileged actions/self-approval. | Self filters **LOCAL ONLY**; RLS and function enforcement **UNVERIFIED**. |

Multi-role assignment resolution uses client `pickRole()` precedence (`web/core.mjs:1-3`); whether this matches deployed active-role semantics is unverified. Client-selected role is never sufficient evidence for a security boundary.

## 6. Prioritized security test matrix

No tests in this matrix were executed during Phase 4. Use a disposable local frontend and an isolated, explicitly authorized non-production Supabase project/accounts. Never probe production or accounts outside the test scope.

| Priority / test | Preconditions | Procedure | Expected secure behavior | Existing automated coverage | Safe locally? / deployed backend required? |
|---|---|---|---|---|---|
| P0 Unauthenticated access | Fresh browser; no stored session | Open protected routes directly; call protected APIs with anon key only | UI returns to login; server rejects protected data/actions; no sensitive data returned | Route helper only, no auth integration | UI safe locally; backend assertion requires isolated deployed/test backend |
| P0 Expired/invalid session | Test account; controllable expired/invalid token fixture | Boot with expired session, then make one protected request; repeat with invalid refresh token | Refresh succeeds once or session is cleared; no stale protected page/data remains; one 401 retry maximum | None | Mock/local fetch safe; real refresh requires isolated backend |
| P0 Logout and concurrent refresh | Test account; two parallel requests returning 401 | Logout and inspect subsequent session; trigger concurrent 401s | Local tokens removed; server revocation behaves as contract; refresh rotation has no inconsistent session | None | Local mocked test; server revocation requires isolated backend |
| P0 Invitation/reset token cleanup | Valid-shaped and invalid tokens for `/accept-invite/?token=`, `?accept_invite=`, `/reset-password/?token=`, `?reset_token=` | Load link, inspect address bar/history/referrer and error UI; use Back; complete flow with test token | Sensitive params removed before SPA form render; token not leaked in errors/logs/referrer/history; intended flow receives captured token | `core.test.mjs` extraction/cleanup and redaction tests | Core unit test safe locally; browser history/referrer needs browser; actual completion needs isolated backend |
| P0 Cross-store / cross-area | Accounts in two stores and two areas, least privilege | Directly call schedule/report/upload/invitation endpoints with foreign IDs; attempt foreign records | Server rejects or returns no out-of-scope records; no mutation occurs | None | Requires isolated deployed backend; no production probing |
| P0 Self-approval/rejection | Employee with own justification plus authorized reviewer test identities | Try direct RPC decision on own record; attempt as unauthorized role | Server rejects; no state changes | Justification workflow currently blocked; none | Requires isolated deployed backend and disposable records |
| P0 Rejection/escalation comment rules | Review-capable test identities | Direct-call decision/escalation with null, empty, whitespace-only and valid comment | Server rejects empty/whitespace where required; accepts valid comment only within scope | No server test | Requires isolated deployed backend; do not call production |
| P0 OFF-day check-in and result code | Test employee assigned OFF in isolated system; current deployed contract available | Submit precheck/check-in through test Edge Function; inspect result and persisted attendance in test DB | No check-in/write; exact documented result code returned consistently (expected contract must be verified first) | OFF helper only; it is not backend behavior | Requires isolated deployed backend; never execute against production |
| P1 XSS in data and errors | Local mocked API fixtures | Supply markup/script payloads in names, labels, comments, stats/count fields, upload errors, API error messages and identifiers; inspect DOM and trigger no network | Payload renders as text; no script/attribute/URL execution; errors remain readable and do not leak secrets | No DOM/XSS tests | Safe locally with isolated fixtures; backend not required |
| P1 Invalid/oversized upload | Local UI and mock endpoint; 0-byte, renamed non-XLSX, malformed workbook, >1 MiB | Attempt preview and direct simulated confirm | UI rejects obvious invalid files; server independently rejects malformed, oversized, unauthorized files; errors visible and no partial import | No upload tests | UI checks safe locally; server checks require isolated backend |
| P1 Duplicate submissions | Delayed mock responses; double click preview/confirm/cancel, invitation, profile and attendance | Click repeatedly before response; inspect call count and final state | One logical action at a time; idempotency/server safeguards prevent duplicate side effects | No DOM tests; attendance supplies idempotency key | Local mocked test; mutation semantics need isolated backend |
| P1 CSV formula injection | Values beginning with `=`, `+`, `-`, `@`, whitespace + formula, tabs/CR, quotes | Export and open in supported spreadsheet apps in sandbox | Cells remain quoted/text and do not execute formulas; output encoding is valid | `csvCell` unit test exists | Safe locally; no backend required; spreadsheet app required for full check |
| P1 Sensitive error leakage | Mock errors containing token, bearer-like string, SQL detail, stack, PII | Exercise login/reset/invitation and protected action errors; inspect UI/console/network logs | No credentials/token/stack/SQL secret disclosed; actionable generic errors shown | Token redaction helper test only | Safe locally; deployed server error policy requires isolated test |
| P2 Role route/action attempts | Test each role with direct URL and manually invoked UI handlers | Visit hidden route and call corresponding endpoint | UI may deny navigation; server independently enforces role/scope | Helper tests cover visibility only | UI safe locally; authorization requires isolated backend |
| P2 CSP/header delivery | Local host plus authorized staging hostname | Inspect response headers, attempt harmless framing/mime/referrer checks | CSP, no-store, no-referrer, nosniff, secure transport and framing controls match intended policy | None | Local header syntax can be inspected; deployed header verification requires staging/hosting access |

## 7. Cleanup recommendations ranked by risk

1. **High — Close HTML context gaps.** Validate RPC counts/upload response fields as numbers and escape all dynamic text and attribute values. Add DOM-based tests that inject hostile values through every template. Prefer DOM node construction for high-risk dynamic content.
2. **High — Fix token history/referrer lifecycle.** Ensure bridge navigation does not leave a usable token URL behind, preserve mobile deep-link and email compatibility, and verify no-referrer/no-store headers on the real host. Add browser tests for history/back/referrer behavior.
3. **High — Establish backend authorization evidence before enabling protected workflows.** Obtain current deployed policy/function definitions and execute a documented role/scope test suite only in an approved isolated project. Keep UI checks as usability only.
4. **High — Make a deliberate session architecture decision.** Record localStorage’s XSS exposure and assess an approved BFF/HttpOnly session design. This is an architecture/backend/hosting project, not a frontend-only cleanup.
5. **Medium — Add lifecycle guards.** Serialize refresh requests; add pending states to every mutation form; use request cancellation or generation IDs so stale responses cannot overwrite newer routes/filters.
6. **Medium — Modularize with tests.** Separate API/session, navigation, page renderers, and feature handlers while preserving the current static deployment and CSP. Remove dead handler code only after comparing all supported backend contracts and product behavior.
7. **Low — Strengthen UX quality checks.** Add keyboard/focus/ARIA and responsive/RTL browser coverage; centralize remaining strings and inspect CSS for dead/overlapping rules.

## 8. Files proposed for a later cleanup phase

Proposed review targets only; no changes were made to them in Phase 4:

- `web/app.js` — HTML sinks, session/API separation, event lifecycle, concurrency, localization and accessibility.
- `web/core.mjs` and `web/core.test.mjs` — additional pure validation and security regression tests.
- `web/link.js`, `web/accept-invite/index.html`, `web/reset-password/index.html` — bridge token history/referrer behavior and compatibility tests.
- `web/app.css` — RTL, responsive, focus and unused style review.
- `web/_headers` — local policy syntax and staging delivery verification; production settings remain outside frontend cleanup authorization.
- `documentation/WEB_FRONTEND_UPGRADE_AUDIT.md` and `documentation/WEB_FRONTEND_UPGRADE_IMPLEMENTATION.md` — reconcile stale audit statements after independent review.

Backend objects, migrations, mobile source, packages, and production settings are not proposed for modification in frontend cleanup.

## 9. Changes that could break existing behavior

- Splitting `app.js` can change module evaluation order, token cleanup timing, route initialization, or relative asset paths; CSP currently permits same-origin scripts only.
- Changing token bridge URLs/history can break invitation/reset email links, universal links, mobile deep-link handoff, or SPA token capture.
- Re-encoding values in HTML must preserve UUIDs, date values and selected options; incorrect escaping or DOM conversion can break form submission and schedule selection.
- Removing old justification handlers may remove functionality if product/backend contracts are later enabled; confirm intended workflow before deleting them.
- Changing role resolution can alter which view a multi-role user sees. Do not change precedence without approved product/backend semantics.
- Refactoring table and schedule rendering can affect horizontal scroll, sticky headers, RTL order, and touch operation.
- Replacing localStorage sessions with cookies requires BFF/backend, CSRF and hosting changes; it cannot be delivered as a safe isolated SPA cleanup.

## 10. Evidence gaps and authorization status

- **UNVERIFIED:** Current deployed RLS, RPC and Edge Function definitions and versions; all cross-store/area, self-action, schedule, report, upload and attendance enforcement.
- **UNVERIFIED:** Actual hosting delivery of `web/_headers`, TLS/HSTS, caching, MIME and CSP behavior.
- **BLOCKED:** Browser history/referrer and desktop/tablet/mobile/Arabic RTL verification; no browser runtime or browser test suite was run in this audit.
- **BLOCKED:** Live auth expiry, refresh, logout, WebAuthn, OFF-day check-in and justification workflows; no isolated backend test credentials/environment were used.
- **NOT AUTHORIZED:** Production probing, backend writes, schema/RLS/function/configuration changes, deployments, commits or pushes.
- **PASS:** Read-only source and configuration review; existing working-tree changes preserved.

## 11. Modification confirmation

Only `documentation/PHASE4_CODE_QUALITY_SECURITY_AUDIT.md` was created for this audit. No pre-existing project files were modified, deleted, renamed or reformatted. No tests/builds were run. No mobile source, Supabase object, database record, migration, RLS policy, RPC, Edge Function, authentication/hosting/production resource was changed. No commit, push, deployment or publication occurred. The audit stops here; Phase 5 has not started.
