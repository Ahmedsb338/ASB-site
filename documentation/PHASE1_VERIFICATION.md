# Phase 1 verification: commands, status and blockers

Authoring environment: no network (npm registry unreachable), no `node_modules`, no PostgreSQL / Supabase CLI / Docker, no Android device. Nothing below was run against any remote Supabase.

## Commands to run on a connected machine (in this order)
    cd mobile-app
    npm install
    npx expo install expo-file-system expo-sharing   # Expo picks the SDK-compatible versions and updates package.json / package-lock.json; commit both
    npx expo-doctor
    npm run typecheck                    # tsc --noEmit (the real project typecheck)
    npm test                             # jest (jest-expo)
    # lint: no lint script / ESLint config exists in this project, so there is nothing to run
    cd ../database/supabase
    supabase start                       # LOCAL stack only
    supabase db reset                    # applies migrations 0001..0028 locally
    supabase test db                     # pgTAP: tests/001..010
    # then, on a device build: export an Excel and a PDF (Latin and Arabic data) from Reports and open them from the share sheet

## Migration order and dependencies (statically reviewed, not executed)
0020 off_shift (prerequisite for assigning OFF; redefines att_evaluate, same signature) -> 0021 excuses -> 0022 report_excuses -> 0023 passkey_login -> 0024 user_status -> 0025 area_branch_admin -> 0026 shift_management -> 0027 suspension_attendance -> 0028 manager_staff_id_not_login.
- 0027 re-creates svc_record_attendance / svc_attendance_precheck from the 0012 definitions (no later migration redefines them; 0020 only changes att_evaluate, which 0027 calls with the unchanged signature).
- 0028 re-creates svc_resolve_login from 0010 (no later migration redefines it).
- 0021..0024 do not touch stores, employees, shift_definitions or any function changed by 0025..0028.

## Verification levels (kept separate)
| Level | Status |
|---|---|
| Static code review (TypeScript screens, utilities) | done |
| Static SQL review (migrations 0020-0028, RLS, grants, SECURITY DEFINER, audit) | done; this is NOT PostgreSQL execution |
| Stand-in unit runs (small Node runner, not Jest) | run on pure utilities only; do not count as Jest |
| Real Jest (`npm test`) | NOT RUN |
| Full project typecheck (`npm run typecheck`) | NOT RUN |
| PostgreSQL / pgTAP (`supabase test db`) | NOT RUN |
| Android device export test | NOT RUN |

## Owner decisions
1. Payroll rules (pay basis, formulas, overtime, deductions, taxes, approval workflow) are missing; Payroll stays BLOCKED.
2. New Branch manager fields: see documentation/NEW_BRANCH_MANAGER_DECISION.md (a manager email is technically required by the existing invitation process).
3. Install the Expo packages and run the real verification commands above.
