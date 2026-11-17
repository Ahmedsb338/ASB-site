#!/usr/bin/env bash
# Manual smoke test for the deployed auth-login function (run on your Mac). Needs a real Store Manager account (after invitations exist).
# Usage: ./scripts/test_auth_login.sh <STORE_CODE> '<PASSWORD>'
set -euo pipefail
URL="https://ksxyvuxjnrmyyigwdbdh.supabase.co/functions/v1/auth-login"
curl -sS -i -X POST "$URL" -H 'Content-Type: application/json' \
  -d "{\"store_code\":\"$1\",\"password\":\"$2\"}" | head -20
echo; echo "Expect: 200 + tokens for valid credentials; 401 {\"error\":\"invalid_credentials\"} for ANY wrong store/password (identical body); 429 after repeated attempts."
