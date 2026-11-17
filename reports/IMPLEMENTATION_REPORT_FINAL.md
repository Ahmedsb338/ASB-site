# ASB Workforce: implementation report (final package)

> **Deployment update (final package):** migrations **0014-0018 are applied** and verified (20/20 function bodies identical to the repository, live four-role authorization matrix 56/56 PASS, data intact), and Edge Functions **`schedule-import` v4 and `attendance-api` v10 are deployed** with JWT verification on. Not verified: runtime HTTP behavior of the two functions, the passkey/GPS flow, and the app on a device. Details and evidence: `documentation/DEPLOYMENT_RUNBOOK.md`.

(The rest of this report is the earlier implementation report and remains accurate; its "archive/patch" wording is superseded by this single package.)

Scope of this work: **local source changes and local migration files only.** Nothing was applied to Supabase, no SQL was executed (including SELECTs), no Edge Function was deployed, no secret or setting changed, nothing committed or pushed, no APK built. The supplied project was edited in a scratch copy; the changes are delivered as `asb-local-changes.zip` (49 files, original folder layout) and `asb-modified-files.patch` (review diff of the 17 modified files).

Status labels: PASS / CONDITIONAL PASS / BLOCKED / NOT VERIFIED / NOT AUTHORIZED.

## 1. What was actually executed (evidence)

| Check | Command / method | Result |
|---|---|---|
| TypeScript, whole mobile project incl. tests | `npx tsc --noEmit` | Baseline: 89 error lines (2 in `src/app/_layout.tsx`, the rest Jest-global typing in tests). After: **0 errors** |
| Mobile unit tests | Jest could not start in this sandbox (`jest-expo` preset missing from the Mac-installed `node_modules`, offline), in the baseline as well. I ran the same test files through a small `node:test` shim kept outside the project (`/home/claude/shim`). | **65 / 65 passed** (baseline: 19 existing tests in `roles` and `validation`, which Jest could not run here; 46 are new: identity 6, navigation 15, schedule codes 13, issue text 6, CSV 6) |
| Edge Function logic tests (Node, `--experimental-strip-types`) | `schedule_grid.test.ts`, `xlsx_reader.test.ts` | **31 / 31 passed** (`schedule_grid` 23, of which 10 are new; `xlsx_reader` 8, unchanged) |
| SQL migrations and pgTAP tests (`002`–`006`) | **Not executed.** No Postgres in the sandbox, no SQL authorized. | NOT VERIFIED |
| ESLint, Expo Doctor, EAS/Android build | Not run (offline, no linter script). | NOT VERIFIED |
| App rendered on a device or emulator | Not possible here. UI was checked by type checking and logic tests only. | NOT VERIFIED |

Preserved work: `src/screens/store-manager/StoreManagerHome.tsx` is byte-identical to the supplied copy (its uncommitted change is intact; it is no longer imported by any route).

## 2. Phases completed

| Phase | Status | Notes |
|---|---|---|
| 0 Baseline | PASS | Working copy confirmed, git state recorded (`HEAD 33c3e3f`, 1 uncommitted file), tsc/tests baselined, routes and migrations listed. Source of truth: the supplied zip. GitHub repos were not accessed. |
| 1 Login flicker | CONDITIONAL PASS | State machine implemented and unit-tested; not exercised on a device. |
| 2 Attendance Policy | CONDITIONAL PASS (file prepared) | `0014` adds `where id` and a row-count check. Live definition not compared. |
| 3 Schedule authorization | CONDITIONAL PASS (files prepared) | `0015` + Edge Function. Not applied or executed. |
| 4 Upload reliability and cell editing | CONDITIONAL PASS | Validator and tests done; `0016` prepared; screens written. |
| 5 UI/UX | CONDITIONAL PASS | Shell, drawer, bottom tabs, pages written; not rendered. |
| 6 Dashboard and reports | CONDITIONAL PASS / BLOCKED parts | Dashboard and report RPC (`0017`) prepared; XLSX and AI blocked. |
| 7 Hardening | CONDITIONAL PASS | Counter fail-closed, tsc/Jest typing fixed. CORS, overnight, DST not changed (see 9). |

## 3. Changed and new files

Modified (17): `database/supabase/functions/attendance-api/index.ts` (passkey counter update now fails closed), `.../schedule-import/grid.ts` and `index.ts`, `.../tests/functions/schedule_grid.test.ts`, `mobile-app/src/app/_layout.tsx`, `src/app/main/{areas,attendance-settings,index,invitations,invite,schedule-upload,stores}.tsx`, `src/auth/AuthProvider.tsx`, `src/localization/{ar,en}.ts`, `src/screens/employee/MyScheduleCard.tsx`, `tsconfig.json`.

New: migrations `20261113000014`–`000018`; pgTAP `002`–`006`; `src/auth/identity.ts`, `src/navigation/config.ts`, `src/components/{AppShell,Icon}.tsx`, `src/screens/DashboardView.tsx`, `src/utils/{csv,issueText,scheduleCodes}.ts`, screens `main/{_layout,area-new,store-new,attendance,employees,profile,reports,schedule,settings}.tsx`, and 5 new mobile test files.

## 4. Migration files prepared, NOT applied (apply in numeric order, each after review)

| File | Purpose | Live comparison needed first |
|---|---|---|
| `0014_fix_attendance_policy_update_where` | `rpc_set_attendance_policy`: `where id` + row-count check, same signature, ACL unchanged | Yes: compare the live function body (two live-only migrations exist) |
| `0015_schedule_authorization` | New schedule-only helpers, `normalize_schedule_code`, replaces 3 RLS policies, 4 `svc_*` functions, `rpc_list_schedule_uploads`. Master: nothing; Area Manager: read; Store Manager: own store. `caller_can_access_store` untouched. | Yes: bodies were copied from `0013`; a mechanical diff shows only the authorization lines changed, but live bodies are unverified |
| `0016_schedule_cell_edit_and_month_view` | `rpc_set_schedule_cell`, `rpc_schedule_month`, history columns, append-only trigger | Depends on 0015 |
| `0017_dashboard_and_report_rpcs` | `rpc_dashboard_summary`, `rpc_attendance_report` | Depends on 0015; larger SQL, highest syntax risk |
| `0018_update_my_profile` | `rpc_update_my_profile` (display name and phone only) | None |

Rollback for each is written in the header of its file. **Until they are applied, the new schedule, dashboard, attendance-monitoring, reports and profile screens will show errors**, and the Attendance Policy save still fails. Deploy the migrations before or together with the app.

## 5. Final authorization matrix

| | Master (HR) | Area Manager | Store Manager | Employee |
|---|---|---|---|---|
| View schedules | DENIED | assigned area, read-only | own store | own only |
| Upload/replace Excel | DENIED | DENIED | own store | DENIED |
| Edit one cell | DENIED | DENIED | own store | DENIED |
| Schedule route, menu, tab | none | view only | view, upload, edit | own schedule |
| Add Area | allowed | no | no | no |
| Add Branch | allowed | own area | no | no |

Enforced in: RLS (`schedule_select`, `uploads_select`, `history_select`), RPCs (`svc_*`, `rpc_set_schedule_cell`, `rpc_schedule_month`, `rpc_list_schedule_uploads`), the `schedule-import` Edge Function (authorizes before it decodes or parses the file), the route table and menus. A profile holding an active `master` role is denied schedule access even if it also holds another role or an employee row. History rows are readable by managers only (employees cannot read history).

## 6. Schedule codes, upload and cell editing

- One canonical rule everywhere: trim, uppercase, spaces and hyphens become `_`, edge underscores removed. Implemented in `grid.ts` (`normCode`), `src/utils/scheduleCodes.ts` and SQL `app_private.normalize_schedule_code`. Supported codes: `AM, PM, BETWEEN, SUPPORT_AM, SUPPORT_PM, SUPPORT_BETWEEN, FULL, ANNUAL_LEAVE, SICK_LEAVE`.
- Codes are shown exactly as stored in both languages. The employee schedule card previously altered leave codes (translated label, underscores removed); that is fixed. `displayScheduleCode()` has no language argument by design.
- Unknown or inactive codes are rejected with a localized message and the typed code; nothing is auto-created.
- Excel diagnostics now return row, column, staff id, date, value and code; the client shows a localized explanation and a corrective action per code, plus a grouped summary ("30 cells use codes that are not configured: PM"). Audit rows keep counts per code and up to 10 distinct unrecognized codes, never staff ids or cell contents.
- Leading zeros: a numeric Staff ID cell (Excel dropped zeros) is matched only when exactly one employee fits, with a warning; ambiguous matches are errors; text cells are never padded implicitly.
- Cell edit (`rpc_set_schedule_cell`): own-store Store Manager only; foreign and unknown employee give the same 42501; optimistic concurrency (`STALE_ENTRY`); blocked if any attendance exists for that employee and date (`HAS_ATTENDANCE`); append-only before/after history; advisory lock per employee and date; audit event with ids and codes only. **Decision made on your behalf:** past business dates (Cairo) are rejected (`DATE_IN_PAST`) because editing the past would silently change attendance results. Tell me if you want that relaxed.
- The historical failed uploads: exact rejected cells remain NOT VERIFIED (files not supplied). Database evidence shows no shift existed when both uploads ran; that is a probable cause, not a confirmed one.

## 7. UI/UX implemented (written, not rendered)

Header with menu, brand, language icon, theme icon (no reload), profile and sign-out icons; role-specific drawer (slides from the start edge, RTL-aware, reduced-motion aware); role-specific bottom tabs (max 5); default-deny route guard; pages: Dashboard/Home, Employees, Areas (Add Area), Branches (Add Branch), Attendance (own history or today's monitoring), Schedule (monthly grid, edit modal, legend, saved/pending/rejected/modified states), Upload, Attendance Policy (existing), Reports, Profile, Settings. Add Area / Add Branch are visible buttons on the HR dashboard, Areas and Branches screens, each opening a dedicated form; lists refresh on return with a localized success message.

Deviations and future modules: Requests, Approvals, Excuses, Attendance correction, Payroll policies, Import/Export and Notifications from the reference have no backend and were **not** built or shown. The reference's clipped labels and footer collisions were not reproduced. Language change still restarts the screen once (React Native cannot flip layout direction without a reload).

## 8. Dashboard and reports

Dashboard and report data come only from `rpc_dashboard_summary` and `rpc_attendance_report` (role-scoped on the server, Cairo business date). Tiles are tagged as database facts or calculated; the schedule-derived tiles (scheduled, absent, on leave) are computed only for roles that can view schedules and are reported as unavailable for HR. The report lists attendance rows only (absences are not listed because they need schedule data); shift code is hidden for HR. CSV export neutralizes formula injection.

## 9. Security review and items not changed

| Item | Result |
|---|---|
| Passkey counter update | Fixed: failure now returns 500 before recording attendance (fail closed). Not run. |
| Challenge expiry and single use, credential ownership, UV, signature check, geolocation | Reviewed in source (previous audit); unchanged. CONDITIONAL PASS, no device test. |
| Overnight selection edge case (after midnight with another entry on the new date) | **Not changed**: it needs a change to `0012` attendance logic and an owner decision. NOT VERIFIED. |
| Cairo DST / timezone data version | NOT VERIFIED (needs live SQL). |
| CORS `*` on Edge Functions | **Not changed.** `package.json` has an `expo start --web` script, so I cannot prove no supported browser client exists. |
| Secrets | No keys added or logged; service-role key still absent from the app. |

## 10. Blocked or missing

- **BLOCKED:** icon library and Cairo font. The project has neither (the `Cairo` match in the repo is the timezone `Africa/Cairo`). I drew icons from Views and use system fonts; adding `@expo/vector-icons`, `expo-font` and `@expo-google-fonts/cairo` needs your approval and a network install.
- **BLOCKED:** XLSX export (needs file-saving components and a writer). CSV is shared as text through the system share sheet; this is not a saved file.
- **BLOCKED:** AI analytics (provider and secret not approved). The UI states this and sends no data anywhere.
- Profile photo: not implemented (no secure personal-photo storage path).
- Live-definition comparison, SQL execution of the pgTAP tests, device tests of every flow: NOT AUTHORIZED / NOT VERIFIED.

## 11. Known risks

The migrations were written without any way to run them; `0017` is the riskiest. Unused legacy files remain (`MasterHome`, `AreaManagerHome`, `StoreManagerHome`, `RoleShell` in `shared.tsx`) and can be removed later. Area-manager schedule access to upload records is read-only by design. A Master who also has an employee record is denied schedule access.

## 12. Exact next approvals required

1. Read-only SQL: compare live bodies of the 5 replaced functions and policies with the repo (and list the live-only migrations' effects).
2. Execute `002`–`006` pgTAP tests against a **local** Supabase stack (or approve a local stack setup).
3. Apply migrations `0014`, then `0015`, `0016`, `0017`, `0018`, each as a separate approval.
4. Deploy `schedule-import` and `attendance-api`.
5. Dependency changes (icons, Cairo, file export) and the AI provider decision.
6. Device testing, then a separate approval for an APK test build. Production deployment remains a different approval.
