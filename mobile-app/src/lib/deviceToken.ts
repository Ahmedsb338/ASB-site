/**
 * Push device-token handling (provider-neutral). A token is obtained by the push adapter (expo-notifications is NOT installed yet, see integration-pending/reminders.expo.ts);
 * this module only binds it to the signed-in user on the server and removes it on logout. The token is kept in SecureStore, never in ordinary storage.
 */
import { Platform } from 'react-native';
import { secureStorage } from './secureStorage';
import { supabase } from './supabase';

const KEY = 'asb.device_token';

/** Registers (or refreshes) the token for the CURRENT signed-in user. Call after sign-in and whenever the push provider issues a new token. */
export async function registerDeviceToken(token: string): Promise<boolean> {
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  const { error } = await supabase.rpc('rpc_register_device_token', { p_token: token, p_platform: platform });
  if (error) return false;
  const old = await secureStorage.getItem(KEY);
  if (old && old !== token) await supabase.rpc('rpc_unregister_device_token', { p_token: old }); // token refresh: retire the previous token
  await secureStorage.setItem(KEY, token);
  return true;
}

/** Call BEFORE signing out (the RPC needs the session). Best effort: a failure never blocks logout, and the stored token is always forgotten locally. */
export async function unregisterStoredDeviceToken(): Promise<void> {
  try {
    const t = await secureStorage.getItem(KEY);
    if (t) await supabase.rpc('rpc_unregister_device_token', { p_token: t });
  } catch { /* best effort */ }
  try { await secureStorage.removeItem(KEY); } catch { /* ignore */ }
}
