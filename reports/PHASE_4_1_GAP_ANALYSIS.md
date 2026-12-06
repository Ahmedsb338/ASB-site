# Phase 4.1 gap analysis and required backend changes

Status: **LOCAL ANALYSIS ONLY. NOTHING BELOW WAS APPLIED, EXECUTED, DEPLOYED, INSTALLED OR BUILT.**

Phase 4.1 verdict: **CONDITIONAL**. The frontend cannot be called complete while OFF, review/escalation actions, notifications, XLSX export and AI have no matching backend/package support.

## 1. Evidence from this pass

| Check | Result |
|---|---|
| Repository-wide `OFF` search | No schedule, SQL, import, display or attendance implementation |
| `business_justifications` | Table and employee submission exist; `status` supports `pending/approved/rejected`; no review, reviewer, comment, escalation or history RPC |
| Notifications | No `expo-notifications`, no push-token table, no notification outbox, no dispatch Edge Function |
| XLSX export | Reports uses `Share` with CSV text; `repXlsxBlocked` shown; no file-system/sharing/writer package |
| AI | Blocked UI only; no provider, secret, Edge Function or API call |
| Node | Node 22.13.0 installed under existing `~/.nvm`; project checks now run in a supported runtime |
| Expo Doctor | 19/20 checks passed; only Expo patch-version mismatches |
| Expo config | Valid: `ASB Workforce`, slug `asb-new`, scheme `asbworkforce`, Android package `com.asb.workforce`, SDK 58 |
| TypeScript | `npm run typecheck`: 0 errors |
| Jest | 12 suites, 115 tests passed |
| Diff hygiene | `git diff --check`: clean |

Expo patch mismatches reported by `expo-doctor` and `expo install --check`:

- `expo`: expected `~58.0.26`, found `58.0.25`
- `expo-router`: expected `~58.0.32`, found `58.0.31`
- `jest-expo`: expected `~58.0.15`, found `58.0.14`

No project dependency was changed. These are patch-only upgrades, but require approval before installation.

## 2. OFF schedule days

Current state: **BLOCKED**.

`public.schedule_entries` and `public.schedule_upload_rows` only allow `ANNUAL_LEAVE` and `SICK_LEAVE` when `shift_id` is null. `app_private.att_evaluate` treats every null `shift_id` entry as `ON_APPROVED_LEAVE`. The upload validator, cell editor, dashboard and mobile code also have no OFF path.

Required database changes (proposed migration `0021`, **NOT CREATED/APPLIED**):

```sql
alter table public.schedule_entries
  drop constraint if exists schedule_entries_leave_status_check,
  add constraint schedule_entries_leave_status_check
    check (leave_status in ('ANNUAL_LEAVE', 'SICK_LEAVE', 'OFF'));

alter table public.schedule_upload_rows
  drop constraint if exists schedule_upload_rows_leave_status_check,
  add constraint schedule_upload_rows_leave_status_check
    check (leave_status in ('ANNUAL_LEAVE', 'SICK_LEAVE', 'OFF'));
```

Required function changes:

1. `public.svc_create_schedule_upload(...)`: treat normalized `OFF` as a non-working code in the `insert ... select` and its `where` clause.
2. `public.rpc_set_schedule_cell(...)`: allow normalized `OFF` alongside `ANNUAL_LEAVE` and `SICK_LEAVE`; store it in `leave_status`.
3. `app_private.att_evaluate(...)`: before the approved-leave branch, return a distinct code for OFF:

```sql
if se.leave_status = 'OFF' then
  return jsonb_build_object('code', 'OFF_DAY');
end if;
if se.shift_id is null then
  return jsonb_build_object('code', 'ON_APPROVED_LEAVE');
end if;
```

4. `public.rpc_dashboard_summary(...)`: exclude OFF from `on_leave_today` and add `off_today`:

```sql
'on_leave_today', count(*) filter (where se.leave_status in ('ANNUAL_LEAVE', 'SICK_LEAVE')),
'off_today', count(*) filter (where se.leave_status = 'OFF'),
```

5. Add `att_OFF_DAY` localization so attendance says “scheduled off day”, not “approved leave”.
6. Add `OFF` to `database/supabase/functions/schedule-import/grid.ts` non-working code set and to `mobile-app/src/utils/scheduleCodes.ts` `LEAVE_CODES`, with an OFF label in schedule legend/quick picks.
7. Add tests for: upload OFF, cell edit OFF, month-view OFF display, attendance precheck `OFF_DAY`, dashboard OFF count, and OFF not counted as leave/absence.

No frontend OFF code was added because the current database would reject it.

## 3. Justification, review and escalation workflow

Current state: **CONDITIONAL**.

Already working:

- Employee submits a reason during late check-in or early check-out.
- `business_justifications` stores employee, store, event, kind, reason, `status`, `created_at`.
- Employees/managers can select rows under existing RLS (`app.can_access_employee`).
- Frontend now shows the employee’s justification status history on the Attendance screen.
- Submission already has loading, validation and errors.

Missing backend:

- No approve/reject RPC.
- No reviewer, review time, review comment, escalation time, escalation target or escalation note.
- No manager queue or decision history.
- No transaction ensuring `status` and reviewer fields change together.
- No notification on submission, escalation or decision.

Proposed table changes (**NOT APPLIED**):

```sql
alter table public.business_justifications
  add column if not exists reviewed_by uuid references public.profiles(id),
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_note text,
  add column if not exists escalated_at timestamptz,
  add column if not exists escalated_by uuid references public.profiles(id),
  add column if not exists escalated_to uuid references public.profiles(id),
  add column if not exists escalation_note text;

alter table public.business_justifications
  drop constraint if exists business_justifications_status_check,
  add constraint business_justifications_status_check
    check (status in ('pending', 'escalated', 'approved', 'rejected'));

alter table public.business_justifications
  add constraint business_justifications_review_ck check (
    (status in ('approved', 'rejected')) =
    (reviewed_by is not null and reviewed_at is not null)
  ),
  add constraint business_justifications_escalation_ck check (
    (status = 'escalated') = (escalated_at is not null)
  );
```

Before applying, inspect existing rows. The consistency constraints can fail if any legacy row already has `approved`/`rejected` without reviewer fields.

Required RPCs:

- `public.rpc_list_justifications(p_status text default null, p_store_id uuid default null, p_employee_id uuid default null, p_limit int default 50, p_offset int default 0)`
  - employee: own rows only
  - store manager: own store
  - area manager: assigned area
  - master: read-only all (owner decision needed)
  - rejects cross-scope filters with `42501`
- `public.rpc_review_justification(p_id uuid, p_decision text, p_note text)`
  - only `approved` or `rejected`
  - store manager reviews ordinary employees in own store
  - area manager reviews store managers in assigned area
  - no self-review
  - only `pending` or `escalated` rows
  - writes reviewer, time and note atomically
  - audit action `justification.approved` or `justification.rejected`
- `public.rpc_escalate_justification(p_id uuid, p_note text)`
  - store manager only, own store
  - only pending rows
  - resolves the area manager for the store
  - marks `escalated`, sets escalation fields, audit `justification.escalated`
- `public.rpc_my_justifications(...)` is optional if `rpc_list_justifications` covers own rows.

RLS/grants:

- Keep `justif_select` scoped by `app.can_access_employee`.
- Do not grant direct client `update`; all decisions go through the audited RPCs.
- Reviewer names come from `profiles` under existing `profiles_select`.

Frontend work after backend exists:

- Manager queue with status/scope filters, loading, empty and error states.
- Details: employee, store, kind, reason, date, current status, review note.
- Approve/reject modal with required note for rejection and confirmation.
- Escalate action for store managers.
- Employee history refresh after decision.
- Role-based nav/route entry and tests.

Notification hook: enqueue to store manager on submission, area manager on escalation, employee on decision.

## 4. Notifications

Current state: **BLOCKED**.

No package, permission flow, token registration, backend token store, outbox, dispatcher or deep-link handling exists.

Required packages (Expo SDK 58 bundled versions; **NOT INSTALLED**):

- `expo-notifications ~58.1.9`
- `expo-device ~58.0.5` (optional physical-device check)
- `expo-constants ~58.0.16` already installed

Required app configuration:

- Add `expo-notifications` to `app.json` plugins.
- Configure Android notification icon/color and a default channel.
- Android push requires FCM v1 credentials in EAS credentials; cannot be verified without an EAS build.
- App should request permission only after identity is resolved, never on the login screen.

Required backend:

```sql
create table public.push_devices (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  expo_push_token text not null unique,
  platform text not null check (platform in ('ios', 'android')),
  device_id text,
  app_version text,
  enabled boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id),
  kind text not null,
  data jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed', 'dead')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
```

Required RPCs/security:

- `rpc_register_push_device(token, platform, device_id, app_version)` upserts for the current profile only.
- `rpc_unregister_push_device(token)` removes/disables only the caller’s token.
- Client has no direct access to `notification_outbox`.
- Token strings are never placed in audit details or logs.

Required Edge Function `dispatch-notifications`:

- Service-role only; scheduled by Supabase Cron.
- Claims a batch of due `pending` rows with `FOR UPDATE SKIP LOCKED`.
- Sends through Expo Push API in batches.
- Handles tickets and receipts.
- Retries with exponential backoff; caps attempts.
- Disables tokens on `DeviceNotRegistered`; marks permanent failures `dead`.
- Never logs full tokens or employee data.

Required event producers:

- New justification → store manager.
- Escalation → area manager.
- Decision → employee.
- Optional: invitation, schedule change, missing check-out.

Required frontend behavior:

- Permission denied: non-blocking Settings status, no repeated prompt loop.
- Token registration failure: non-blocking warning and retry on next authenticated launch.
- Sign-out: unregister/disable the device token.
- Foreground handler, tap handling and role-authorized deep link routing.
- Mocked unit tests; device push remains NOT VERIFIED until build/device approval.

## 5. XLSX export

Current state: **BLOCKED**.

CSV export works. XLSX needs a file writer plus file storage/sharing. `Share.share({ message: csv })` is not a saved `.xlsx` file.

Required packages (Expo SDK 58 bundled versions; **NOT INSTALLED**):

- `expo-file-system ~58.0.13`
- `expo-sharing ~58.0.23`

Writer options:

- Preferred candidate: `write-excel-file@4.1.1` using its `universal` Blob entry; it depends on `fflate ^0.8.2` and has no React Native-specific evidence. Metro bundling must be proven before approval.
- Alternative: `xlsx@0.18.5` is pure JavaScript, but the repository already rejects that npm build as outdated/vulnerable in the import reader.
- Do not install either until the owner approves and a Metro bundle test succeeds.

Required frontend:

- Build workbook from the already-authorized report rows only.
- File name includes Cairo date range.
- Write to app cache/documents, then open the system share sheet.
- Handle cancellation, write failure, unavailable sharing and empty rows.
- Keep CSV available as fallback.
- Unit-test workbook data mapping; device save/share remains NOT VERIFIED.

No backend change is required for export unless server-side generation is chosen instead.

## 6. AI analytics

Current state: **BLOCKED**.

No provider, API key, Edge Function, prompt/response contract, rate limit, retention rule or data-minimization review exists. The UI correctly sends no data.

Required before any implementation:

1. Owner selects provider and approves the exact employee fields allowed to leave the database.
2. Store the API key only as a Supabase Edge Function secret.
3. Add a dedicated Edge Function with authentication, role scope, input size cap, rate limit, timeout and error mapping.
4. Log usage with no raw employee data or secrets.
5. Define retention and redaction rules.
6. Document failure/fallback behavior in the app.
7. Add tests with a mocked provider; no live provider call without separate approval.

Do not add a client-side AI key or call.

## 7. Required decisions

1. Approve or reject OFF storage as a third non-working status (`OFF`), including the `OFF_DAY` attendance code.
2. Approve reviewer model and whether Master may review or only read justifications.
3. Approve required rejection comment and escalation rules.
4. Approve notification provider path (Expo Push + FCM credentials) and event list.
5. Approve exact XLSX writer and Metro compatibility test.
6. Approve AI provider/data scope or keep AI out of scope.
7. Approve patch upgrades: `expo ~58.0.26`, `expo-router ~58.0.32`, `jest-expo ~58.0.15`.

Until these are approved, Phase 4.1 cannot be marked complete.
