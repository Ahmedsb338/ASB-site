# ASB Workforce — Phase 9 Deployed Backend Contract Report

**Verdict: BLOCKED**
**Decision: BACKEND CONTRACT NOT VERIFIED**

## 1. Executive verdict

The initial Phase 9 audit incorrectly stopped after interpreting adjacent terminal output as a mismatched link. Phase 9.1 verified that `database/supabase/.temp/project-ref`, the `ref` field in `linked-project.json`, and the browser-config hostname all match `ksxyvuxjnrmyyigwdbdh`; the apparent `cli-latest` suffix was a sibling filename concatenated because the project-ref file has no trailing newline. Phase 9 resumed against the confirmed project reference.

The resumed audit attempted the explicitly read-only migration listing, Edge Function listing, and catalog `SELECT` queries. Each failed with a CLI transport error before returning remote metadata. Consequently, **no deployed migration ledger, effective RLS policy, RPC definition/grant, or Edge Function deployment state is verified**. Existing local reports and source are recorded only as local or historical evidence. They do not establish the current deployed contract.

## 2. Repository baseline and working tree

- Repository root: `/Users/t-box/Downloads/ASB-WORKFORCE-FINAL`
- Branch: `main`
- HEAD: `a37692b7cea20098ba8956fb25f5fbd0f19a0b65`
- Starting worktree already contained modified files: `web/accept-invite/index.html`, `web/app.css`, `web/app.js`, `web/build.mjs`, `web/core.mjs`, `web/core.test.mjs`, `web/link.js`, `web/reset-password/index.html`.
- Starting untracked files on the original Phase 9 turn: Phase 4, 5, 6, 7, and 8 reports; `WEB_FRONTEND_UPGRADE_AUDIT.md`; `WEB_FRONTEND_UPGRADE_IMPLEMENTATION.md`; and `web/errors.mjs`. Phase 9.1 subsequently added its identity diagnosis report; it was present at Phase 9 resume.
- All existing changes were preserved. The only file added for this phase is this report.

The Phase 8 report and prior deployment/security reports were reviewed. The prior deployment runbook reports historical success for migrations 0014–0018 and earlier Edge Function versions; it is not current read-only deployment evidence.

## 3. Supabase project identity

| Evidence | Value | Interpretation |
|---|---|---|
| Expected project ref from request | `ksxyvuxjnrmyyigwdbdh` | Required target. |
| Local CLI link file `database/supabase/.temp/project-ref` | `ksxyvuxjnrmyyigwdbdh` | Matches the required ref. |
| `database/supabase/.temp/linked-project.json` `ref` field | `ksxyvuxjnrmyyigwdbdh` | Matches the required ref. |
| Browser config URL host in `web/config.js` | `ksxyvuxjnrmyyigwdbdh.supabase.co` | Matches the expected project hostname. |
| `database/supabase/config.toml` `project_id` | `asb-workforce` | Local Supabase project identifier, not the expected remote reference. |

**Identity status: PASS.** The command `supabase --version` reported CLI `3.1.0`; all three local identity sources matched. Help text was inspected for `migration list`, `functions list`, and `db query --read-only` before their read-only forms were attempted. Remote metadata retrieval then failed with transport errors; the exact results are recorded in the Phase 9 resume addendum below. No alternate project or network workaround was used.

## 4. Connection and metadata retrieval evidence

- Remote migration ledger: **NOT RETRIEVED**.
- Remote RLS/policy catalog: **NOT RETRIEVED**.
- Remote function definitions, signatures, owners, or grants: **NOT RETRIEVED**.
- Edge Function deployment list/version/timestamps/source: **NOT RETRIEVED**.
- Runtime authorization or OFF/justification behavior: **NOT TESTED**.
- RPC and Edge Function invocations: **NONE**.

The CLI help identifies `supabase migration list --remote` as listing local migration files and remote migration history, `supabase functions list` as listing deployed function metadata, and `supabase db query --read-only` as running a query in a read-only transaction. Explicit commands were run only after the project refs matched. They failed at transport before returning metadata. No migration push/repair, DDL/DML, RPC, or Edge Function invocation was run.

## 5. Migration ledger comparison

Remote-recorded status for every item is **UNKNOWN** because the CLI transport failure prevented retrieval of the remote ledger. Local file presence below is repository evidence only.

| Local migration | Local file | Local header/status or known local relation | Remote recorded | Deployed objects verified |
|---|---:|---|---|---|
| `20261113000015_schedule_authorization.sql` | YES | Header says prepared locally/not applied and live definitions unverified. Historical runbook says 0015 was applied. This conflicts; neither proves current state. | UNKNOWN | NO |
| `20261116000020_off_shift.sql` | YES | Prepared locally/not applied; older OFF-in-`leave_status` design and `DAY_OFF` result. | UNKNOWN | NO |
| `20261116000021_excuses_workflow.sql` | YES | Legacy local excuse RPC contract; local report identifies missing required-note enforcement. | UNKNOWN | NO |
| `20261118000021_off_day_schedule_status.sql` | YES | Header says prepared locally/not applied; newer `is_off` design and `OFF_DAY` result. It is a later local OFF proposal than 0020. | UNKNOWN | NO |
| `20261118000022_justification_review_escalation.sql` | YES | Header says prepared locally/not applied; later local justification proposal with different review/escalation contract. | UNKNOWN | NO |
| Later role/admin migrations `20261117000025`–`20261117000028` | YES | Present locally; local source only. | UNKNOWN | NO |
| PIN migration `20261118000029` | YES | Present locally; local source only. | UNKNOWN | NO |
| Notification/device-token migration `20261118000030` | YES | Present locally; local source only. | UNKNOWN | NO |
| Passkey revocation migration `20261118000031` | YES | Present locally; local source only. | UNKNOWN | NO |

The repository also contains earlier attendance, schedule, invitations, profile, report, and passkey migrations. Their presence is not evidence that they were applied. No unlisted remote migration versions are inferred.

## 6. Effective RLS and role-policy matrix

All effective deployed policy names, expressions, forced-RLS state, grants, and runtime effects are **UNKNOWN**. Catalog `SELECT` queries were attempted through `supabase db query --read-only`, but transport errors prevented results.

| Role | Required boundary | Local/historical evidence only | Deployed result |
|---|---|---|---|
| Master / Company HR | Cannot view schedules; can read all justifications; cannot decide or escalate. | Local 0015 design denies Master schedule access. Newer local justification proposal states Master read-only. Phase 8 records web schedule route hidden and justification view blocked. | UNKNOWN |
| Area Manager | Assigned areas only; review eligible Store Manager and escalated employee cases only. | Local 0015 design scopes schedule viewing to assigned area. Local newer justification proposal describes reviewer scope. | UNKNOWN |
| Store Manager | Own store only; manage own schedule; review ordinary employee cases and escalate eligible cases. | Local 0015 design and upload RPC source describe own-store checks. Local justification proposals differ. | UNKNOWN |
| Employee | Own schedule and own justification submission/history; no review/decision. | Local SQL proposals describe own-record scoping; web justification page is blocked. | UNKNOWN |

Self-review, cross-store, cross-area, role-change, multi-role, and direct-call protections are **not verified deployed**. Catalog text, even if later retrieved, would still need authorized non-production behavior tests for effective access.

## 7. RPC signatures, definitions, owners, and grants

No deployed signature/body/owner/security mode/execute grant was retrieved. The following are therefore **UNVERIFIED DEPLOYED**; names are requested/local-source objects, not confirmed active remote objects. Local migration files contain definitions (for example, schedule signatures in migrations 0015/0016; attendance service definitions in 0012 and 0027; report/profile definitions in 0017/0018; and legacy/new justification generations in 0021/0022), but those local files cannot establish the active remote version:

| Function group | Examples | Deployed signature/body/grants |
|---|---|---|
| Schedule | `rpc_schedule_month`, `rpc_set_schedule_cell`, schedule list/history helpers | UNKNOWN |
| Schedule import | `svc_create_schedule_upload`, related roster/confirm/cancel services | UNKNOWN |
| Attendance | `svc_profile_id`, `svc_attendance_precheck`, `svc_record_attendance`, `app_private.att_evaluate` | UNKNOWN |
| Justifications | legacy `rpc_list_excuses`, `rpc_submit_excuse`, `rpc_decide_excuse`, `rpc_escalate_excuse`; newer local review/escalation proposals | UNKNOWN |
| Organization/invitations | create/list/admin/invitation RPCs | UNKNOWN |
| Reporting/profile/security | attendance reports, profile update, passkey/PIN operations | UNKNOWN |

Phase 8 source review observed that the local `attendance-api` Edge Function validates the caller via Auth and resolves a profile before calling attendance service RPCs. That is **LOCAL ONLY**, not deployed enforcement. No function was called in Phase 9.

## 8. Edge Function deployment matrix

The previously reviewed local functions exist in the repository, but current deployment metadata could not be retrieved because of transport errors.

| Function | Local source | Deployment exists/version/time | Deployed source match |
|---|---:|---|---|
| `attendance-api` | YES | UNKNOWN | UNKNOWN |
| `schedule-import` | YES | UNKNOWN | UNKNOWN |
| `invite-user` | YES | UNKNOWN | UNKNOWN |
| `accept-invitation` | YES | UNKNOWN | UNKNOWN |
| `reset-password` | YES | UNKNOWN | UNKNOWN |
| `passkey-login` | YES | UNKNOWN | UNKNOWN |
| `pin-api` | YES | UNKNOWN | UNKNOWN |
| `user-admin` | YES | UNKNOWN | UNKNOWN |

The deployment runbook's older statements about `attendance-api` v10 and `schedule-import` v4 are **HISTORICAL EVIDENCE** only. No current active version, timestamp, `verify_jwt` state, or deployed source equality is claimed.

## 9. OFF contract conclusion

**Status: UNVERIFIED DEPLOYED.** Local generations conflict:

- Older local migration 0020 uses `leave_status = 'OFF'` and returns `DAY_OFF`.
- Later local migration 0021 uses a distinct `is_off` representation and returns `OFF_DAY`; its header explicitly says it is not applied.
- Web source recognizes both result/column forms and disables OFF schedule writes, but client compatibility code cannot establish the active backend representation.
- Deployed schedule column(s), active schedule/attendance function definitions, check-in or check-out behavior, and canonical result are unknown. No runtime call or write was made.

Whether OFF is distinct from leave, absence, lateness, and justification in the deployed database is also unknown. Local SQL proposals describe it as distinct; they do not prove deployment.

## 10. Justification contract conclusion

**Status: UNVERIFIED DEPLOYED.** The legacy local functions and newer prepared proposal differ. The prior Phase 8 audit records that the legacy `rpc_decide_excuse` and `rpc_escalate_excuse` accept null/blank-normalized notes without a required-note rejection, while the later proposal is marked not applied and changes the review function contract. No current remote definitions or grants are available.

Consequently employee submission scope, Store Manager own-store review/escalation scope, Area Manager assigned-area review, non-empty rejection/escalation comments, whitespace handling, Master read-only access, self-review prohibition, status transitions, cross-scope denial, and notification event scope are all **UNKNOWN DEPLOYED**. No justification was submitted or changed.

## 11. Approved role matrix comparison

| Rule | Local/historical source comparison | Deployed conclusion |
|---|---|---|
| Master cannot view schedules | Proposed in local 0015; runbook historically claims 0015 applied. | UNKNOWN |
| Area Manager assigned areas only | Proposed in local schedule/justification contracts. | UNKNOWN |
| Store Manager own store only | Proposed in local schedule/import contracts. | UNKNOWN |
| Employee own schedule only | Proposed in local schedule contract. | UNKNOWN |
| Master reads all justifications but cannot decide/escalate | Stated in newer local justification proposal, marked not applied. | UNKNOWN |
| Required rejection/escalation comments | Legacy local RPC gap; later local proposal addresses it. | UNKNOWN |
| No self-review/cross-scope action | Local proposed helper logic only. | UNKNOWN |
| Attendance identity anchored to authenticated profile | Local Edge Function resolves Auth user to profile before service calls. | UNKNOWN |

## 12. Confirmed discrepancies and blocked items

1. **CORRECTED:** CLI link-file, linked-project metadata, and browser-config refs match the expected project. The earlier mismatch was output concatenation, as documented in Phase 9.1.
2. **CONFIRMED local OFF contract divergence:** `DAY_OFF`/`leave_status` vs `OFF_DAY`/`is_off` generations exist locally.
3. **CONFIRMED local justification contract divergence:** legacy and newer prepared function names/contracts differ; the legacy local comment requirement is insufficient according to prior source audit.
4. **HISTORICAL ONLY:** deployment runbook reports prior migrations and function versions; it cannot satisfy this request for current state.
5. **BLOCKED:** all remote migration, catalog, RPC, grant, and Edge deployment verification due to CLI transport errors.
6. **NOT TESTED:** no runtime role isolation, attendance, OFF, or justification behavior; no RPC or Edge Function was invoked.

## 13. Recommended sequence (no remediation performed)

1. Retry the permitted read-only metadata operations only when the transport path is available; first reconfirm the project refs, which currently match.
2. Capture migration history, RLS enabled/forced state and expressions, function signatures/bodies/security mode/owner/grants, and current Edge Function metadata. Preserve query/command output without secrets.
3. Compare deployed state to local migrations and the approved role matrix. Resolve OFF and justification discrepancies based on actual deployed definitions, not file chronology alone.
4. Only after static verification, run authorized role-specific and OFF/justification behavioral tests in a non-production environment. Any backend changes remain separately approval-gated.

## 14. Change authorization confirmation

**PASS:** No explicit database write statement, migration change or repair, RPC invocation, Edge Function invocation or deployment, RLS/grant/Auth change, environment or secret inspection, application source change, commit, push, or production deployment occurred. The attempted migration listing failed during CLI login-role initialization with `TransportError`; no migration ledger was returned. No successful write result was reported, but the failed transport means remote state effects of the CLI's failed initialization cannot be independently inspected in this turn. Existing user changes were preserved. The only Phase 9 resume project-file change is this report.

## Final decision

**BACKEND CONTRACT NOT VERIFIED**

## Phase 9 resume addendum — read-only metadata attempts

### Identity recheck

Repository root, branch, HEAD, and pre-existing worktree were rechecked. Expected ref, `database/supabase/.temp/project-ref`, `database/supabase/.temp/linked-project.json` field `ref`, and the host ref in `web/config.js` all equaled `ksxyvuxjnrmyyigwdbdh`. CLI version was `3.1.0`. No `.env` or key value was read. This supersedes the incorrect identity-mismatch statement from the original Phase 9 section above; see `documentation/PHASE9_1_PROJECT_IDENTITY_DIAGNOSIS.md`.

### Commands and results

Before invocation, `supabase migration list --help`, `supabase functions list --help`, and `supabase db query --help` were inspected. The query command's help explicitly states that `--read-only` runs the statement in a read-only transaction. The queries sent were only `SELECT` statements against system catalogs / `to_regclass`; no application functions were called.

| Command | Result | Safe error evidence |
|---|---|---|
| `supabase migration list --remote=ksxyvuxjnrmyyigwdbdh --workdir database --output-format json` | BLOCKED; exit 1, no migration rows | CLI error code `DbConfigLoginRoleNetworkError`; message `failed to initialise login role: TransportError`. It began target initialization and returned no ledger. |
| `supabase functions list --remote=ksxyvuxjnrmyyigwdbdh --workdir database --output-format json` | BLOCKED; exit 1, no function rows | CLI error code `FunctionsListNetworkError`; message `failed to list functions: TransportError`. |
| `supabase db query --remote=ksxyvuxjnrmyyigwdbdh --read-only --workdir database --output-format json "SELECT to_regclass('supabase_migrations.schema_migrations')"` | BLOCKED; exit 1, no result | CLI error code `DbQueryExecError`; `HttpClientError: Transport error (POST https://api.supabase.com/v1/projects/ksxyvuxjnrmyyigwdbdh/database/query)`. |
| Read-only catalog `SELECT` for relevant `public` table RLS/policies | BLOCKED; exit 1, no result | Same `DbQueryExecError` / `HttpClientError: Transport error` on the database query endpoint. |
| Read-only catalog `SELECT` for requested function signatures, owners, security-definer flags, and ACLs | BLOCKED; exit 1, no result | Same `DbQueryExecError` / `HttpClientError: Transport error` on the database query endpoint. |

The evidence identifies a CLI/API transport failure, not a specific DNS, IPv6, TLS, authentication, permission, or missing-resource failure. No alternate DNS resolver, SSL setting, credential, project, or network path was tried. Migration listing stopped during login-role initialization; there is no successful write response, and no SQL write was submitted. Because remote access failed, no independent query could verify remote state after that CLI initialization error.

### Updated evidence classification

- **VERIFIED REMOTE:** project identity target used in the failed requests was the expected ref. No database contract object was returned, so no policy/function/migration/Edge deployment property is verified.
- **LOCAL ONLY:** repository migrations and function source remain the evidence summarized in sections 5–11; local source contracts are not equated with deployed contracts.
- **BLOCKED:** migration ledger, effective RLS/policies/grants, deployed RPC bodies/signatures, Edge Function versions/timestamps/source, and OFF/justification definitions.
- **UNTESTED:** runtime authorization, attendance/OFF outcomes, and justification workflow behavior; no function was invoked.

### Resume restrictions confirmation

No migration push/repair, DDL/DML, RPC execution, Edge Function invocation/deployment, RLS/grant/Auth change, secret inspection, source change, commit, push, or deployment occurred. Only the explicitly requested metadata listing commands and read-only `SELECT` catalog attempts were issued. Existing working-tree changes were preserved.
