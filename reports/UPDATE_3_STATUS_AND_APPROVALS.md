# Update 3: implementation status and the exact production changes awaiting your approval

Nothing in this round was applied to Supabase, deployed, committed or built. Statuses: PASS / BLOCKED / NOT VERIFIED.

## Evidence (actually executed)
Mobile unit tests 96/96 (Node shim; Jest cannot start offline), Edge Function logic tests 42/42 (including an XLSX round trip and passkey-login helpers), TypeScript 0 errors, Android bundle exports. The generated XLSX opened and exported correctly in LibreOffice. **No SQL was executed (no Postgres here; production execution needs your approval), no device test was possible, no package could be installed (npm registry unreachable).**

## Your five decisions
| # | Decision | Status |
|---|---|---|
| 1 | Add User only on Employees, Branches, Areas; no Dashboard button, no separate page; one shared implementation | PASS (code, nav tests). One `AddUserButton` opens one dialog; the `/main/invite` page and its menu entries are gone. |
| 2 | Store Manager adds/invites only within own branch; Area Manager adds/removes only within own area | Add/invite: NOT VERIFIED on device, server rules already live (verified earlier). Suspend/remove: written (0024), NOT APPLIED. |
| 3 | Dashboards: no Quick Actions; HR by Areas/Branches/Employees; AM own area; SM own branch; Employee personal | Code done; backend RPC 0019 NOT APPLIED, so the segments block shows an error until approved. |
| 4 | OFF: separate monthly non-working status, no absence or lateness, check-in blocked | Validator, codes, UI and tests PASS (Node); database part 0020 NOT APPLIED; Excel upload needs the redeployed `schedule-import`. |
| 5 | Dependencies, AI, passkey login, justification workflow | See below. |

## Dependencies (decision 5)
Notifications, file-saving and sharing packages could **not** be installed or compatibility-checked: the npm registry is unreachable here, and adding them to `package.json` without updating `package-lock.json` would break your `npm ci`. Therefore:
- XLSX: dependency-free writer built and verified (round trip + LibreOffice). Delivery of the file to the user needs `expo-file-system` and `expo-sharing`. The export buttons are disabled until you run `npx expo install expo-file-system expo-sharing` and replace `src/lib/exportFile.ts` with `integration-pending/exportFile.expo.ts` (adapter prepared, NOT compiled or tested). CSV sharing works today.
- Reminders: the planning logic (Cairo time incl. daylight saving, overnight shifts, limits) is built and tested; the device adapter `integration-pending/reminders.expo.ts` needs `npx expo install expo-notifications` and is NOT tested. Reminders are local notifications from the user's own schedule, so no server push or secret is required; Android 13+ asks for notification permission.
- AI: **inspected: the project has no AI integration** (no provider code, no secret, no Edge Function). I added none. The AI Analysis workbook contains database facts and calculations only, and states that no AI provider is approved; no reasons for lateness are inferred.

## Production changes needing your explicit approval (exact list)
Migration files are in `database/supabase/migrations/`; each header lists its exact changes and rollback. Recommended order: dry run (`database/deploy/30_dry_run_batch2.sql`, rolled back, UNTESTED harness) then apply one by one, verifying with `database/deploy/40_post_deploy_verify_batch2.sql`.
| File | Change | Touches existing objects? |
|---|---|---|
| 0019 dashboard_segments | new function `rpc_dashboard_segments` | no |
| 0020 off_shift | alters 2 CHECK constraints (adds OFF); replaces 4 functions incl. `app_private.att_evaluate` (one changed line: DAY_OFF) | **yes: attendance core** (live bodies verified identical to the repo before deriving) |
| 0021 excuses_workflow | 7 new columns and a changed kind CHECK on `business_justifications`; new table `justification_events`; 5 new RPCs | additive, one CHECK rewritten |
| 0022 report_excuses | new function | no |
| 0023 passkey_login | new table + 4 service-only functions | no |
| 0024 user_status | new function `rpc_set_user_status` | no |
Edge Functions: redeploy `schedule-import` (OFF in the validator); **new** `passkey-login` with **`verify_jwt = false`** (it is a pre-login endpoint; it verifies the passkey signature, user verification, counter, single-use challenge, rate-limits by IP and creates the session server-side). Passkey login stays hidden in the app until you set `EXPO_PUBLIC_PASSKEY_LOGIN=1` after deployment. No secrets are added (it reuses `PASSKEY_RP_ID` and `PASSKEY_EXPECTED_ORIGINS`).

## Business rules I assumed (tell me if wrong)
- Approving an excuse records a decision only; it does not recalculate attendance.
- Excuses: employees and store managers submit (last 30 days, not future); store manager decides employee excuses of own branch or escalates; area manager decides escalated ones and store managers' own. HR has no approval role.
- "Remove user" is a soft removal (access revoked, history kept, not reversible from the app).
- Area Manager menu has no attendance page; Store Manager attendance = own check-in and history.

## Not done / not verified
Weekday shift settings table (Saturday-Wednesday vs Thursday vs Friday) and monthly OFF configuration in a row-based shift table: NOT STARTED, because it changes how shift times are evaluated (attendance core) and needs a design you approve first (proposal: a new table of per-weekday start/end overrides, `att_evaluate` reads it, default unchanged). Area assignment/upload for areas and branches: NOT STARTED. Visual checks, keyboard behavior, performance and every UI flow: NOT VERIFIED (no device).
