/** Feature flags (public build-time values). Passkey login stays OFF until the passkey-login Edge Function and migration 0023 are deployed; then set EXPO_PUBLIC_PASSKEY_LOGIN=1. */
export const PASSKEY_LOGIN_ENABLED = process.env.EXPO_PUBLIC_PASSKEY_LOGIN === '1';
