#!/usr/bin/env bash
# Builds an installable Android APK in the Expo (EAS) cloud. Run on your Mac, from the repo root, AFTER ./scripts/setup_mobile.sh.
# Needs your Expo account (free plan works; builds queue and are limited per month). The assistant cannot run this for you.
set -euo pipefail
cd "$(dirname "$0")/../mobile-app"
echo "== 1/4 checks (a failing check stops the build) =="
npx expo-doctor
npm run typecheck
npm test
echo "== 2/4 Expo login =="
npx --yes eas-cli@latest whoami || npx --yes eas-cli@latest login
echo "== 3/4 link the project to EAS (first time only; writes extra.eas.projectId into app.json) =="
grep -q '"projectId"' app.json || npx --yes eas-cli@latest init
echo "== 4/4 cloud build: APK (preview profile). Answer YES when asked to generate an Android keystore =="
npx --yes eas-cli@latest build --platform android --profile preview
echo
echo "When it finishes, open the build page link printed above to download the APK / scan the QR code."
echo "Then run:  npx eas-cli credentials -p android   -> copy the SHA-256 fingerprint (needed for Passkeys, see documentation/DOMAIN_AND_PASSKEYS_SETUP.md)"
