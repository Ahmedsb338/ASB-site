import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Text, TextInput, View } from 'react-native';
import { AppButton, Card, Pill, StateBanner } from '../../components/ui';
import { precheck, registerPasskey, requestChallenge, submitAttendance } from '../../lib/attendanceApi';
import { createPasskey, getPasskeyAssertion, passkeysSupported } from '../../lib/passkeys';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { attendanceMessage } from '../../utils/attendanceCodes';

type Kind = 'check_in' | 'check_out';

export default function AttendanceCard() {
  const { t, isRTL } = useI18n();
  const { colors } = useTheme();
  const [hasPasskey, setHasPasskey] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [pending, setPending] = useState<{ kind: Kind; late: number } | null>(null);
  const [reason, setReason] = useState('');

  const loadPasskeys = useCallback(async () => {
    const { data, error } = await supabase.rpc('rpc_my_passkeys');
    setHasPasskey(error ? null : ((data as unknown[]) ?? []).length > 0);
  }, []);
  useEffect(() => { void loadPasskeys(); }, [loadPasskeys]);

  const fail = (text: string) => { setMsg({ text, ok: false }); setBusy(false); };
  const serverMsg = (status: number, code?: string, error?: string) =>
    error && /^[A-Z_]+$/.test(error) ? attendanceMessage(t, error) : status === 503 || error === 'passkey_not_configured' ? t.pkNotConfigured : status === 429 ? t.errTooMany : error === 'network_error' ? t.errNetwork : code ? attendanceMessage(t, code) : t.errGeneric;

  async function setupPasskey() {
    setMsg(null); setBusy(true);
    if (!passkeysSupported()) return fail(t.pkUnsupported);
    const ch = await requestChallenge('register');
    if (!ch.ok) return fail(serverMsg(ch.status, undefined, ch.error));
    let response; try { response = await createPasskey(ch.data.options); } catch { return fail(t.pkCancelled); }
    const r = await registerPasskey(ch.data.challenge_id, response, Platform.OS);
    if (!r.ok) return fail(serverMsg(r.status, undefined, r.error));
    setBusy(false); setMsg({ text: t.passkeyDone, ok: true }); await loadPasskeys();
  }

  async function start(kind: Kind) {
    setMsg(null); setBusy(true);
    const pre = await precheck(kind);
    if (!pre.ok) return fail(serverMsg(pre.status, undefined, pre.error));
    if (pre.data.code) return fail(attendanceMessage(t, pre.data.code));
    if (pre.data.requires_justification) { setBusy(false); setPending({ kind, late: pre.data.late_minutes }); return; }
    await proceed(kind);
  }

  async function proceed(kind: Kind, justification?: string) {
    setBusy(true);
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return fail(t.locDenied);
    let loc: Location.LocationObject;
    try { loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest }); } catch { return fail(t.errGeneric); }
    if ((loc as { mocked?: boolean }).mocked) return fail(t.locMocked);
    if (!passkeysSupported()) return fail(t.pkUnsupported);
    const ch = await requestChallenge(kind);
    if (!ch.ok) return fail(ch.error === 'no_passkey' ? t.passkeyNone : serverMsg(ch.status, undefined, ch.error));
    let assertion; try { assertion = await getPasskeyAssertion(ch.data.options); } catch { return fail(t.pkCancelled); }
    const r = await submitAttendance({
      event_type: kind, challenge_id: ch.data.challenge_id, assertion, latitude: loc.coords.latitude, longitude: loc.coords.longitude,
      accuracy_m: loc.coords.accuracy ?? 9999, idempotency_key: Crypto.randomUUID(), justification,
    });
    if (!r.ok) {
      const code = (r as { error: string }).error; // rejected attempts return {status:'rejected', code} with HTTP 422
      return fail(serverMsg(r.status, undefined, code));
    }
    setBusy(false); setPending(null); setReason('');
    setMsg({ text: t.attDone, ok: true });
  }

  return (
    <Card>
      <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t.attendanceTitle}</Text>
      {hasPasskey === false ? <StateBanner kind="info" text={t.passkeyNone} /> : hasPasskey ? <Pill text={t.passkeyReady} tone={colors.success} /> : null}
      {pending ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: colors.danger }}>{pending.late} {t.attLateMin}</Text>
          <Text style={{ color: colors.muted }}>{t.attJustify}</Text>
          <TextInput value={reason} onChangeText={setReason} multiline accessibilityLabel={t.attJustify}
            style={{ minHeight: 80, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 10, color: colors.text, textAlign: isRTL ? 'right' : 'left', textAlignVertical: 'top' }} />
          <AppButton title={t.attConfirm} disabled={reason.trim().length < 3} loading={busy} onPress={() => proceed(pending.kind, reason.trim())} />
          <AppButton variant="ghost" title={t.attCancel} onPress={() => { setPending(null); setReason(''); }} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><AppButton title={t.checkIn} loading={busy} disabled={hasPasskey === false} onPress={() => start('check_in')} /></View>
          <View style={{ flex: 1 }}><AppButton title={t.checkOut} loading={busy} disabled={hasPasskey === false} onPress={() => start('check_out')} variant="ghost" /></View>
        </View>
      )}
      {hasPasskey === false ? <AppButton variant="ghost" title={t.passkeySetup} loading={busy} onPress={setupPasskey} /> : null}
      {msg ? <StateBanner kind={msg.ok ? 'success' : 'error'} text={msg.text} /> : null}
    </Card>
  );
}
