// Native passkeys (Android Credential Manager / iOS AuthenticationServices) via react-native-passkey.
// Requires a development build, an RP domain with assetlinks.json / apple-app-site-association, and the server secrets PASSKEY_*.
import { Passkey } from 'react-native-passkey';

type Json = Record<string, unknown>;

export const passkeysSupported = (): boolean => {
  try { return Passkey.isSupported(); } catch { return false; }
};

// SimpleWebAuthn expects the standard WebAuthn JSON shape; make sure the optional fields exist.
const normalize = (r: unknown): Json => ({ type: 'public-key', clientExtensionResults: {}, ...(r as Json) });

export async function createPasskey(options: Json): Promise<Json> {
  return normalize(await Passkey.create(options as never));
}
export async function getPasskeyAssertion(options: Json): Promise<Json> {
  return normalize(await Passkey.get(options as never));
}
