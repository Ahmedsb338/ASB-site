# ASB_WORKFORCE_PHASE7_SECURITY_REMEDIATION_REPORT

**Result: CONDITIONAL PASS** — source-level remediations and local checks are complete. Browser behavior, deployed Auth semantics, and production headers remain unverified.

## Baseline and scope

- Repository: `/Users/t-box/Downloads/ASB-WORKFORCE-FINAL`
- Branch and starting commit: `main`, `a37692b7cea20098ba8956fb25f5fbd0f19a0b65` (verified before editing).
- The working tree was already dirty. Existing changes included `web/accept-invite/index.html`, `web/app.css`, `web/app.js`, `web/core.mjs`, `web/core.test.mjs`, `web/link.js`, `web/reset-password/index.html`, and five untracked audit/implementation documents. These were retained. Phase 7 made additional edits to a subset of those files and added this report; it did not reset or discard prior work.
- No `.env` values, credentials, or token values were printed in tool output or this report.

## Findings addressed

### PH6-02 — Token-bearing web continuation query

**Status: SOURCE-LEVEL FIX; browser verification pending.** `bridgeNavigation()` now builds web continuations with `accept_invite` or `reset_token` in the URL fragment, while retaining unrelated query parameters and fragment data. The app synchronously captures the flow token and calls `history.replaceState(history.state, …)` to remove it before rendering or making authenticated requests. The bridge page also replaces its own history entry after capture. Mobile deep links retain the same `asbworkforce://auth/{flow}?token=…` format. Legacy query links remain accepted and cleaned in the SPA.

The bridge invokes mobile and web navigation on click without putting the flow token in an anchor `href`. In the initial Phase 7 pass the bridge displayed the token as text; the final remediation below removes that display and provides a web continuation instead. The fragment is not part of the initial HTTP request. Existing legacy links with a query token still necessarily arrive at the bridge with that legacy URL before JavaScript can clean its history entry.

### PH6-05 — Duplicate or conflicting flow tokens

**Status: SOURCE-LEVEL FIX.** Query and fragment handoffs are checked together. Duplicate `token`, `accept_invite`, or `reset_token` keys, mixed invitation/reset tokens, malformed 64-character hex values, wrong flow paths, and conflicting legacy/named values are rejected. Sensitive entries are removed from the current history URL even when invalid; unrelated query and fragment values are retained. Identical duplicate values are rejected rather than silently choosing one. No token is included in the invalid-link message.

### PH6-04 — Refresh failure clears every session

**Status: SOURCE-LEVEL FIX; deployed response semantics pending.** A shared refresh coordinator preserves single-flight behavior. A successful refresh updates the stored session; exact Auth codes `refresh_token_not_found`, `refresh_token_already_used`, `session_not_found`, and `session_expired` clear it. Other failures, including network failures and server errors, retain the stored session and mark it as requiring refresh. Authenticated requests then wait for refresh rather than sending the stale access token. Each original 401 gets at most one retry; a delayed 401 uses a token already refreshed by another request.

The definitive-code list follows the documented Supabase Auth codes, not a live request or deployed project inspection: [Supabase Auth error codes](https://supabase.com/docs/guides/auth/debugging/error-codes). Any unrecognized response code is treated as recoverable rather than definitive. When refresh is unavailable, the UI provides a retry action and a sign-in fallback.

### PH6-06 — Public build key validation

**Status: SOURCE-LEVEL FIX.** The build validates the configured public key before clearing/recreating `web/dist`. It accepts `sb_publishable_…` and a legacy JWT whose payload role is `anon`; it rejects `sb_secret_…`, JWTs claiming `service_role`, and malformed/unrecognized values. Validation failures use a generic message and never include the configured value. Tests cover accepted and rejected formats. This format guard is not cryptographic verification and does not establish that an arbitrary anon JWT belongs to the intended project.

### PH6-07 — Raw server errors shown in the UI

**Status: SOURCE-LEVEL FIX.** API error responses now pass through a safe allowlist/status mapper before UI components receive them. Known application error codes remain available to existing flows; unknown diagnostic text, HTML, SQL/schema details, and stack-like strings are replaced with safe user-facing messages. Login handling maps known authorization, rate-limit, password, invitation, and recoverable-refresh cases without echoing raw server text. Existing invitation/reset token redaction and HTML escaping remain in place.

### PH6-03 — Role-specific selector scope

**Status: DEFERRED; no client filter added.** The inspected web response flow does not provide a verified Store Manager ownership field or Area Manager assignment scope suitable for trustworthy filtering. Names, labels, and the client role are not used to infer scope. A selector usability filter requires a reliable backend response contract and should be considered only after that evidence is supplied. Client filtering would not replace server authorization.

## Tests and verification

Added focused tests for invitation/reset fragment capture, legacy links, unrelated query/fragment preservation, history-state retention, invalid/duplicate/conflicting token rejection, mobile deep-link compatibility, refresh concurrency and delayed 401s, definitive versus recoverable refresh failures, one-retry behavior, safe API error mapping, and public-key formats. Existing Phase 5 escaping, numeric count, OFF, CSV, and stale-request tests remain.

| Command | Result |
|---|---|
| `cd web && npm test` | **PASS** — 21 tests passed, 0 failed. |
| `cd web && node --check app.js && node --check core.mjs && node --check core.test.mjs && node --check link.js && node --check build.mjs` | **PASS** — all syntax checks exited successfully. |
| `cd web && npm run build` | **PASS** — static output generated at `web/dist`. |
| `git diff --check` | **PASS** — no whitespace errors. |

No browser tests, live Auth calls, Supabase requests, or production checks were performed. Unit tests establish helper behavior only; they do not establish browser history/referrer behavior or the currently deployed Auth contract.

## Files edited in this phase

- `web/core.mjs` — token parsing/cleaning, fragment handoff, refresh coordinator, safe error mapping, public-key validator.
- `web/core.test.mjs` — regression tests for the above behavior and existing Phase 5 protections.
- `web/app.js` — fragment capture, safe error integration, recoverable refresh flow, retry UI, session retry coordination.
- `web/link.js` — state-preserving history cleanup and click-driven handoff navigation without token-bearing link attributes.
- `web/build.mjs` — pre-build public-key validation before output directory recreation.
- `documentation/PHASE7_SECURITY_REMEDIATION_REPORT.md` — this report.

`web/accept-invite/index.html`, `web/reset-password/index.html`, and `web/app.css` already had modifications before Phase 7. The final remediation below makes narrowly scoped edits to the two token pages; `web/app.css` remains untouched. No database, migration, RLS, RPC, Edge Function, mobile, production hosting, Supabase Auth configuration, or environment configuration file was changed. The static build output is local and is not a deployment.

## Remaining risks and next actions

- **LocalStorage/BFF risk remains.** Access and refresh tokens remain readable to same-origin JavaScript. A safe HttpOnly-cookie design requires an independently approved server-side/BFF architecture and is not addressed by frontend-only changes.
- Manually verify invitation and reset flows in supported browsers: direct legacy email links, bridge cleanup, fragment continuation, no token in anchor attributes, mobile deep-link handoff, and back/forward behavior. Verify error display does not reveal submitted tokens.
- Against an authorized non-production Supabase project, verify actual refresh error codes and token rotation/reuse behavior before treating the definitive-code classification as deployed behavior.
- Verify hosting serves ES modules correctly and applies the configured no-store, no-referrer, CSP, and related headers. No hosting configuration was changed.
- Do not approve production use until the above browser, Auth, and hosting checks are completed and any localStorage architecture decision is reviewed separately.

## Change authorization confirmation

No backend, database, mobile, production, or environment resources were modified. No commit, push, deployment, or publication occurred. Existing working-tree changes were preserved.


## Final remediation — malformed fragments and bilingual error messages

**Status: CONDITIONAL PASS** — both source-level items are implemented and local checks pass. Browser-level verification remains outstanding.

### Malformed fragment cleanup

`decodeFragmentPart()` now decodes the name separately from the value so a malformed value on a recognized flow key can be rejected. `cleanFragment()` drops components with invalid percent encoding as well as sensitive flow keys. `captureFlowTokens()` calls `replaceState()` for malformed-only fragments even when there are no valid token entries, retaining valid unrelated query and fragment components. Malformed values attached to `token`, `accept_invite`, or `reset_token` invalidate the handoff. Duplicate/conflicting checks and the existing token format validation remain. History cleanup continues to pass the existing `history.state` through unchanged.

Regression coverage includes `%ZZ`, incomplete percent escapes, malformed names, malformed values, malformed-only fragments, valid unrelated fragments/query parameters, removal of sensitive flow parameters, valid invitation/reset fragment flows, state preservation, and existing duplicate/conflict cases.

### Unified bilingual user-facing errors

`createUserErrorMapper()` centralizes safe display mapping while leaving `error.code` intact for caller logic. It maps known application/Auth codes and selected safe local browser/validation errors to message keys; the app resolves these through its current `t()` language setting and the bilingual `USER_ERROR_MESSAGES` dictionary. Unknown text receives the translated generic message. The API boundary maps network exceptions to a safe `network_error` code and strips raw response diagnostics before error handlers see them. `openForm`, page errors, profile, justification, upload, schedule, passkey, attendance, login, invitation, and reset flows use the mapper; HTML escaping remains at the rendering sinks. Existing report date validation messages remain localized.

Invitation/reset tokens are kept in memory for captured links and are no longer inserted into visible text or input value attributes. Manually supplied tokens use masked password inputs. Bridge pages no longer display the token; the mobile deep-link target is still constructed only on user action and retains the existing `asbworkforce://auth/{flow}?token=...` format. Error messages use fixed translations, so unknown backend diagnostics and embedded token text are not echoed.

### Files changed by the final remediation

- `web/core.mjs` — malformed component handling and language-independent error mapping/code classification.
- `web/core.test.mjs` — malformed fragment, bilingual mapper, diagnostic redaction, and token display regression tests.
- `web/app.js` — translator integration and consistent localized error rendering; tokens remain in memory for captured links; safe network error classification.
- `web/errors.mjs` — bilingual user-facing security/error messages.
- `web/build.mjs` — includes the new shared message module in the static build.
- `web/link.js` — no visible bridge token output.
- `web/accept-invite/index.html` and `web/reset-password/index.html` — remove visible copy-token fallback and offer web continuation.
- `documentation/PHASE7_SECURITY_REMEDIATION_REPORT.md` — this final section.

All earlier dirty files and untracked documents were preserved. No backend, database, migration, RLS, RPC, Edge Function, mobile, environment, or production hosting file/resource was changed.

### Final local verification

| Command | Result |
|---|---|
| `cd web && npm test` | **PASS** — 26 tests passed, 0 failed. |
| `cd web && node --check app.js && node --check core.mjs && node --check link.js` | **PASS** — all checks exited successfully. |
| `cd web && npm run build` | **PASS** — static build generated locally, including `errors.mjs`. |
| `git diff --check` | **PASS** — no whitespace errors. |

The broader syntax command also checks `core.test.mjs` and `build.mjs`; both passed. One supplementary invocation initially ran from the repository root with `web`-relative filenames and exited with `MODULE_NOT_FOUND`; rerunning those checks from `web/` succeeded. This was a working-directory error, not a source failure. No browser, live Supabase/Auth, or production tests were run. The invitation/reset link rendering and native app handoff need browser/device verification. Existing legacy email URLs with query tokens still contain the token on the initial legacy bridge request for compatibility; JavaScript cleans the current history URL after loading. The token remains in memory for web submission, and in the clicked native deep-link URL for the required mobile handoff.

### Final security/change confirmation

No raw backend diagnostics or tokens are rendered by the updated error and token-page flows at source level. Browser verification is still outstanding. No backend, database, mobile, environment, or production resource was changed. No commit, push, deployment, or publication occurred.

## Browser Verification — Phase 7 follow-up

**Result: BLOCKED for browser-level verification.** Read-only tooling discovery found no browser automation configuration, browser automation dependency, or installed browser executable in the workspace. No browser/version was available to run these cases. The source regression suite remains separate evidence and is not reported as browser verification.

An attempt to serve `web/dist` with Python's static server bound to `127.0.0.1:4173` was blocked by the environment (`PermissionError: Operation not permitted`). No remote address was contacted. Static artifact checks did pass: `web/dist/errors.mjs`, `app.js`, `core.mjs`, `link.js`, and `index.html` exist, and Node imported the built `errors.mjs` successfully with both locale catalogs present. This does not verify browser MIME handling, module fetches, or console output.

| Required browser case | Result | Browser/version | Synthetic URL shape | Observed URL / visible token / request or Referer / console |
|---|---|---|---|---|
| Invitation fragment capture and cleanup before rendering | NOT TESTED | None available | `/?campaign=qa#accept_invite=<64-hex synthetic>` | Not observed; no browser/request/Referer/console evidence. |
| Reset fragment capture and cleanup before rendering | NOT TESTED | None available | `/?campaign=qa#reset_token=<64-hex synthetic>` | Not observed; no browser/request/Referer/console evidence. |
| Legacy invitation query compatibility and cleanup | NOT TESTED | None available | `/accept-invite/?token=<64-hex synthetic>&source=qa#panel` | Not observed; no browser/request/Referer/console evidence. |
| Legacy reset query compatibility and cleanup | NOT TESTED | None available | `/reset-password/?token=<64-hex synthetic>&source=qa#panel` | Not observed; no browser/request/Referer/console evidence. |
| Malformed percent-encoded fragment cleanup | NOT TESTED | None available | `/#accept_invite=%ZZ&panel=qa` | Not observed; no browser/request/Referer/console evidence. |
| Duplicate and conflicting token rejection | NOT TESTED | None available | `/?accept_invite=<64-hex synthetic>&reset_token=<64-hex synthetic>` | Not observed; no browser/request/Referer/console evidence. |
| Unrelated query and fragment parameter preservation | NOT TESTED | None available | `/?campaign=qa#panel=one&accept_invite=<64-hex synthetic>` | Not observed; no browser/request/Referer/console evidence. |
| History state and back/forward behavior | NOT TESTED | None available | Same fragment and legacy shapes above | Not observed; no browser history evidence. Unit helper tests cover passing `history.state`, not actual navigation. |
| Token absent from visible page text | NOT TESTED | None available | Invitation/reset fragment shapes above | DOM not observed. |
| Captured token absent from invitation/reset input value attributes | NOT TESTED | None available | Invitation/reset fragment shapes above | DOM not observed. Source tests check the captured-token form source path. |
| No token-bearing anchor `href` generated | NOT TESTED | None available | Bridge URLs above | DOM not observed. Source tests check bridge/form source. |
| English and Arabic error display | NOT TESTED | None available | Local app, no token required | DOM not observed. Unit tests exercise mapped English/Arabic messages, not rendered browser UI. |
| Built `errors.mjs` and required modules served by static output | NOT TESTED in browser | None available | `http://127.0.0.1:4173/` was not reachable because local binding was denied | Node import and file-presence checks PASS; HTTP/MIME behavior not observed. |
| Console errors and failed local module requests | NOT TESTED | None available | Local static build | No browser console or Network panel available. |

### Manual browser verification steps

Run these steps against the local build only, using a current Chrome, Firefox, Safari, or Edge browser. Do not use real links or production accounts. For each flow, generate a fresh 64-character hexadecimal string in a local shell or DevTools memory and do not paste it into reports, screenshots, logs, or shared console history.

1. From `web/`, run `npm run build`. In a local terminal where loopback binding is allowed, serve only the generated static directory: `cd dist && python3 -m http.server 4173 --bind 127.0.0.1`. Open DevTools Network and Console, then visit `http://127.0.0.1:4173/` to confirm `app.js`, `core.mjs`, and `errors.mjs` return successfully with JavaScript module MIME types and no console errors.
2. Visit `http://127.0.0.1:4173/?campaign=qa#accept_invite=<synthetic-64-hex>`. Before interacting with the page, verify the address bar no longer contains `accept_invite` or the synthetic token, `campaign=qa` remains, page text contains no token, and no input value or anchor `href` contains it. In Network, verify the initial `/` request URL and its Referer omit the fragment/token.
3. Repeat with `#reset_token=<synthetic-64-hex>`. Verify the reset flow appears and the same cleanup/leakage checks pass.
4. Open `/accept-invite/?token=<synthetic-64-hex>&source=qa#panel` and `/reset-password/?token=<synthetic-64-hex>&source=qa#panel`. Verify the bridge URL cleans the `token` query while retaining `source=qa` and `#panel`. Click **Continue on web** and verify the SPA cleans the handoff token from its URL before rendering. Do not click **Open the app** on a workstation without the app installed; that would test native handoff, not web behavior.
5. Visit `/#accept_invite=%ZZ&panel=qa`; verify the malformed component disappears while `panel=qa` remains. Repeat with duplicate keys and mixed invite/reset keys; verify the flow is rejected and no token remains in the address bar or DOM.
6. Use the browser history API in DevTools with a harmless marker in `history.state`, then repeat a token cleanup. Confirm the marker survives. Exercise Back and Forward and verify no token-bearing page state is restored.
7. Test bilingual messages on the local page or with a local test session: select English and Arabic, trigger known errors such as invalid passkey challenge and OFF-day response, and verify understandable translated text. Inject a harmless diagnostic string containing HTML/SQL/stack-like text through a local test harness and confirm only the safe generic message renders. Do not call Supabase.
8. Inspect DOM text, `input.value`/`value` attributes, and all `a[href]` values using only the synthetic token. Confirm none contain it. Check Network and Referer values and Console; record browser/version and results without copying any token value.

No reproducible browser defect was established, so no source file was changed during this verification-only follow-up. No backend, database, mobile, environment, or production resources were changed. No commit, push, or deployment occurred.
