#!/usr/bin/env bash
# Prepares (and, only with --apply, sets) the production Passkey / link secrets for project ksxyvuxjnrmyyigwdbdh.
# It NEVER invents identifiers: the Android signing-certificate SHA-256 must be supplied by you from the real signed build.
#   export PASSKEY_ANDROID_SHA256='AA:BB:...:FF'     # from `eas credentials -p android` (or Play Console -> App integrity)
#   [optional] export PASSKEY_ANDROID_SHA256_PLAY='..'   # Play App Signing certificate, if distributing through Google Play
#   ./scripts/set_passkey_secrets.sh            # dry run: prints what would be set
#   ./scripts/set_passkey_secrets.sh --apply    # asks for confirmation, then runs `supabase secrets set` (needs `supabase login`)
set -euo pipefail
REF="ksxyvuxjnrmyyigwdbdh"; DOMAIN="asbworkforce.online"
hash_of() {  # colon-hex SHA-256 -> base64url (no padding), validated
  local hex; hex=$(echo "$1" | tr -d ':[:space:]' | tr 'A-F' 'a-f')
  [[ "$hex" =~ ^[0-9a-f]{64}$ ]] || { echo "Invalid SHA-256 fingerprint (need 32 bytes hex): $1" >&2; exit 1; }
  echo "$hex" | xxd -r -p | openssl base64 -A | tr '+/' '-_' | tr -d '='
}
: "${PASSKEY_ANDROID_SHA256:?Set PASSKEY_ANDROID_SHA256 from the real signing certificate - it is not guessed by this script}"
ORIGINS="https://${DOMAIN},android:apk-key-hash:$(hash_of "$PASSKEY_ANDROID_SHA256")"
if [ -n "${PASSKEY_ANDROID_SHA256_PLAY:-}" ]; then ORIGINS="${ORIGINS},android:apk-key-hash:$(hash_of "$PASSKEY_ANDROID_SHA256_PLAY")"; fi
echo "PASSKEY_RP_ID=${DOMAIN}"; echo "PASSKEY_EXPECTED_ORIGINS=${ORIGINS}"; echo "PASSKEY_RP_NAME=ASB Workforce"
echo "APP_INVITE_URL=https://${DOMAIN}/accept-invite"; echo "APP_RESET_URL=https://${DOMAIN}/reset-password"
[ "${1:-}" = "--apply" ] || { echo "(dry run - nothing changed; add --apply to set these secrets)"; exit 0; }
read -r -p "Set these secrets on project ${REF}? Type YES: " ok; [ "$ok" = "YES" ] || { echo "Aborted"; exit 1; }
supabase secrets set --project-ref "$REF" PASSKEY_RP_ID="$DOMAIN" PASSKEY_EXPECTED_ORIGINS="$ORIGINS" PASSKEY_RP_NAME="ASB Workforce" \
  APP_INVITE_URL="https://${DOMAIN}/accept-invite" APP_RESET_URL="https://${DOMAIN}/reset-password"
echo "Done. Verify with: supabase secrets list --project-ref ${REF}"
