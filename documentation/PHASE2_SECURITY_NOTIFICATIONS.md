# Phase 2: Secure PIN, passkey management, notification preferences, device tokens

STATUS: local files only. Nothing was applied, deployed or executed against any Supabase project. All SQL below is NOT EXECUTED (no Postgres in the authoring environment).

## Migrations (apply in this order, after 0028; approval required)
- `20261118000029_pin_security.sql`: `app_private.user_pins` (bcrypt hash, failed attempts, lock), `svc_pin_status/set/verify/change/reset` (service_role only).
- `20261118000030_notification_prefs_device_tokens.sql`: `public.notification_preferences` (RLS: owner select), `rpc_get/set_notification_preference(s)`, `svc_notification_allowed`, `app_private.device_tokens`, `rpc_register/unregister_device_token`, `svc_invalidate_device_token`, `svc_notification_targets`.
- `20261118000031_passkey_revoke_hardening.sql`: `rpc_revoke_my_passkey` (same signature) now refuses unknown / foreign / already revoked credentials and audits only real revocations.
Edge Function to deploy later (NOT deployed): `pin-api` (JWT required, default verify_jwt). No new secrets. `auth-login` only had a comment corrected (no behavior change).

## PIN security model
- The PIN is a server-verified second factor for a signed-in user. It is NOT a login method and creates no identity; Supabase Auth remains the credential authority. Store ID stays the branch login; Store Manager Staff ID is unaffected.
- Server-side bcrypt (`crypt(pin, gen_salt('bf', 10))`) in a private table (RLS on, no client grants). The client never sends or receives a hash and never stores the PIN.
- The profile id comes from the JWT inside `pin-api`; the request body cannot name another user. The `svc_pin_*` functions are granted to `service_role` only.
- Setup and forgotten-PIN reset require a fresh account-password re-authentication (verified through Supabase Auth, throttled 5 per hour per user); change requires the current PIN.
- Lockout in the database: 5 consecutive wrong PINs lock verification for 15 minutes; request rate limit 30 per 10 minutes per user (existing `svc_rate_limit_hit`).
- Audit events: `pin.set`, `pin.changed`, `pin.reset`, `pin.locked` (never containing PIN material).
- Single-company schema (no company_id): isolation is per profile; there is no cross-tenant dimension.
- Policy chosen (NOT defined by the project, OWNER TO CONFIRM): exactly 6 digits, not repeated, not a straight run; 5 attempts / 15 minutes.
- Not integrated into login: the existing backend authenticates only through Supabase Auth (password) and the existing passkey-login; a PIN login would be a new login method and was not approved.

## Passkeys
Reused unchanged: registration, challenge creation / consumption (2 minute expiry, bound to user and purpose, single use), user verification required, signature counter handling (fail closed), RP ID / origins from `PASSKEY_RP_ID` / `PASSKEY_EXPECTED_ORIGINS`, passkey-login. Added: a Security screen listing safe metadata (label, created, last used) via the existing `rpc_my_passkeys`, add via the existing attendance-api flow, revoke via `rpc_revoke_my_passkey` (hardened by 0031). Credentials are revoked, never deleted. RP ID / origin values were not changed and the production values were not verified (NOT VERIFIED).

## Notifications and device tokens
- No notification backend or push provider existed in the repository (only local reminder planning, and an adapter that is not installed). No provider was introduced.
- Optional category: `attendance_reminders` (default ON). Reserved mandatory categories (cannot be stored, toggled or filtered out): `security_alerts`, `account_notices`. OWNER TO CONFIRM the category list.
- Preferences live in `notification_preferences` (owner-only read, RPC-only write) and sync across devices. `svc_notification_targets(profile, category)` is the only supported way for a sender to get tokens and returns none when the user disabled that optional category. The pending reminder adapter takes `remindersEnabled` from the saved preference.
- Tokens: provider-neutral, bound to one profile at a time, moved (and audited) when another account registers the same token on a device, unregistered on logout (before sign-out), refreshed by re-registering, invalidated by the provider-rejection hook `svc_invalidate_device_token`, max 10 active per user. A session that expires without logout leaves the token bound to the old user until someone else registers it or the sender invalidates it (known limitation).
- BLOCKED: actual push delivery and token acquisition: `expo-notifications` is not installed and no push provider / credentials / sender exist.

## Dependencies
None added or changed (package.json / package-lock.json untouched). Push needs `npx expo install expo-notifications` plus a provider decision (not done).

## Verification levels
| Level | Status |
|---|---|
| Static code review (screens, Edge Function, client libs) | done |
| Static SQL review (0029-0031) | done; NOT PostgreSQL execution |
| `node:test` for Edge Function logic (`npx tsx --test database/supabase/tests/functions/*.test.ts`) | executed, passed (this is the project's own runner for those files) |
| Stand-in runner for mobile unit tests | sanity only; NOT Jest |
| Real Jest, real typecheck, pgTAP, Edge Function runtime, device | NOT RUN |

## Local verification (connected machine)
    cd mobile-app && npm install && npm run typecheck && npm test
    cd ../database/supabase && supabase start && supabase db reset && supabase test db    # pgTAP 001..013
    npx tsx --test tests/functions/*.test.ts
    # device checks (manual): set / change / reset PIN, lock-out after 5 wrong PINs; add and revoke a passkey; toggle reminders on two devices; logout then check the token is unbound.
