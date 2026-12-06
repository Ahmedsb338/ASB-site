/**
 * Saves a generated report (Excel or PDF, base64) to the app cache directory and opens the native share sheet.
 *
 * Packages: expo-file-system and expo-sharing are NOT declared in package.json (their SDK-compatible versions cannot be verified offline and must not be guessed).
 * Install both with `cd mobile-app && npx expo install expo-file-system expo-sharing` (Expo selects the SDK 58 versions and updates package.json and the lockfile).
 * Until then this module cannot be bundled. The `expo-file-system/legacy` import path and the API calls below are NOT verified against the installed package.
 *
 * Result contract (no success is reported before it really happened):
 *   'shared'      the file was written, verified (exists, non-empty) and the share sheet was presented and returned without error
 *   'unavailable' the file was written and verified but this device cannot share (the caller says so; the file is NOT reported as shared)
 *   'cancelled'   the user dismissed the share sheet (reported by some platforms as an error containing "cancel"); nothing is shown as success
 * Any other failure throws, and the caller shows a generic error.
 */
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

export type ExportResult = 'shared' | 'unavailable' | 'cancelled';
const TYPES: Record<string, { mimeType: string; UTI: string }> = {
  xlsx: { mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', UTI: 'org.openxmlformats.spreadsheetml.sheet' },
  pdf: { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' },
};

export async function saveAndShare(base64: string, fileName: string): Promise<ExportResult> {
  const safe = fileName.replace(/[^A-Za-z0-9._-]/g, '_');
  const type = TYPES[safe.split('.').pop() ?? ''];
  if (!type) throw new Error('unsupported export type');
  const path = `${FileSystem.cacheDirectory}${safe}`;
  await FileSystem.writeAsStringAsync(path, base64, { encoding: FileSystem.EncodingType.Base64 });
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists || !('size' in info) || !info.size) throw new Error('export file was not written');
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  try {
    await Sharing.shareAsync(path, { mimeType: type.mimeType, dialogTitle: safe, UTI: type.UTI });
    return 'shared';
  } catch (e) {
    if (/cancel|dismiss/i.test(String((e as { message?: string })?.message ?? e))) return 'cancelled';
    throw e;
  }
}
