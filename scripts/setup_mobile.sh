#!/usr/bin/env bash
# Generates the Expo project scaffolding with the SDK's own pinned versions and installs the app's dependencies through
# `npx expo install` (which resolves versions matching the installed Expo SDK). Run on your Mac.
# Never uses --force or --legacy-peer-deps. Writes a log to reports/mobile_setup_run.log for support.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p reports
exec > >(tee reports/mobile_setup_run.log) 2>&1

node -e 'if (+process.versions.node.split(".")[0] < 22) { console.error("Node.js 22+ is required"); process.exit(1); }'
echo "Node $(node -v), npm $(npm -v)  $(date -u +%FT%TZ)"

rm -rf .tmp-expo
npx --yes create-expo-app@latest .tmp-expo --template blank-typescript --no-install
cd mobile-app
for f in package.json tsconfig.json babel.config.js .gitignore; do [ -f "../.tmp-expo/$f" ] && cp -n "../.tmp-expo/$f" . || true; done
rm -rf ../.tmp-expo
node -e 'const fs=require("fs");const p=JSON.parse(fs.readFileSync("package.json"));p.main="expo-router/entry";p.scripts=Object.assign(p.scripts||{},{test:"jest",typecheck:"tsc --noEmit"});p.jest={preset:"jest-expo"};fs.writeFileSync("package.json",JSON.stringify(p,null,2))'
rm -f App.tsx index.ts index.js

# ROOT CAUSE of the reported conflict: npm auto-installs react-dom (a peer dependency of expo-router) at the NEWEST version
# (19.3.1), while the Expo SDK pins react to 19.3.0, and react-dom@19.3.1 requires react ^19.3.1.
# FIX: install react AND react-dom FIRST through `expo install`, so both come from the SDK's pinned set before any peer is resolved.
npm install
npx expo install react react-dom react-native
npx expo install expo-router expo-secure-store expo-updates expo-linking expo-constants expo-status-bar expo-location expo-crypto expo-document-picker react-native-safe-area-context react-native-screens @supabase/supabase-js
npm install react-native-passkey
npx expo install jest-expo jest @types/jest -- --save-dev

# Safety net: react and react-dom must be the exact same version.
R=$(node -p 'require("react/package.json").version'); D=$(node -p 'require("react-dom/package.json").version')
if [ "$R" != "$D" ]; then
  echo "react $R != react-dom $D -> aligning react-dom to react (no --force)"
  npm install --save-exact "react-dom@$R"
fi
npm ls react react-dom || { echo "ERROR: react / react-dom tree is not consistent"; exit 1; }

[ -f .env ] || cp ../.env.example .env
echo "---- npm audit (informational; do NOT run 'npm audit fix --force' blindly) ----"
npm audit --omit=dev || true

echo "---- validation ----"
npx expo-doctor
npm run typecheck
npm test
echo "ALL CHECKS PASSED. Next: npx expo prebuild && npx expo run:ios | run:android"
