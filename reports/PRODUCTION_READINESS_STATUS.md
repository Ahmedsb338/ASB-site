# Production readiness status - 2026-11-10 (project ksxyvuxjnrmyyigwdbdh, domain https://asbworkforce.online)
Legend: PASS = executed and verified here | BLOCKED = needs something only the owner can supply / do | DEFERRED = known limitation, accepted for now | NOT EXECUTED = could not be run in this environment.
NOT production-ready: Edge Function behaviour over HTTP, Passkey, SMTP, the mobile build and on-device GPS attendance have never been executed.

| # | Item | Status | Evidence / reason |
|---|---|---|---|
| 1a | `PASSKEY_RP_ID=asbworkforce.online` | BLOCKED | The assistant has no tool to read or write Edge Function secrets, and secrets must not be changed without your explicit action. Command ready: `scripts/set_passkey_secrets.sh --apply` (dry run tested). |
| 1b | `PASSKEY_EXPECTED_ORIGINS` incl. Android certificate | BLOCKED | No signed Android build exists, so no real fingerprint. Script refuses to run without `PASSKEY_ANDROID_SHA256` and rejects malformed values (tested: missing -> exit 1, `12:34` -> exit 1). Hex->base64url conversion verified against an independent Python computation using a throw-away test vector (not an app identifier). |
| 1c | attendance-api recognizes Passkey as enabled / attendance auth works | BLOCKED | Function ACTIVE (list_edge_functions). Logs (last 24 h): zero function invocations, so no runtime evidence. By code it answers 503 `passkey_not_configured` until secrets exist (attendance cannot be recorded without passkey - by design). DB-side proof rule PASS: 23/23 engine tests (migration 0012). |
| 2a | `https://asbworkforce.online/accept-invite` and `/reset-password` reachable | PASS | Both fetched successfully (HTML titled "ASB Workforce", correct headings; served from `/accept-invite/` and `/reset-password/`). Page JavaScript (token display / open-app link) NOT executed by the fetcher; `.well-known` files not fetched. |
| 2b | `APP_INVITE_URL` / `APP_RESET_URL` secrets | BLOCKED | Same as 1a (no secrets tool). Pages were verified first, as requested; values are in `scripts/set_passkey_secrets.sh`. |
| 2c | Invitation acceptance and password reset end-to-end | BLOCKED / NOT EXECUTED | Logs: no calls to invite-user, accept-invitation, request-password-reset, reset-password. Production has 1 auth user (Master, never signed in), 0 areas/stores/employees/invitations. DB logic PASS (migrations 0009-0011: 32+15+17 assertions). Needs: Gmail secrets confirmed + Master login + one real invitation sent from the app. |
| 3a | Dependency conflict (react 19.3.0 vs react-dom 19.3.1) | FIX DELIVERED, NOT VERIFIED | Root cause: npm auto-installs expo-router's peer `react-dom` at newest 19.3.1 while the SDK pins react 19.3.0. `scripts/setup_mobile.sh` now installs `react react-dom react-native` through `expo install` first, aligns react-dom to react if they differ, asserts `npm ls`, never uses `--force`/`--legacy-peer-deps`. Syntax checked (`bash -n`); not run (no network/Mac in this environment). |
| 3b | `expo-doctor`, `npm run typecheck`, `npm test` results | NOT EXECUTED | Cannot run on your Mac from here. The script now runs all three and writes `reports/mobile_setup_run.log`; send me that log and I fix what it shows. |
| 3c | 5 moderate npm vulnerabilities | NOT EXECUTED | Script prints `npm audit --omit=dev` for review; no blind `audit fix --force`. |
| 4a | Android SHA-256 signing fingerprint | BLOCKED | Only obtainable from your real signing identity: `eas credentials -p android` (EAS keystore) and, for Play distribution, Play Console -> App integrity -> App signing key certificate. Not fabricated; `assetlinks.json` still holds `REPLACE_WITH_APP_SIGNING_CERT_SHA256`. |
| 4b | Apple Team ID | BLOCKED | Only visible in your Apple Developer account (Membership details). `apple-app-site-association` still holds `REPLACE_TEAMID`. |
| 5 | Leaked-password protection | DEFERRED | Supabase documentation: "Leaked password protection is available on the Pro Plan and above" (supabase.com/docs/guides/auth/password-security). Project is on Free: NOT enabled, plan NOT changed. Compensating control in code: accept-invitation and reset-password enforce 12-128 characters server-side. Security advisor still lists the warning (accepted). Revisit before real users. |
| 6 | Backend persistence | PASS | Migrations 0001-0012 applied; production unchanged by tests: 1 auth user, 1 profile, 1 audit row, 0 areas/stores/employees/shifts/schedules/attendance/passkeys/rate-limit rows (queried before and after the test runs). |
| 7 | RLS / area-store isolation (single company, so no tenant dimension) | PASS | Earlier suites 21/21, 12/12, 32/32, 15/15, 17/17, 23/23 plus today 20/20 on attendance_events, schedule_entries, business_justifications, shifts, policy, passkey data (master/area/store/employee/anon). All in rolled-back transactions. |
| 8 | Authentication (Master) | NOT EXECUTED | Master exists and is bootstrapped; password login never performed (last_sign_in_at is null). Store/Staff ID login over HTTP never invoked. |
| 9 | Geolocation attendance | PASS (database) / NOT EXECUTED (device) | Server haversine, radius, accuracy, schedule, overnight, replay, immutability: 23/23. No device, no passkey, no real GPS fix was exercised. |
| 10 | Edge Function logs | PASS (inspection) | Queried unified logs: no function_edge_logs, no /functions requests, so no errors but also no evidence of execution. All six functions ACTIVE. |
| 11 | Security advisor | PASS (no new findings) | Only intentional INFO/WARN (RPCs that authorize internally, locked app_private tables) + leaked-password (item 5). |
| 12 | Mock/in-memory data in production paths | PASS | None used; role screens query RLS-scoped tables/RPCs. |

## Owner actions to unblock (in order)
1. Build a signed Android build (`eas build -p android --profile preview`), run `eas credentials -p android`, copy the SHA-256 fingerprint; get your Apple Team ID.
2. Put both into `web/.well-known/*`, redeploy to Cloudflare, then `PASSKEY_ANDROID_SHA256='..' ./scripts/set_passkey_secrets.sh` (dry run) and, if the output is right, `--apply`.
3. Run `./scripts/setup_mobile.sh` on the Mac and send `reports/mobile_setup_run.log`.
4. Sign in as Master from the app, create an area and a store, invite a test employee to a real Gmail, accept the invitation, reset the password. Then ask me to re-check logs and the database.

## Update 2026-11-12
- Owner reported steps 1-5 done (except Apple Team ID). Evidence check: Supabase logs show NO Edge Function invocations at all (query of edge_logs for /functions/v1/ returned zero rows, twice), and production still has 0 areas/stores/employees/invitations. So invite, accept, reset, attendance-api and Passkey remain NOT VERIFIED until exercised; ask for a re-check after a real run.
- Master sign-in: PASS (last_sign_in_at is set).
- Leaked-password protection: still DEFERRED (Free plan; Pro required).
- Security advisor: no new findings; the new table `schedule_upload_rows` is intentionally policy-less (service role only).
- New this round: areas/stores screens (bug fix), shift & policy settings, schedule upload engine. See SYSTEM_IMPLEMENTATION_REPORT.md.
- Android APK / EAS build: NOT EXECUTED / BLOCKED on owner. No network or EAS CLI here; Expo connector `build_run` needs a GitHub-linked EAS project (none). Prepared: `mobile-app/eas.json` (preview=APK, production=AAB), `scripts/build_android_apk.sh` (syntax-checked), `documentation/ANDROID_BUILD_GUIDE.md`. The mobile code has never been compiled by the assistant, so the first build may surface errors; the script runs expo-doctor, typecheck and tests first.
