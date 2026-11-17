# Domain (asbworkforce.online), links and passkeys - owner actions
Update 2026-11-10: the production domain is https://asbworkforce.online. `/accept-invite` and `/reset-password` were fetched successfully (PASS). Whether it is proxied by Cloudflare was not checked here; to check:
```bash
dig +short NS asbworkforce.online                  # Cloudflare nameservers end with .ns.cloudflare.com
curl -sI https://asbworkforce.online | grep -i '^server:'   # "server: cloudflare" when proxied by Cloudflare
```
## 1. Publish the `web/` folder (Cloudflare Pages)
`npx wrangler pages deploy web --project-name asb-workforce` then attach the custom domain `asbworkforce.online` in Cloudflare (Pages -> Custom domains).
It serves: `/accept-invite`, `/reset-password` (open the app or show the code to paste), and the two `.well-known` files below.
## 2. Fill the placeholders (known only after you build/sign the app)
- `web/.well-known/assetlinks.json`: `REPLACE_WITH_APP_SIGNING_CERT_SHA256` = SHA-256 of the Android signing certificate (EAS: `eas credentials`; Play App Signing certificate for store builds).
- `web/.well-known/apple-app-site-association`: `REPLACE_TEAMID` = your Apple Developer Team ID (bundle id `com.asb.workforce` is provisional; change both if you pick another).
Redeploy after editing. Android verifies the links when the app is installed.
## 3. Server secrets (Supabase -> Edge Functions -> Secrets)
- `PASSKEY_RP_ID` = `asbworkforce.online`
- `PASSKEY_EXPECTED_ORIGINS` = `https://asbworkforce.online,android:apk-key-hash:<base64url SHA-256 of the signing certificate>`
- `PASSKEY_RP_NAME` = `ASB Workforce` (optional)
- Update the invitation secrets to use the web links: `APP_INVITE_URL` = `https://asbworkforce.online/accept-invite`, `APP_RESET_URL` = `https://asbworkforce.online/reset-password`
Until the PASSKEY secrets exist, `attendance-api` answers `passkey_not_configured` (503) and no attendance can be recorded (by design).
## 4. Build requirements
Development build (not Expo Go). iOS needs a paid Apple Developer account for the Associated Domains capability. `react-native-passkey` needs iOS 16+/Android 9+ with a Google account on Android.
Status: all of this is NOT EXECUTED.

## Where to get the identifiers (never guess them)
- Android SHA-256: `eas credentials -p android` (EAS-managed keystore) or `keytool -list -v -keystore <your.keystore>`; for Google Play distribution also copy the *App signing key certificate* SHA-256 from Play Console -> App integrity (Play re-signs the app, so both certificates may be needed).
- Apple Team ID: developer.apple.com -> Account -> Membership details.
- Then run `scripts/set_passkey_secrets.sh` (dry run first). Origin format built by the script: `android:apk-key-hash:<base64url(SHA-256 bytes)>`.
