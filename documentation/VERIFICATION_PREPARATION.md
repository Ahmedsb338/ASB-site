# Preparing the real project checks

## Inspection result
- package.json declares `jest ~30.5.2`, `jest-expo ~58.0.14` and `@types/jest 30.0.0` (under `dependencies`), `typescript ~6.0.3`; `expo ~58.0.24`; jest preset `jest-expo`; scripts `test` = `jest`, `typecheck` = `tsc --noEmit`. package-lock.json (lockfileVersion 3) root entry matches package.json exactly (checked by script).
- NOT declared: `expo-file-system`, `expo-sharing` (needed by `src/lib/exportFile.ts`, see EXPORTS_AND_DEPENDENCIES.md). No lint script or ESLint config exists. `expo-doctor` is not a dependency (it is run with npx and needs the registry).
- The project is unchanged by this preparation: no dependency was added, removed or re-versioned.

## Safest procedure (connected machine, clean checkout of the ZIP)
1. `cd mobile-app && npm ci`   (installs exactly what the lockfile pins; do NOT use `npm install` first, it can rewrite the lockfile)
2. `npm run typecheck`   (the real `tsc --noEmit`; this is the only command that may be reported as the project typecheck)
3. `npm test`   (the real Jest run with the jest-expo preset)
4. `npx expo-doctor`
5. Only then, as a separate reviewed change: `npx expo install expo-file-system expo-sharing`, rerun steps 2-4, commit package.json and package-lock.json together.
Expected first-run risks to read carefully (not yet seen by anyone): type errors in screens (never type-checked in this environment), jest-expo module mocks for `expo-secure-store` / `expo-location` if a test imports a screen (current tests import only pure utilities), and the `expo-file-system/legacy` import in exportFile.ts.

## Attempt in the authoring environment (21 Nov 2026), exact results
| Command | Result |
|---|---|
| `npm ping` | no response within 25 s (registry unreachable) |
| `npm ci --offline` | exit 1, `ENOTCACHED`: no cached packages, no `node_modules` |
| `npx --no-install tsc --noEmit -p tsconfig.json` | exit 2: `TS6053 expo/tsconfig.base not found`, `TS2688 cannot find type definition file for 'jest'` (dependencies not installed) |
| `npx --no-install jest` | exit 124 (timed out, jest not installed) |
| `npx --no-install expo-doctor` | exit 124 (timed out, not installed / needs network) |
So the real typecheck, Jest and Expo Doctor have NOT passed or been run to completion. A strict typecheck of pure utility files, 19 unit-test files under a stand-in runner and the `node:test` Edge Function suite are supplementary evidence only.
