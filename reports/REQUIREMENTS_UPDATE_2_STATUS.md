# Mandatory improvements and security update: status

Scope of this round: **local code only.** No production database change, deployment, secret change or commit was made. Statuses: PASS / BLOCKED / NOT VERIFIED.

## Implemented in this package (code + tests; none exercised on a device)
| Requirement | Status | What changed |
|---|---|---|
| Keyboard on all pages | NOT VERIFIED on device (code in place, type check and Android bundle PASS) | Shared `Screen` now uses `KeyboardAvoidingView` + scroll with keyboard insets and extra bottom padding; bottom tabs hide while the keyboard is open; schedule edit dialog is keyboard-aware; Employees page too |
| Performance | NOT VERIFIED (nothing measured) | Employees list virtualized with memoized rows; fade page transitions; no screen reload on tab change |
| Login design | NOT VERIFIED visually | Language and theme icons in the top corners (mirror in RTL), thin underlined links for Forgot password and Invitation, sign-in logic untouched |
| Role navigation | PASS (19 navigation tests) | Employee: dashboard, schedule, attendance, settings, profile. Store manager: branch dashboard, schedule management, own attendance, reports. Area manager: no attendance page, branches, employees, schedule (read), reports. HR: Dashboard, Areas, Branches, Employees order; no attendance/check-in |
| Navigation cleanup | PASS (code) | Separate Add User / Invitations menu entries removed; they are reached from Settings (user management card) |
| Dashboard | NOT VERIFIED | Quick Actions removed; HR keeps one Add User button; employees and store managers see personal statistics from their own attendance records |
| Add User on HR pages | PASS (code) | Dashboard, Areas, Branches, Employees |
| Area manager name beside each branch | NOT VERIFIED (depends on what RLS lets each role read) | Branches list |
| Report filters | PASS (code) | Date range, Staff ID, searchable Area and Branch added to the existing filters; server still scopes by role |

## Not implemented: each needs your decision or approval (nothing skipped silently)
| Requirement | Status | Exact blocker |
|---|---|---|
| Push reminders before check-in/check-out | BLOCKED | `expo-notifications` is not installed; needs a dependency approval, Android push credentials (FCM), a table for device tokens, and a scheduled server job (Edge Function). No notification can be verified without a device. |
| OFF shift (monthly days off) | STOP, approval needed | `schedule_entries` has a database constraint allowing only a shift or ANNUAL_LEAVE/SICK_LEAVE; adding OFF changes that live constraint and the attendance evaluation (check-in on an OFF day, absence counting, dashboards, reports). Risk to attendance core, so I did not touch it. |
| Shift settings as a table with weekday groups (Saturday-Wednesday, Thursday, Friday) | STOP, approval needed | Shift times are stored once per shift; weekday rules require a new table and changes to attendance time calculation (overnight and business-date logic must be preserved). |
| Excel exports (Raw Data + AI Analysis, formatted, justifications) | BLOCKED | Needs an XLSX writer and file save/share components (not installed) and an approved AI provider. CSV export of the raw data works today. The report RPC does not return justifications yet (migration needed). |
| Optional Passkey login | STOP, approval needed | Requires a new unauthenticated Edge Function that verifies a passkey and creates a session: security-sensitive design (session minting) that needs your approval; attendance passkey and GPS rules are unchanged. |
| Excuses page and approvals (employee -> store manager -> area manager, history, audit) | NOT STARTED | New tables, RPCs and RLS (the existing `business_justifications` table has no status or approvals). |
| Suspend / remove users, area assignment, area upload | NOT STARTED | No such RPCs exist; removal is destructive, so it needs an approved soft-delete design. |
| HR statistics segmented by areas and branches | NOT STARTED | The dashboard RPC returns branches only; area grouping needs an RPC change. |

## Questions for you
1. HR dashboard: you asked for Add User on the Dashboard and also to remove Quick Actions. I kept a single Add User button; confirm.
2. Store managers can invite employees of their own store today (backend rule). Your list gives them no user management; I left it under Settings. Remove it (needs a backend change)?
3. "Dashboards show Areas, Branches and Employees statistics only": do you want attendance figures (present, late) removed?
4. OFF: should it count as a non-working day (no absence, check-in blocked) and be separate from annual leave?
5. Approve the dependencies (notifications, XLSX writer, file share) and the AI provider.

## Regression
Authentication, password reset, invitation, passkey attendance card, session code, configuration and `StoreManagerHome.tsx` are byte-identical to the supplied files, except the login screen layout (sign-in logic identical). Tests: 72 mobile (shim), 31 function; type check clean; Android bundle exports.
