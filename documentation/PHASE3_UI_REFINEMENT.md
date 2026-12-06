# Phase 3: UI/UX refinement

No backend, RLS, migration, business rule, permission, authentication or dependency change was made in this phase (package.json untouched).

## Reference review
14 images were supplied (10 were announced); all were readable. They show Attnd screens used ONLY as visual inspiration: grouped settings rows, KPI tiles, team-today bar, shift cards, forms with a fixed bottom action, reports list, side menu.
Adapted: grouped rows with tinted icon tiles + one-line description + mirrored chevron; 2x2 KPI tiles; compact shift cards with a duration chip; rounded low-shadow cards; fixed hierarchy (title, subtitle, cards).
Not adopted (not ASB-approved): Attnd branding and colors, payroll / claims / field visits / leaves / notice board / document manager / subscription / trial badges / delete account / 4-digit sign-in PIN / floating add button / dashboard quick actions.

## Design system (src/components/ui.tsx, src/utils/layout.ts, src/theme)
- Tokens: `header` / `onHeader` (ASB brand blue, same in both themes), `warning` (replaces hard-coded amber).
- Components: `PageHeader`, `SectionLabel`, `ListGroup` + `ListRow` (RTL-aware chevron), `StatTile`, `StateBanner`, `EmptyState`, `Pill`, `Segmented`; `IconAction` is 44 px; password show/hide is an accessible 44 px button.
- Responsive rules (`utils/layout.ts`, unit-tested): compact < 600, medium < 1024, expanded >= 1024; content is centred and capped (760 / 960); KPI tile basis follows the breakpoint.
- Every `main/*` screen now uses `PageHeader` for its title; auth screens use the refined field / compact button styles.

## Per screen
- App shell: header is ASB blue (logo on a white tile, white icons); 44 px targets; brand text hidden below 420 px so five header icons fit; tab row centred and capped on wide screens. No new navigation was added.
- Settings: grouped rows (existing destinations only), segmented language and theme controls.
- Dashboard: tiles use the shared `StatTile`; theme warning color; time shown with Latin digits like every date.
- Areas / Branches: unchanged structure, shared title, 44 px icon actions, left-to-right radius value in Arabic.
- Shifts: shift cards show a gross span chip (start to end, overnight aware; display only), Off-day chip, banners via `StateBanner`; policy fields wrap from 4 per row (desktop) to 2 (phone).
- Reports: summary tiles, localized status and kind labels in the on-screen preview (they were raw codes), empty state, shared title.
- Attendance card: passkey status and messages use `Pill` / `StateBanner`.
- Security / Notifications: shared title, dates no longer wrap mid-date.
- Loader: label is localized.
- Arabic: `fmt()` keeps dates / times / numbers left-to-right inside Arabic templates (an ISO date was displayed reversed).

## Verification levels
| Level | Status |
|---|---|
| Layout harness render in headless Chromium (`tools/visual-check`, react-dom shim of React Native) | 70 renders: 10 screens x phone 360 / tablet 820 / desktop 1366 px, English and Arabic RTL, light and dark; automated check for element bounds beyond the viewport and inner horizontal scroll containers: 0 flagged; screenshots reviewed by eye for a subset |
| Real React Native runtime, Android phone / tablet, real web build | NOT RUN |
| Real Jest, real typecheck, expo-doctor, lint (none configured) | NOT RUN |
| Stand-in runner for pure unit tests (NOT Jest) | 18 files pass (incl. new layout, localization parity, bidi fmt) |
| `node:test` for Edge Function logic | 46 pass |
Screenshots: `documentation/ui-evidence/` (61 files incl. `report.json` with the overflow results).
Harness limits: it approximates React Native flexbox in a browser. It does not exercise gestures, keyboard avoidance, safe areas (a fixed 24 px top inset is simulated), native fonts, the drawer animation, or real data. Screens that need native modules (employee Home with location, attendance history, invitations, employees, schedule, profile, forgot/reset callbacks beyond the first render) were NOT rendered.

## Findings
- (Resolved in 03.1) Header color and default language: see the 03.1 section below.
- No backend defect was found that blocks the UI.

## 03.1 corrections
- Header: the color is `ASB_BLUE = #2D59EE` (src/theme/brand.ts), the SAME token the light theme already used as its primary color since the first release and the color used by web/*.html (#2d59ee). It matches the official logo (median opaque blue of src/assets/asb-logo.webp is rgb(45, 89, 235); the logo gradient is about #3965FA to #204ADB). No new shade. White on this blue has a 5.56:1 contrast ratio (AA needs 4.5). The header uses the same blue in light and dark themes; the logo sits on a white tile at 32 x 32.
- Language: English is the default (`DEFAULT_LANG = 'en'`, src/localization/language.ts). `resolveLang` returns Arabic only when the saved value is exactly `ar`; an explicitly saved `ar` or `en` is respected. Arabic and RTL behavior are unchanged. Limitation: the app only ever saved a language when the user chose one in Settings, so an existing user who never chose Arabic (and therefore saved nothing) will now see English; there is no way to tell that user apart from a first-time user.
