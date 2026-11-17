# Deployment record: migrations 0014-0018 and Edge Functions (COMPLETED)

Target (owner-confirmed): Supabase project `ksxyvuxjnrmyyigwdbdh` (`https://ksxyvuxjnrmyyigwdbdh.supabase.co`). All steps below were executed and verified; the evidence is listed.

## Order and evidence

| Step | Result | Evidence |
|---|---|---|
| Pre-flight | Project identity confirmed; 17 live function bodies fingerprinted against the repository: 16 identical (the only difference, `write_audit_as`, is not modified by these changes) | `md5(prosrc)` comparison |
| Dry run of 0014-0018 in one rolled-back transaction | **56 / 56 checks PASS**; it found a real `citext` vs `text` bug in `rpc_attendance_report` (fixed with explicit casts before applying) | execute_sql error-message result; afterwards no helper functions, no new RPCs, no test rows |
| 0014 `fix_attendance_policy_update_where` | **Applied**, version `20261114204552` | live body md5 equals the repository file; `where id` present |
| 0015 `schedule_authorization` | **Applied**, version `20261114205517` | 3 policies use the schedule helpers; `svc_*` executable only by `service_role`; `caller_can_access_store` unchanged (same md5) |
| 0016 `schedule_cell_edit_and_month_view` | **Applied**, version `20261114205544` | history trigger and columns present |
| 0017 `dashboard_and_report_rpcs` | **Applied**, version `20261115014024` | fingerprint match |
| 0018 `update_my_profile` | **Applied**, version `20261115014030` | fingerprint match |
| Post-deploy fingerprints | **20 / 20 function bodies byte-identical** to the repository files (3 differed only by blank lines at first; repository files were normalized and re-verified) | `database/deploy/20_post_deploy_verify.sql` |
| Live authorization matrix (after deployment, rolled back) | **56 / 56 PASS** for master, area manager, store manager, employee | see "What the matrix proves" |
| Data after the tests | unchanged: no helper functions, no test area, 0 schedule entries/uploads/history, employee display name unchanged, attendance policy values and `updated_at` unchanged | read-only query |
| Edge Function `schedule-import` | **Deployed v4**, ACTIVE, `verify_jwt = true` | deployed source re-read: authorize-before-parse, localized issue codes, summary, zero-padded Staff ID handling present |
| Edge Function `attendance-api` | **Deployed v10**, ACTIVE, `verify_jwt = true` | live v9 differed from the repository only by a comment and the intended counter fail-closed change |
| Security advisor | no new `anon` exposure; the only new `authenticated`-executable functions are the 5 intended client RPCs (each authorizes internally) | `get_advisors` |

Other functions were not touched (`auth-login`, `accept-invitation`, `request-password-reset`, `reset-password` keep their existing `verify_jwt = false`, which they need because users call them before signing in).

## What the matrix proves (live, real accounts, real data, rolled back)
Master/HR: 0 schedule entries, uploads and history readable; cannot call roster, upload, confirm, cancel, cell edit or month view. Area Manager: reads own-area entries only, month view read-only (`can_manage=false`), upload, confirm, cancel and edit denied. Store Manager: own store only; upload (lower-case staff id, spaced `am` code), confirm, cell edit with case-insensitive codes, stale rejection, unknown code rejection, past date rejection, clear, append-only history. Employee: own schedule only, no history, no direct write. Attendance policy: Master saves, others denied, CHECK constraints intact. Dashboard/report: employees denied, Master gets no schedule-derived metrics, range limit enforced. Profile: only display name and phone change, roles untouched. Area/branch creation: Master allowed, Area Manager (area) and Store Manager (branch) denied.

## NOT verified (honest limits)
- No real HTTP call to the two deployed Edge Functions was made (no user tokens available): their runtime behavior, the passkey flow and GPS check-in were not exercised end to end. `attendance_events` is still empty.
- The mobile app was not run on a device; the Android bundle compiles (Metro/Hermes export) and unit tests pass.
- `0` real schedule data exists yet; the original failed Excel files were never provided, so the historical rejection cause stays unconfirmed (probable cause: no shift codes were configured at the time; only `AM` exists today).

## Migration history note
The tool recorded these migrations under the versions above, while the repository files are named `20261113000014`..`000018`. If you use `supabase db push` later, reconcile once per migration, for example:
```
supabase migration repair --status reverted 20261114204552 20261114205517 20261114205544 20261115014024 20261115014030 --project-ref ksxyvuxjnrmyyigwdbdh
supabase migration repair --status applied  20261113000014 20261113000015 20261113000016 20261113000017 20261113000018 --project-ref ksxyvuxjnrmyyigwdbdh
```

## Rollback
Reverse SQL is in the header of each migration file; previous Edge Function versions (v3, v9) are kept by Supabase and can be redeployed from the dashboard.
