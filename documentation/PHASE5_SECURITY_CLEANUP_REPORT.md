# ASB Workforce — Phase 5 Security Cleanup Report

**Overall:** **CONDITIONAL PASS**
**Scope:** Narrow frontend security cleanup based on `documentation/PHASE4_CODE_QUALITY_SECURITY_AUDIT.md`. No backend, mobile or production work was performed.

## 1. Baseline and preserved work

- **Starting commit:** `a37692b7cea20098ba8956fb25f5fbd0f19a0b65`
- **Starting branch:** `main`
- **Starting status:** modified `web/accept-invite/index.html`, `web/app.css`, `web/app.js`, `web/core.mjs`, `web/core.test.mjs`, `web/link.js`, `web/reset-password/index.html`; untracked `documentation/PHASE4_CODE_QUALITY_SECURITY_AUDIT.md`, `documentation/WEB_FRONTEND_UPGRADE_AUDIT.md`, and `documentation/WEB_FRONTEND_UPGRADE_IMPLEMENTATION.md`.
- All pre-existing changes were preserved. Phase 5 edited the existing dirty frontend files in place and added this report.

## 2. Phase 4 findings addressed

### Dynamic HTML and API values — addressed in the reviewed paths

Before, `stat()` inserted labels, values, icons and footnotes without escaping (`web/app.js`, previously line 32), management dashboard RPC counts were rendered directly (previously line 35), and upload preview counters/statistics were interpolated into markup without escaping or number checks (previously line 112). Several API identifiers were also interpolated into option/action attributes.

Now:

- Shared `escapeHtml()` is used by `stat()` for all text fields and by attribute construction for API IDs (`web/core.mjs:2`, `web/app.js:33`, plus current store/report/invitation/action templates).
- `safeCount()` accepts only finite, nonnegative JSON numbers; dashboard counts and upload confirmation totals render invalid values as an em dash (`web/core.mjs:3`, `web/app.js:36-37, 105`). Dashboard punctuality is checked as a finite number before formatting.
- Upload preview generation is isolated in `renderUploadPreview()`. It escapes month/error details, validates error/warning/stat/conflict counts, and omits all confirm/replace controls when the response shape or count fields are invalid (`web/core.mjs:4-20`, called by `web/app.js:115`).
- Justification action IDs are escaped in attributes; note lookup now compares `dataset.note` values instead of interpolating an ID into a CSS selector (`web/app.js:110`).
- Regression coverage injects hostile markup into text and attribute contexts and malformed count fields (`web/core.test.mjs:72-93`).

No sanitizer dependency was added. This is source-level coverage of reviewed sinks; it is not a browser XSS penetration test. New templates still need contextual review.

### Invitation/reset bridge URL history — addressed in source; browser verification remains

Before, `link.js` read the token and generated mobile/web links but left the current token-bearing bridge URL in the history entry (`web/link.js`, prior lines 2, 14-17). Navigating to the web app created another entry, and the SPA only replaced that newer entry.

Now `bridgeNavigation()` derives the token and both continuation links from the original URL, preserves unrelated query values/hash in the web continuation, and returns a cleaned bridge URL (`web/core.mjs:83-104`). The bridge script calls `history.replaceState()` with that cleaned URL before setting the token display or links (`web/link.js:1-20`). It retains the existing `asbworkforce://auth/...` deep link and the named invitation/reset query parameters used by the web continuation. The bridge scripts are ES modules so they can use the shared helper (`web/accept-invite/index.html`, `web/reset-password/index.html`).

Pure tests cover invitation/reset legacy `token` URLs, preserved unrelated query data, and both deep-link/web continuation formats (`web/core.test.mjs:95-109`). Actual browser history traversal, link opening, and referrer behavior require manual browser verification. The configured `no-store` and `no-referrer` headers were not changed; production delivery remains unverified.

### Session refresh concurrency — addressed in source and helper tests

Before, every 401 response could independently call the refresh endpoint and race refresh-token rotation (`web/app.js`, previously lines 11-14).

Now `createSingleFlight()` shares one refresh promise until it settles (`web/core.mjs:23-28`). `api()` uses `retryAfterUnauthorized()` to preserve one retry per request, and updates the bearer token before retrying (`web/app.js:11-14`, `web/core.mjs:29-34`). If refresh fails, the existing refresh handler clears the local session; callers do not retry with stale credentials and return through the existing 401/session-expired path. Session storage architecture and provider behavior are unchanged.

Tests simulate concurrent 401s, verify one refresh and one retry per request on success, and verify no retry after refresh clears the session (`web/core.test.mjs:111-147`). These are deterministic helper tests, not a live Supabase refresh test. Requests begun before a refresh failure may each receive the original 401, but the shared refresh operation only runs once.

### Stale page response — addressed in source and helper test

Before, page loads shared the same content root and had no generation check, so a slower response could render after a later navigation/filter request (`web/app.js`, previously line 33).

Now each `loadPage()` call captures the current page and a generation number. A success or failure can update the DOM only if it is still the latest request, targets the current page, and the original content root remains connected (`web/app.js:34-35`; helper at `web/core.mjs:36-43`). Query/filter behavior is unchanged. A focused helper test verifies that a stale generation cannot become current (`web/core.test.mjs:149-155`). Browser-level rapid navigation was not run.

## 3. Exact files changed in Phase 5

Additional Phase 5 edits were made to these already-modified working-tree files:

- `web/app.js` — safe rendering/count validation, shared refresh, retry integration, stale page guard, escaped API IDs.
- `web/core.mjs` — escape/count/upload helpers, bridge navigation helper, single-flight/retry helper, request generation guard.
- `web/core.test.mjs` — hostile HTML/count, bridge navigation, refresh concurrency/failure, and stale generation tests.
- `web/link.js` — clean token-bearing bridge URL before rendering continuation links; retain mobile deep link.
- `web/accept-invite/index.html` — load shared bridge script as a module.
- `web/reset-password/index.html` — same module loading change.
- `documentation/PHASE5_SECURITY_CLEANUP_REPORT.md` — this report.

`web/app.css` and the three previously existing documentation files were not edited in Phase 5. The web build regenerated local `web/dist` output as part of the requested build; no production output was published.

## 4. Verification results

| Check | Result | Exact command / result |
|---|---|---|
| Web unit tests | **PASS** | `cd web && npm test` — 14 tests passed, 0 failed. |
| JavaScript syntax checks | **PASS** | From `web/`: `node --check app.js`, `node --check core.mjs`, `node --check core.test.mjs`, `node --check link.js`, `node --check build.mjs` — all exited 0. |
| Production build | **PASS** | `cd web && npm run build` — “Static web build created at …/web/dist”. |
| Whitespace/diff check | **PASS** | `git diff --check` — exit 0. |
| Browser history, XSS DOM execution, responsive/RTL | **BLOCKED** | No browser automation was run. Unit tests do not verify browser history semantics or DOM script execution. |
| Live auth refresh / Supabase role and RLS | **NOT AUTHORIZED** | No backend requests or authorization tests were performed. |

The first test run had one assertion mismatch because `URLSearchParams` canonicalizes `%20` as `+` when unrelated query parameters are retained. The expectation was corrected to the actual canonical URL encoding; the final suite passed.

## 5. Remaining risks and required follow-up verification

- **Browser-only:** Verify bridge replacement in real browsers and Back navigation; confirm the token is absent from the visible/current navigable history entry after the bridge module runs; verify mobile deep-link and email-link continuation still work. `replaceState()` cannot erase copies in browser sync, external email-client history, server logs, extensions, or a previously copied URL.
- **Browser-only:** Inject hostile data into actual rendered dashboard/upload/identifier contexts and verify no DOM execution. Helper tests prove escaping output, not browser parsing behavior for every template.
- **Session architecture:** Tokens remain in `localStorage`, so same-origin XSS can still steal them. The refresh mutex only prevents concurrent token refresh races; it does not reduce token exposure or validate the deployed refresh-token rotation contract. A HttpOnly-cookie approach still needs an approved BFF/server architecture.
- **Backend authorization:** No current deployed RLS/RPC/Edge Function behavior was inspected or changed. Frontend role visibility is not authorization. Store/area/employee scope and upload/attendance checks remain backend responsibilities.
- **CSP/header delivery:** Header files were not changed, and host delivery was not verified.
- **Numeric display:** Count fields are strict JSON numbers. If a legitimate backend contract returns numeric strings, the UI now displays an em dash and the contract should be clarified before relaxing validation.

## 6. Regression risks

- Bridge pages now load `link.js` as an ES module and import `core.mjs`; deployments must preserve relative paths and module MIME types. Verify both nested bridge URLs on the actual static host.
- URL query serialization may canonicalize equivalent encodings (for example `%20` to `+`) while preserving parameter values. Consumers must not depend on raw query encoding.
- Invalid/missing upload count fields now suppress confirmation controls. This is intentionally fail-closed and may expose a backend response-contract mismatch as a visible preview error.
- Stale load results are discarded. This prevents older requests overwriting newer views but does not abort the older network request.
- Single-flight refresh retains the existing localStorage model and existing behavior of clearing the session after refresh failure.

## 7. Explicit change boundary

**PASS:** Only the frontend files listed above and this documentation report were changed by Phase 5.
**PASS:** No Supabase schema, migration, RLS, RPC, Edge Function, Auth configuration, mobile application, Cloudflare/hosting configuration, or production resource was changed.
**PASS:** No dependencies were added or upgraded. No commit, push, deployment, or publication occurred.
**CONDITIONAL PASS:** Browser-level security and runtime verification remain outstanding. Phase 5 stops here; no later phase was started.
