import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, Text, View } from 'react-native';
import { AppButton, Card, IconAction, Muted, Screen, TextField, PageHeader } from '../../components/ui';
import { AsbLoader } from '../../components/AsbLoader';
import { registerPasskey, requestChallenge } from '../../lib/attendanceApi';
import { pinChange, pinReset, pinSet, pinStatus, type PinStatus } from '../../lib/pinApi';
import { createPasskey, passkeysSupported } from '../../lib/passkeys';
import { rpcErrorMessage } from '../../lib/rpcErrors';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { fmt } from '../../utils/issueText';
import { isStrongPin, pinErrorKey } from '../../utils/pin';

type Passkey = { id: string; device_label: string | null; created_at: string; last_used_at: string | null };
type Msg = { text: string; ok: boolean } | null;
type Mode = 'idle' | 'setup' | 'change' | 'reset';
const day = (iso: string) => iso.slice(0, 10);
const clock = (iso: string) => iso.slice(0, 16).replace('T', ' ');

/** Security: PIN (set / change / reset, all verified server-side by pin-api) and passkey management (existing WebAuthn flow in attendance-api + existing RPCs). No secret is ever shown or stored here. */
export default function Security() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [pin, setPin] = useState<PinStatus | null | 'error'>(null);
  const [mode, setMode] = useState<Mode>('idle');
  const [f, setF] = useState({ current: '', next: '', confirm: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [keys, setKeys] = useState<Passkey[] | null | 'error'>(null);
  const [kMsg, setKMsg] = useState<Msg>(null);
  const [kBusy, setKBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: k === 'password' ? v : v.replace(/[^0-9]/g, '') })); // PIN fields are digits only

  const loadPin = useCallback(async () => { const r = await pinStatus(); setPin(r.ok ? r.data : 'error'); }, []);
  const loadKeys = useCallback(async () => {
    const { data, error } = await supabase.rpc('rpc_my_passkeys');
    setKeys(error ? 'error' : ((data as Passkey[]) ?? []));
  }, []);
  useEffect(() => { void loadPin(); void loadKeys(); }, [loadPin, loadKeys]);

  const text = (key: ReturnType<typeof pinErrorKey>, lockedUntil?: string | null) => fmt(t[key], { time: lockedUntil ? clock(lockedUntil) : '' });
  const reset = () => { setMode('idle'); setF({ current: '', next: '', confirm: '', password: '' }); setErrors({}); };

  async function submit() {
    setMsg(null);
    const e: Record<string, string> = {};
    if (mode === 'change' && !/^[0-9]{6}$/.test(f.current)) e.current = t.errPinInvalid;
    if (!isStrongPin(f.next)) e.next = t.errPinFormat;
    else if (f.confirm !== f.next) e.confirm = t.errPinMismatch;
    if ((mode === 'setup' || mode === 'reset') && !f.password) e.password = t.errReauth;
    setErrors(e); if (Object.keys(e).length) return;
    setBusy(true);
    const r = mode === 'change' ? await pinChange(f.current, f.next) : mode === 'setup' ? await pinSet(f.next, f.password) : await pinReset(f.next, f.password);
    setBusy(false);
    if (!r.ok) {
      const key = pinErrorKey(r.error, r.status);
      setMsg({ text: text(key), ok: false });
      if (key === 'errPinLocked') void loadPin();
      return;
    }
    setMsg({ text: mode === 'change' ? t.secPinChangedDone : mode === 'setup' ? t.secPinSetDone : t.secPinResetDone, ok: true });
    reset(); void loadPin();
  }

  async function addPasskey() {
    setKMsg(null); setKBusy(true);
    const fail = (m: string) => { setKMsg({ text: m, ok: false }); setKBusy(false); };
    if (!passkeysSupported()) return fail(t.pkUnsupported);
    const ch = await requestChallenge('register');
    if (!ch.ok) return fail(ch.status === 503 || ch.error === 'passkey_not_configured' ? t.pkNotConfigured : ch.status === 429 ? t.errTooMany : ch.error === 'network_error' ? t.errNetwork : t.errGeneric);
    let response; try { response = await createPasskey(ch.data.options); } catch { return fail(t.pkCancelled); }
    const r = await registerPasskey(ch.data.challenge_id, response, Platform.OS);
    if (!r.ok) return fail(r.status === 429 ? t.errTooMany : r.error === 'duplicate' ? t.errDuplicate : r.error === 'network_error' ? t.errNetwork : t.errGeneric);
    setKBusy(false); setKMsg({ text: t.passkeyDone, ok: true }); await loadKeys();
  }
  function confirmRevoke(k: Passkey) {
    Alert.alert(t.secPasskeyRevokeTitle, `${k.device_label || t.secPasskeyDefaultLabel}\n\n${t.secPasskeyRevokeBody}`, [
      { text: t.cancel, style: 'cancel' },
      { text: t.secPasskeyRevoke, style: 'destructive', onPress: async () => {
        setKMsg(null);
        const { error } = await supabase.rpc('rpc_revoke_my_passkey', { p_id: k.id });
        if (error) setKMsg({ text: error.code === '22023' ? t.secPasskeyGone : rpcErrorMessage(t, error), ok: false });
        else setKMsg({ text: t.secPasskeyRevoked, ok: true });
        await loadKeys();
      } },
    ]);
  }
  const banner = (m: Msg) => (m ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: m.ok ? colors.success : colors.danger, fontWeight: '700' }}>{m.text}</Text> : null);

  return (
    <Screen>
      <PageHeader title={t.secTitle} />

      <Card>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t.secPinTitle}</Text>
        {pin === null ? <AsbLoader size="inline" /> : pin === 'error' ? (<><Text style={{ color: colors.danger }}>{t.errGeneric}</Text><AppButton compact title={t.retry} variant="ghost" onPress={loadPin} /></>) : (<>
          <Text style={{ color: colors.text }}>{pin.has_pin ? t.secPinSet : t.secPinNone}</Text>
          {pin.locked_until ? <Text style={{ color: colors.danger }}>{fmt(t.secPinLockedUntil, { time: clock(pin.locked_until) })}</Text> : null}
          {mode === 'idle' ? (<>
            {!pin.has_pin ? <AppButton compact title={t.secPinSetup} onPress={() => { setMsg(null); setMode('setup'); }} /> : (<>
              <AppButton compact title={t.secPinChange} onPress={() => { setMsg(null); setMode('change'); }} />
              <AppButton compact title={t.secPinForgot} variant="ghost" onPress={() => { setMsg(null); setMode('reset'); }} />
            </>)}
          </>) : (<>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{mode === 'change' ? t.secPinChange : mode === 'setup' ? t.secPinSetup : t.secPinReset}</Text>
            {mode === 'change' ? <TextField refined secure label={t.secPinCurrent} value={f.current} onChangeText={set('current')} error={errors.current} keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" autoComplete="off" /> : null}
            <TextField refined secure label={mode === 'change' ? t.secPinNew : t.secPinField} value={f.next} onChangeText={set('next')} error={errors.next} keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" autoComplete="off" />
            <TextField refined secure label={t.secPinConfirm} value={f.confirm} onChangeText={set('confirm')} error={errors.confirm} keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" autoComplete="off" />
            <Muted>{t.secPinRule}</Muted>
            {mode !== 'change' ? <TextField refined secure label={t.secPasswordReauth} value={f.password} onChangeText={set('password')} error={errors.password} textContentType="password" autoComplete="off" /> : null}
            <AppButton compact title={t.confirm} onPress={submit} loading={busy} />
            <AppButton compact title={t.cancel} variant="ghost" onPress={reset} />
          </>)}
        </>)}
        {banner(msg)}
        <Muted>{t.secPinNote}</Muted>
      </Card>

      <Card>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t.secPasskeysTitle}</Text>
        {keys === null ? <AsbLoader size="inline" /> : keys === 'error' ? (<><Text style={{ color: colors.danger }}>{t.errGeneric}</Text><AppButton compact title={t.retry} variant="ghost" onPress={loadKeys} /></>) : keys.length === 0 ? <Muted>{t.secPasskeyNone}</Muted> : keys.map((k, i) => (
          <View key={k.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>{k.device_label || t.secPasskeyDefaultLabel}</Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>{fmt(t.secPasskeyCreated, { date: day(k.created_at) })}</Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>{k.last_used_at ? fmt(t.secPasskeyLastUsed, { date: day(k.last_used_at) }) : t.secPasskeyNeverUsed}</Text>
            </View>
            <IconAction icon="trash" tone="danger" label={`${t.secPasskeyRevoke}: ${k.device_label || t.secPasskeyDefaultLabel}`} onPress={() => confirmRevoke(k)} />
          </View>
        ))}
        {banner(kMsg)}
        <AppButton compact title={t.secPasskeyAdd} onPress={addPasskey} loading={kBusy} />
      </Card>
    </Screen>
  );
}
