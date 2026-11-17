# Android build (APK / AAB) - status: NOT EXECUTED (needs your Expo account)
## Why the assistant cannot do it
The authoring sandbox has no network and no EAS CLI; the Expo connector's `build_run` only works for a project linked to a GitHub repository (none exists yet); and the Android signing keystore must be generated inside YOUR Expo account on the first build.
## Option A - you run it (recommended first time)
```bash
./scripts/setup_mobile.sh          # once: scaffold + dependencies + doctor/typecheck/tests (see MAC_TERMINAL_SETUP.md)
./scripts/build_android_apk.sh     # checks -> login -> eas init -> cloud APK (preview profile)
```
Result: a build page on expo.dev with the APK download link and QR code. Install on an Android phone (allow "install unknown apps").
Profiles (`mobile-app/eas.json`): `preview` = APK for internal testing; `production` = AAB for Google Play (auto-incremented version code).
The public Supabase URL and publishable key are set in `eas.json` `env` (EAS does not read your local `.env`). Never put a service-role key there.
## Option B - let the assistant drive the build and read the logs
Push the repo to GitHub, connect it to the project on expo.dev (Project -> GitHub), then tell the assistant the app full name (`@owner/asb-workforce`) and the git ref. It can trigger the build, read `build_logs`, fix errors and re-trigger.
## After the first successful build
1. `npx eas-cli credentials -p android` -> copy the SHA-256 fingerprint.
2. Put it in `web/.well-known/assetlinks.json` (redeploy to Cloudflare) and run `scripts/set_passkey_secrets.sh` (dry run first). Passkey check-in/out only works after this.
3. Test on a real phone: Master login -> create area/store -> shifts -> invite -> accept -> upload schedule -> passkey -> check in.
## Signing / release notes
- Keep the EAS-managed keystore (download a backup with `eas credentials`); losing it prevents updating an installed app.
- For Google Play add the Play App Signing certificate fingerprint too (see DOMAIN_AND_PASSKEYS_SETUP.md).
- `com.asb.workforce` is the provisional application id; changing it later means a new app identity.

## Project identifiers (provided by the owner 2026-11-12)
Expo project: owner `asb100100s-team`, slug `asb-new`, id `a10a5ac5-c60f-4157-a383-b18eaee99c70`, linked to GitHub. `mobile-app/app.json` now carries these (slug/owner/projectId); a slug that differs from the EAS project makes `eas build` fail.
Existing builds seen on EAS (read-only check): 5b1f76cd... (v0.1.0, preview APK, finished 2026-11-11 02:42 UTC) and b70298aa... (v1.0.0, initial template). Both pre-date the areas/stores screens, shift settings and schedule upload, so they do not contain them.
To get a build that does: copy the updated `mobile-app/` files from the archive into your repository, commit and push, then run `./scripts/build_android_apk.sh` or give the assistant the branch name (and the sub-folder if the app is not at the repository root) so it can trigger and monitor the build.
