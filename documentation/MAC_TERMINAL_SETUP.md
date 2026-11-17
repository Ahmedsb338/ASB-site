# Mac Terminal setup (mobile app) - commands are UNVERIFIED until you run them
```bash
node -v   # must be 22 or newer
./scripts/setup_mobile.sh          # generates the Expo project files and installs compatible dependencies
cd mobile-app
npx expo-doctor                    # dependency compatibility check
npm run typecheck && npm test      # TypeScript + unit tests
npx expo prebuild                  # generates ios/ android/ (development build, native modules)
npx expo run:ios                   # simulator (needs Xcode)
npx expo run:android               # emulator/device (needs Android Studio)
```
The app reads `mobile-app/.env` (copied from `.env.example`): only the project URL and the **publishable** key. Never put a service-role key there.
Expo Go is not sufficient for the final app (passkeys, push, secure storage need a development build).
