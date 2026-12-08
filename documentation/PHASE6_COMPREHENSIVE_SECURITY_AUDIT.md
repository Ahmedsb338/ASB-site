# ASB Workforce — Phase 6 Comprehensive Security Audit

**Audit date:** 2026-12-07
**Final result:** **CONDITIONAL PASS**
**Scope:** Static source and local-document review after Phase 5. No application tests, browser tests, Supabase requests, SQL execution, or production checks were performed.

## 1. Executive summary

The requested baseline was verified: branch `main`, HEAD `a37692b7cea20098ba8956fb25f5fbd0f19a0b65` (short `a37692b`). The starting working tree already contained Phase 5 web edits and prior reports; those changes were preserved. This audit added only this report.

Phase 5’s main frontend controls are present in source: HTML text/attribute escaping, numeric count checks, single-flight refresh, one retry after 401, page request-generation guards, bridge URL replacement, and CSV formula neutralization. Unit tests exist for helper behavior, but they do not establish browser DOM behavior, remote Auth behavior, backend authorization, or current deployment state.

No confirmed exploitable XSS was identified in the reviewed active render paths after Phase 5. The current templates generally escape API values before insertion, and the bridge writes the token to a `<code>` element with `textContent`. Remaining risks include broad template-string/`innerHTML` use, which needs continued review and browser payload testing.

Two material concerns remain. First, access and refresh tokens are still stored in `localStorage`, so same-origin script execution can steal them. Second, the web bridge continuation navigates to a token-bearing root URL; the root document requests `config.js` before `app.js` removes the query. Under the declared same-origin referrer policy, that early request can carry the token in its Referer, and the original root request itself necessarily contains it. Actual host logging/referrer policy delivery is not verified.

The schedule upload contract matches among the current local Edge Function, the frontend, and the inspected local SQL migration variants. This does **not** prove the corresponding SQL or Edge Function currently deployed. The runbook records an earlier deployment as completed, but it is historical evidence only. No deployed metadata was retrieved.

**No source files, mobile files, backend objects, database records, environment settings, or production resources were modified.**

## 2. Findings ranked by severity

Severity describes the risk if the documented preconditions occur. “Confirmed” means the source behavior is directly present; it does not mean an exploit or live deployment state was tested.

### High

#### PH6-01 — Auth tokens remain readable from `localStorage`

- **Severity:** High
- **Status:** Confirmed frontend design; exploitation requires same-origin script execution.
- **Exact locations:** `web/app.js:13-18` (`refreshSession`, `storeSession`, `boot`); `web/app.js:11` uses the session bearer token.
- **Evidence / attack scenario:** The full session object is JSON-serialized under `asb.session`, including `access_token` and `refresh_token`. A stored/reflected/DOM XSS or compromised same-origin script can read both and make authenticated API calls outside the page.
- **Impact:** Account/session theft until tokens expire or are revoked. Refresh tokens can extend access depending on the Auth rotation/reuse rules.
- **Recommendation:** Treat same-origin script integrity as a critical boundary, keep CSP/dependency surface tight, and plan a separately approved BFF/HttpOnly-cookie architecture if the product requires protection from browser JavaScript token theft. Do not attempt to solve this with frontend-only changes.
- **Backend approval required:** **Yes** for a BFF/session architecture; not for future frontend-only defense-in-depth.

### Medium

#### PH6-02 — Token-bearing web continuation is requested before SPA token cleanup

- **Severity:** Medium
- **Status:** Confirmed local navigation ordering; actual referrer/log collection depends on host/browser and is unverified.
- **Exact locations:** `web/core.mjs:91-101` creates `/?...accept_invite=TOKEN` or `/?...reset_token=TOKEN`; `web/link.js:4-5` replaces the bridge entry; `web/index.html:8-9` loads `config.js` before the module `app.js`; `web/app.js:2` cleans the SPA URL only when its module executes; `web/_headers:8,10-17` declares referrer policies.
- **Evidence / attack scenario:** The bridge correctly replaces its own token URL, but the web continuation is a new root navigation with a named token parameter. The browser requests the root document and then the parser-blocking same-origin `config.js` before importing `app.js`. The initial request URL includes the token; with `strict-origin-when-cross-origin`, same-origin requests can include the full URL as Referer. A host access log or same-origin request log may therefore retain the token before SPA cleanup. Header delivery is not verified.
- **Impact:** A still-valid invitation/reset token can be exposed to host logs or same-origin request metadata. It is single-use/expiring by intended contract, but deployed expiry/replay behavior was not verified here.
- **Recommendation:** In a separately reviewed frontend/hosting change, avoid placing bearer-like flow secrets in a root query that triggers subresource requests. At minimum verify an effective `no-referrer` policy before those requests; prefer a server-supported one-time exchange that does not require a URL token. Preserve the existing mobile deep link.
- **Backend approval required:** A server-side token exchange requires approval; a hosting/referrer policy change requires hosting approval. No change made.

#### PH6-03 — Broad client role choices can expose cross-scope controls

- **Severity:** Medium
- **Status:** Confirmed UI behavior; successful unauthorized backend action is unverified.
- **Exact locations:** role route table `web/app.js:9`; schedule store list and selected store RPC parameter `web/app.js:45-46`; report area/store choices and filter parameters `web/app.js:48`; upload store selector `web/app.js:56`; invitation area/store lists and creation parameters `web/app.js:66-74`.
- **Evidence / attack scenario:** Client routes prevent Master from seeing schedule and restrict which page buttons appear, but Store Manager schedule/upload and invitation forms obtain store lists without client-side own-store filtering. Area Manager schedule/report/invitation forms likewise receive lists without explicit assigned-area filtering. A user can select another listed ID or edit request parameters directly. Whether RLS narrows list results or RPC/Edge Functions reject the requested scope is outside the frontend and has not been verified.
- **Impact:** If server checks are incomplete, a caller may attempt cross-store/cross-area reads or invitation/upload/report actions. The source alone does not prove such an action succeeds.
- **Recommendation:** Keep UI options scoped for clarity, and verify each endpoint independently with least-privilege non-production accounts. Backend must remain authoritative for every target ID and role/scope pair.
- **Backend approval required:** **Yes** if deployed enforcement is missing or needs changes. UI-only filtering does not need backend approval but cannot remediate authorization.

#### PH6-04 — Refresh failure clears the session for all error classes

- **Severity:** Medium (availability), Low (direct security impact)
- **Status:** Confirmed source behavior; runtime conditions not exercised.
- **Exact locations:** `web/app.js:11,13-14,18`.
- **Evidence / attack scenario:** The refresh helper catches every thrown error—including a network interruption, timeout, 5xx, invalid response, or rejected refresh—and sets `session = null`, then removes the local session. Boot also clears persisted session when identity loading throws. A transient outage can therefore sign a user out even if the refresh token remains valid.
- **Impact:** Avoidable loss of session and interruption of work; repeated outages can cause confusing login loops. It does not leave a stale bearer token in the app after the catch.
- **Recommendation:** Distinguish definitive invalid/revoked refresh responses from transient transport/server failures, retaining a recoverable session state for the latter and surfacing retry feedback. Preserve the single-flight behavior and avoid retry loops.
- **Backend approval required:** No for frontend error-state handling; deployed Auth semantics should be confirmed before classifying response codes.

#### PH6-05 — Duplicate/conflicting token parameters are resolved by first-value precedence

- **Severity:** Low
- **Status:** Confirmed parser behavior.
- **Exact locations:** `web/core.mjs:54-74,83-96`; `web/link.js:4-7`.
- **Evidence / attack scenario:** `URLSearchParams.get()` selects the first occurrence. Duplicate `token`, `accept_invite`, or `reset_token` values are then all removed, while only the selected first token is sent to the continuation. On the bridge, route type decides between invitation and reset when both named types occur; on the SPA root, simultaneous named invitation and reset values cause neither to be selected, although both are removed. An attacker can create ambiguous links or cause a valid link to fail by prepending a bad duplicate.
- **Impact:** Link confusion or denial of the intended single-use flow; no evidence of privilege escalation. The server must still validate token purpose, expiry and one-time use.
- **Recommendation:** Reject duplicate sensitive parameter names and mixed invitation/reset parameters as invalid instead of choosing one value. Add tests for duplicate equal/conflicting and mixed-name cases.
- **Backend approval required:** No for parser rejection; backend token purpose and replay rules require deployed verification.

### Low

#### PH6-06 — Build configuration can publish any value supplied as the “anon key”

- **Severity:** Low likelihood / Critical impact if a privileged key is misconfigured; classify as Medium configuration risk.
- **Status:** Confirmed build behavior; no secret was inspected and no evidence a privileged value is configured.
- **Exact locations:** `web/build.mjs:12-20`; browser consumes the emitted configuration in `web/index.html:9` and `web/app.js:3`.
- **Evidence / attack scenario:** Build reads `ASB_SUPABASE_ANON_KEY` from process environment or a local `.env` and writes its value to public `web/dist/config.js`. The variable is intended to hold a publishable key, but the build does not reject a service-role/secret-shaped value. If an operator misconfigures it, the build would publish that value.
- **Impact:** Privileged credential exposure if and only if a secret is supplied to this public build variable. No `.env` contents were read and no such configuration is asserted.
- **Recommendation:** Add a pre-build allowlist/format guard that rejects known privileged key formats or require a clearly named publishable-key variable and CI secret scanning. Never place a service-role key in this variable.
- **Backend approval required:** No for build validation; any exposed key would require credential rotation through an approved backend/secret process.

#### PH6-07 — Server error messages are propagated to UI

- **Severity:** Low
- **Status:** Source behavior confirmed; sensitive content exposure unverified because response bodies/deployed error mappings were not exercised.
- **Exact locations:** `web/app.js:11,19-21`; visible error sinks include `:20-21,25,35,57,60,88,91-92,97-106,110-111`.
- **Evidence / attack scenario:** `api()` constructs an Error from response `message`, `error_description`, or `error`. Most current rendering sites HTML-escape the string, preventing markup execution, but the raw server detail may be displayed. If an RPC returns SQL/schema/internal diagnostics, an authenticated user who triggers an error can see those details.
- **Impact:** Possible implementation-detail disclosure; no token logging or token-bearing error path was found in current frontend code. Reset/invitation handlers redact the submitted token before display.
- **Recommendation:** Use endpoint-specific user-facing error mapping for unexpected 5xx/server diagnostics while retaining non-sensitive actionable validation messages. Keep HTML escaping at the final sink.
- **Backend approval required:** No for UI mapping; server error policy changes require backend approval.

### Informational

#### PH6-08 — Local schedule upload response contract matches current frontend

- **Severity:** Informational (contract verification result)
- **Status:** **LOCAL ONLY**; deployed contract **UNVERIFIED**.
- **Exact locations:** Frontend `web/core.mjs:4-18`, invoked from `web/app.js:102,114`; Edge Function `database/supabase/functions/schedule-import/index.ts:69-83`; parser `database/supabase/functions/schedule-import/grid.ts:14-16,73-76,105,139,152-156`; SQL `database/supabase/migrations/20261113000015_schedule_authorization.sql:105-132`; related variants `database/supabase/migrations/20261111000013_schedule_upload_engine.sql:67-94`, `database/supabase/migrations/20261116000020_off_shift.sql:72-99`, and `database/supabase/migrations/20261118000021_off_day_schedule_status.sql:112-142`.
- **Evidence / attack scenario:** Local parser `stats` includes numeric `employees`, `days`, and `filled` counts. On a successful preview, the Edge Function returns `stats: result.stats` and `conflicts: created.data.conflicts`. Each inspected local `svc_create_schedule_upload` returns `conflicts` with numeric `existing`, `identical`, `changed`, and `with_attendance`; the frontend requires the `changed` and `with_attendance` members. The failure response supplies numeric `errors` and `warnings`, which the frontend separately displays. Thus the requested fields align in local source.
- **Impact:** No local frontend/backend shape mismatch was found for these fields. Frontend validation intentionally suppresses confirmation controls when required count fields are missing/invalid.
- **Recommendation:** Keep a contract test for success/failure response variants. Verify current deployed Edge Function and SQL function body before claiming production parity.
- **Backend approval required:** No remediation indicated by local source. Deployed inspection requires authorized read-only evidence; any backend change would require separate approval.

#### PH6-09 — Hosting header and ES-module MIME behavior are not verified

- **Severity:** Informational / Medium deployment verification gap
- **Status:** Local declarations confirmed; production delivery **UNVERIFIED**.
- **Exact locations:** `web/_headers:1-17`; module scripts/imports `web/accept-invite/index.html:8`, `web/reset-password/index.html:8`, `web/link.js:1`, `web/index.html:9`, `web/app.js:1`; build copies files in `web/build.mjs:9-10`.
- **Evidence / attack scenario:** `_headers` declares CSP, `nosniff`, referrer and permissions policies, plus no-store/no-referrer rules for bridge paths. It sets JSON MIME for association files, but does not declare JavaScript module MIME. Static hosting must serve `.js` and `.mjs` with JavaScript MIME for ES modules; an incorrect type blocks app/bridge module execution. The repository has no checked-in web redirect/hosting file beyond `_headers` and static build scripts. There is no HSTS or HTTPS redirect declaration in these local web files.
- **Impact:** If headers are not delivered, token caching/referrer protections and CSP are not effective. If module MIME is wrong, auth/token pages may fail. If the site is reachable over HTTP, local source does not force upgrade; Supabase URLs are HTTPS but the page itself needs secure transport.
- **Recommendation:** In an approved staging/hosting review, inspect actual response headers, MIME, cache behavior, TLS, HSTS and redirect behavior for root and both bridge routes. Do not infer deployment behavior from `_headers` alone.
- **Backend approval required:** Hosting approval required for deployed config changes; none required for read-only staging verification.

#### PH6-10 — CSP allows inline styles

- **Severity:** Informational
- **Status:** Confirmed local policy; no XSS exploit established.
- **Exact locations:** `web/_headers:6,13,17`.
- **Evidence / attack scenario:** `style-src 'unsafe-inline'` is allowed for the SPA/bridge pages. This relaxes CSP protection against injected style markup. `script-src` remains `'self'` without `'unsafe-inline'`, and `object-src 'none'`, `base-uri`, and `frame-ancestors` restrictions are declared.
- **Impact:** An HTML/style injection could alter presentation or facilitate UI redressing within the page, though it does not by itself execute JavaScript. Current inline style attributes exist in app templates, so removing this allowance without refactoring would break styling.
- **Recommendation:** If CSP is tightened later, first migrate inline styles to classes or an appropriate nonce/hash strategy and verify templates. Do not remove the directive without checking current styling behavior.
- **Backend approval required:** Hosting approval is required to change deployed CSP; frontend refactoring itself does not change backend contracts.

## 3. XSS and rendering audit

### Sinks inspected

All current `innerHTML`/`insertAdjacentHTML` calls in `web/app.js` were reviewed: login/feedback (`:20-25`), shell/navigation (`:27-28`), page loader/errors (`:35`), modal/form (`:57`), error insertion (`:60`), passkey and attendance feedback (`:88,91`), dynamic page/filter/form/export handlers (`:92,97-111`), and upload preview (`:102,104-106,114`). Bridge DOM assignments are in `web/link.js:8-20`.

### Data traces and current defenses

- `esc` aliases `escapeHtml` (`web/app.js:7`; helper `web/core.mjs:2`) and encodes `& < > " '`. This is suitable for HTML text and quoted attribute values used by current templates. It is not a JavaScript, CSS, or arbitrary URL encoder.
- API names, identifiers, statuses, report cells, profile fields, errors, invitation details, schedule names/codes, and action attributes are generally escaped before template insertion (`web/app.js:31,40-56,66-68,92,110-111`). Dynamic IDs in `value`, `data-*`, and `<option>` contexts use the same HTML-attribute encoding. No untrusted value was found interpolated into an event-handler attribute or a user-controlled URL scheme.
- `stat()` escapes every displayed value (`web/app.js:33`); dashboard count fields are constrained to finite nonnegative numbers via `safeCount` (`web/app.js:36-37`, `web/core.mjs:3`). Trend values used in a CSS height are type/finite/nonnegative checked (`web/app.js:37`); displayed date text is escaped.
- Upload preview JSON issues are HTML-escaped after serialization. Error/warning/stat/conflict counts must be finite nonnegative numbers before success/failure markup is returned; malformed successful responses render an error without confirm/replace controls (`web/core.mjs:4-18`). Confirm result totals also pass `safeCount` and escaping (`web/app.js:105`).
- Profile values are escaped into quoted attributes (`web/app.js:51`). Forms use fixed IDs/types; API-provided option values are escaped (`web/app.js:46,48,56,66-68`).
- `link.js` uses `textContent` for the displayed token and assigns only a fixed custom deep-link scheme or a generated same-origin root path (`web/link.js:18-20`). Tokens/query values are percent-encoded/serialized by URL APIs.
- Most API-derived errors are HTML-escaped at render sites. Token reset/invitation handlers redact the submitted token before display (`web/app.js:21,25`; helper `web/core.mjs:105-110`). No `console.log` of tokens or session values was found.

### Residual XSS notes

- No confirmed exploitable stored/reflected/DOM XSS was found in the reviewed current paths. The finding is conditional on future template regressions or an unescaped sink being introduced.
- `head()` and `card()` are HTML-string composition helpers (`web/app.js:30,32`) and rely on callers to provide trusted/escaped title/body strings. Current call sites use dictionary labels or escaped profile name. This contract is implicit; future API-derived titles could become unsafe.
- `formField()` accepts an `id` and `type` inserted into attributes (`web/app.js:58`). Current call sites use fixed literals. Passing untrusted values to this helper later would require validation/escaping.
- The upload bridge’s HTML module loading and actual attribute parsing have not been browser-tested. Unit tests verify escaped strings, not execution behavior in an HTML parser.

## 4. Authentication, invitation, and reset review

### Login, session, logout, refresh

- Password login uses Auth REST; staff/store identifier login uses existing `auth-login`, then obtains the Auth user (`web/app.js:16`). Network/API bearer headers use the public key for unauthenticated calls and the current user access token for authenticated calls (`:11`). The frontend contains no service-role token use in its request client.
- Session restore uses localStorage (`:13-18`). Boot refreshes a session if expiry is within 60 seconds, then resolves profile/active role. If loading/refresh throws, boot clears local session; refresh itself swallows all errors after clearing (`:13,18`). No live expiration or rotation test was run.
- `createSingleFlight` wraps refresh (`web/app.js:13-14`; `web/core.mjs:20-28`). `retryAfterUnauthorized` retries a request once after refresh (`web/app.js:11`; `web/core.mjs:29-34`). The request closure uses the updated token on retry. Unit tests cover overlapping simulated 401s but not Supabase’s actual token rotation/reuse response behavior.
- Logout attempts Auth logout, then always clears local session and renders login; it warns if server logout could not be confirmed (`web/app.js:28`). Local removal is not proof the server revoked a refresh token.
- No URL/session/token logging is present in reviewed frontend. The localStorage exposure and initial continuation referrer window are detailed as PH6-01 and PH6-02.

### Invitation/reset flow

- Bridge route is selected by URL path; `bridgeNavigation()` captures route-appropriate token, clears sensitive parameters using `history.replaceState`, and creates mobile/web continuations (`web/core.mjs:54-103`; `web/link.js:4-20`). The bridge pages carry `noindex` meta and load the module (`web/accept-invite/index.html:1,8`, `web/reset-password/index.html:1,8`).
- SPA startup captures legacy `token`, `accept_invite`, and `reset_token`, cleans the current URL before `boot()` renders, and preserves unrelated parameters (`web/app.js:2`, helper `web/core.mjs:54-81`). Invitation/reset forms retain the token in memory/input for the existing submit call (`web/app.js:21,24-25`).
- Invitation and reset tokens must be 64 hex characters before submission. Reset goes to existing `reset-password`; invitation goes to existing `accept-invitation` (`web/app.js:21,25`). Expiry/replay is left to the server; no remote request was made.
- Malformed bridge token hides the continuation buttons after URL cleanup (`web/link.js:7-16`). Duplicate/conflicting URL keys are not explicitly rejected; first-value semantics are described in PH6-05.
- Browser Back/history synchronization, mobile app handoff, web continuation, referrer behavior, and expired-token UI remain unverified at runtime.

## 5. API, Supabase, and upload contract review

### Client request behavior

- `api()` composes calls only from configured Supabase base URL plus source-defined paths, sends the public `apikey`, bearer token, JSON body and fixed HTTP methods (`web/app.js:3,11-12`). It parses JSON where possible and maps non-2xx responses to an Error (`:11`). No remote calls were made in this audit.
- REST query values are URL-encoded in helper/filter paths in most reviewed requests; fixed table names and RPC names are source literals. Some UUID filters are directly interpolated from authenticated/API values (for example profile/employee IDs at `web/app.js:17,36,49,51`); these are not HTML sinks, but URL-encoding them consistently is a low-risk hardening opportunity. They do not replace RLS.
- Edge Function calls include `attendance-api`, `schedule-import`, `invite-user`, `accept-invitation`, `reset-password`, and `request-password-reset` (`web/app.js:20-25,73,88-89,102-105`). RPCs include dashboard, schedule, report, profile, passkey, organization, invitation and legacy justification names (`web/app.js:12,36-60,92,110-111`). No endpoint was invoked.
- Error bodies may contain server-provided messages; they are generally escaped before HTML display. Sensitive server diagnostic exposure remains unverified (PH6-07).

### `schedule-import` response contract

**Result: LOCAL FRONTEND/BACKEND CONTRACT MATCH; DEPLOYED CONTRACT UNVERIFIED.**

1. `grid.ts` declares/creates `stats.employees`, `stats.days`, and `stats.filled` as counts (`database/supabase/functions/schedule-import/grid.ts:14-16,73-76,105,139,152-156`).
2. The Edge Function returns those stats for both failure and success. Failure carries `errors` and `warnings`; success passes `created.data.conflicts` from `svc_create_schedule_upload` (`database/supabase/functions/schedule-import/index.ts:69-83`).
3. Local SQL variants for `svc_create_schedule_upload` return a `conflicts` JSON object with `existing`, `identical`, `changed`, and `with_attendance` (`20261111000013:94`, `20261113000015:132`, `20261116000020:99`, `20261118000021:142`; full paths in the file inventory below).
4. The browser success renderer requires numeric `stats.employees`, `stats.days`, `stats.filled`, `conflicts.changed`, and `conflicts.with_attendance`. Its failure renderer requires numeric `errors`/`warnings`. These match the local Edge/SQL contracts (`web/core.mjs:4-18`). Additional `stats.blank`, conflict fields, summary and row count are not required for rendering.
5. The runbook states migration 0015 and `schedule-import` v4 were applied/deployed (`documentation/DEPLOYMENT_RUNBOOK.md:11-20`), but that is a historical report. This audit did not retrieve current remote function metadata/body or migration ledger and does not claim the current deployment matches the local source.

### Authorization observations from local source only

Local `schedule-import` requires a Bearer token and calls `auth.getUser`; for preview it calls `svc_store_roster` before parsing, and SQL source checks Store Manager ownership (`database/supabase/functions/schedule-import/index.ts:21-55`; `database/supabase/migrations/20261113000015_schedule_authorization.sql:94-110`). This is **LOCAL ONLY** evidence. The service role is used inside that server function, not in browser code. No actual deployed authorization is verified.

## 6. Frontend role visibility and scope matrix

| Role | Current UI routes/controls | Scope concerns | Effective server authorization |
|---|---|---|---|
| Master / Company HR | Dashboard, areas, stores, employees, reports, invitations, profile/settings/policy/security/notifications. No schedule, attendance or excuses route (`web/app.js:9`). | Master route omission is UI visibility only. Direct RPC/REST/Edge requests remain possible. | **UNVERIFIED deployed.** Do not infer enforcement from routes or local migrations. |
| Area Manager | Stores, employees, schedule, excuses (currently blocked), reports, invitations and common routes (`:9`). | Store/area lists and report/invitation selectors are not explicitly filtered by assigned area in client code (`:46,48,66-74`). Caller can edit IDs/requests. | **UNVERIFIED deployed.** Assigned-area rules require RLS/RPC/Edge checks. |
| Store Manager | Employees, schedule, upload, attendance, excuses (blocked), reports, invitations (`:9`). | Schedule and upload selectors receive store lists without client-side own-store filtering (`:46,56`); invitation form also loads all stores/areas (`:66-74`). | **UNVERIFIED deployed.** Must enforce own-store scope and manager permissions server-side. |
| Employee | Dashboard, schedule, attendance, excuses (blocked), profile/settings/security/notifications (`:9`). | Employee reads filter using profile/employee IDs (`:36,39,49`), but clients can alter request parameters. | **UNVERIFIED deployed.** Own-record isolation must be enforced by RLS/RPC/Edge. |

The route table and `pickRole()` are client presentation logic, not trusted authorization. No cross-store, cross-area, self-action, or Master-schedule test was performed. Justification actions remain blocked in the visible page (`web/app.js:47`), but legacy client handlers still exist (`:92,109-110`); direct RPC security is not established here.

## 7. Verified Phase 5 controls

| Control | Source evidence | Verification limit |
|---|---|---|
| HTML escaping | `escapeHtml` and aliased `esc`: `web/core.mjs:2`, `web/app.js:1,7`; contextual uses across UI templates | Source review and prior Phase 5 unit tests only; no browser payload execution. |
| Numeric count validation | `safeCount`: `web/core.mjs:3`; upload count validation: `:4-18`; dashboard use: `web/app.js:36-37`; upload confirmation totals: `:105` | Does not verify deployed API response schema; numeric strings are rejected. |
| Single-flight refresh and one retry | `web/core.mjs:20-34`; integrated in `web/app.js:11,13-14` | Helper tests only; live Auth rotation/reuse behavior unverified. |
| Stale page protection | `web/core.mjs:36-42`; integrated in `web/app.js:34-35` | Generation helper test only; no browser navigation race test. |
| Token URL cleanup | `web/core.mjs:54-103`; bridge `web/link.js:4-20`; SPA `web/app.js:2` | Pure URL tests; no browser history/referrer verification. Initial continuation request leak remains PH6-02. |
| CSV formula neutralization | `web/core.mjs:48-52`; export call `web/app.js:92` | Helper unit test, not validation in spreadsheet applications. |

The current `web/core.test.mjs` contains 14 tests according to the prior Phase 5 run report, including hostile string helper cases, upload preview response validation, bridge URL output, simulated concurrent 401 refresh, refresh-failure no-retry, and request generation. **Tests were not rerun in Phase 6.** Missing tests include duplicate/conflicting tokens, browser history/referrer, actual DOM sink execution, delayed 401 after a prior refresh has completed, and end-to-end page navigation races.

## 8. Browser and hosting security

- `web/_headers:5-9` declares general CSP, `nosniff`, `strict-origin-when-cross-origin`, and a permissions policy. CSP permits inline styles but not inline scripts, disallows objects, and disallows framing.
- `web/_headers:10-17` declares `Cache-Control: no-store` and `Referrer-Policy: no-referrer` for invitation/reset path patterns. This is repository configuration only; actual deployment behavior is not verified.
- Bridge documents now use ES module scripts (`web/accept-invite/index.html:8`, `web/reset-password/index.html:8`) and import `../core.mjs` through `web/link.js:1`. The root page imports `app.js` as a module (`web/index.html:9`). The static host must serve `.js`/`.mjs` with JavaScript MIME. Only JSON association files have explicit local `Content-Type` rules (`web/_headers:1-4`).
- No HSTS or HTTPS redirect directive was found in the inspected `web/` hosting files. Documentation refers historically to an HTTPS domain, but current TLS/redirect/header behavior is unverified.
- The root continuation token window and header-delivery limitation are detailed in PH6-02 and PH6-09. No hosting changes were made.

## 9. Recommended Phase 7 security tests

Run only in an isolated, authorized non-production environment. Do not probe production or accounts outside the test scope.

1. **Browser URL/referrer/history:** Open both bridge types, click web continuation, inspect first root/config requests, Back history, browser sync behavior, and `Referer`; test token absent after cleanup. Verify mobile deep link still opens and token handoff is intact.
2. **DOM XSS:** For every API-backed text field and feedback path (profile/name, store/area labels, comments, schedule codes, upload issues/stats, invitation names, report values and errors), inject HTML/attribute payloads in fixtures and assert no element/event execution. Cover quoted attributes and malformed response shapes.
3. **Token parameter parser:** Test missing/malformed/expired, duplicate identical/conflicting `token`, duplicate named parameters, both named flow parameters together, and named parameter conflicting with legacy token. Verify ambiguous links fail closed and error UI never reveals token contents.
4. **Auth lifecycle:** Deterministically test expired access token, valid refresh, revoked refresh (401), transient offline/5xx failure, parallel 401s arriving before and after a refresh resolves, logout failure, and exactly one retry per request. Use test Auth accounts only.
5. **Upload contract:** Assert success/failure payloads against typed fixtures from the local function contract; reject string/negative/infinite/missing count values; test malformed response cannot confirm. In isolated backend, test cross-store preview/confirm/cancel rejection and upload ownership.
6. **Role scope:** For each of the four roles, test direct REST/RPC/Edge requests for foreign stores/areas, Master schedule access, Employee foreign records, cross-scope invitations/uploads/reports, and self-actions. Confirm both returned data and mutation state in disposable test data.
7. **CSV:** Export formula prefixes (`=`, `+`, `-`, `@`, leading whitespace/tab/CR) and quotes; inspect with supported spreadsheet apps.
8. **Hosting:** Inspect root, slash/non-slash bridge paths, modules and association files for HTTPS, TLS, cache-control, referrer, CSP, nosniff and JavaScript MIME. Confirm actual Cloudflare/static-host delivery rather than `_headers` source alone.

## 10. Exact files inspected

### Web application and hosting

- `web/app.js`
- `web/core.mjs`
- `web/core.test.mjs`
- `web/link.js`
- `web/index.html`
- `web/accept-invite/index.html`
- `web/reset-password/index.html`
- `web/_headers`
- `web/build.mjs`
- `web/config.js` (configuration identity only; no environment file contents inspected)
- `web/package.json`
- `web/app.css` (hosting/inline-style context)

### Local upload backend contract (read-only source)

- `database/supabase/functions/schedule-import/index.ts`
- `database/supabase/functions/schedule-import/grid.ts`
- `database/supabase/migrations/20261111000013_schedule_upload_engine.sql`
- `database/supabase/migrations/20261113000015_schedule_authorization.sql`
- `database/supabase/migrations/20261116000020_off_shift.sql`
- `database/supabase/migrations/20261118000021_off_day_schedule_status.sql`
- `mobile-app/src/app/main/schedule-upload.tsx` (response shape comparison only; no mobile source changed)

### Documentation

- `documentation/PHASE4_CODE_QUALITY_SECURITY_AUDIT.md`
- `documentation/PHASE5_SECURITY_CLEANUP_REPORT.md`
- `documentation/WEB_FRONTEND_UPGRADE_AUDIT.md`
- `documentation/WEB_FRONTEND_UPGRADE_IMPLEMENTATION.md`
- `documentation/DEPLOYMENT_RUNBOOK.md` (treated as historical deployment evidence only)
- `documentation/DOMAIN_AND_PASSKEYS_SETUP.md` (hosting notes treated as historical/unverified)

No `.env` contents, passwords, access tokens, refresh tokens, or service-role key values were read or printed.

## 11. Evidence gaps and confirmation

- **UNVERIFIED:** Current Supabase migration ledger, deployed RLS/RPC definitions, deployed `svc_create_schedule_upload`, and currently active `schedule-import` Edge Function source/version. The runbook is not current read-only deployment proof.
- **UNVERIFIED:** Actual hosting headers, HTTPS/HSTS, module MIME, cache behavior, referrer behavior, and access-log retention.
- **UNVERIFIED:** Auth refresh token rotation/reuse behavior, server logout revocation, token expiry/replay semantics, and endpoint error response contents.
- **BLOCKED:** Browser DOM/XSS, invitation/reset Back history, end-to-end mobile handoff, responsive/RTL, and rapid-route runtime verification; none was run in this audit.
- **PASS:** Repository identity check; read-only source review; Phase 5 control presence in current source.
- **NOT AUTHORIZED:** Any remote production probe, database write, backend/config change, mobile change, deployment, commit, push, or publish.

Only `documentation/PHASE6_COMPREHENSIVE_SECURITY_AUDIT.md` was created. No source file or remote resource was modified. No test/build was run. The audit stops here.
