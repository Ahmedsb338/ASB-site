import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Text } from 'react-native';
import { BrandHeader } from '../../components/BrandHeader';
import { AppButton, Card, Muted, Screen, TextField } from '../../components/ui';
import { callFunction } from '../../lib/api';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';

export default function ForgotPassword() {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit() {
    setErr(null);
    if (identifier.trim() === '') return setErr(t.errRequired);
    setBusy(true);
    const r = await callFunction<{ ok: boolean }>('request-password-reset', { identifier: identifier.trim() });
    setBusy(false);
    if (r.ok) return setSent(true); // identical answer whether or not the account exists
    setErr(r.status === 429 ? t.errTooMany : r.error === 'network_error' ? t.errNetwork : t.errGeneric);
  }
  return (
    <Screen>
      <BrandHeader lang={lang} />
      <Card>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>{t.forgotTitle}</Text>
        {sent ? <Text style={{ color: colors.success }}>{t.forgotSent}</Text> : (
          <>
            <Muted>{t.forgotHelp}</Muted>
            <TextField refined label={t.identifierLabel} value={identifier} onChangeText={setIdentifier} onSubmitEditing={submit} />
            {err ? <Text accessibilityLiveRegion="polite" style={{ color: colors.danger }}>{err}</Text> : null}
            <AppButton compact title={t.sendCode} onPress={submit} loading={busy} />
          </>
        )}
        <AppButton compact variant="ghost" title={t.haveCode} onPress={() => router.push('/auth/reset-password')} />
        <AppButton compact variant="ghost" title={t.backToLogin} onPress={() => router.replace('/auth/login')} />
      </Card>
    </Screen>
  );
}
