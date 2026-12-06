import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Text } from 'react-native';
import { BrandHeader } from '../../components/BrandHeader';
import { AppButton, Card, Screen, TextField } from '../../components/ui';
import { callFunction } from '../../lib/api';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { isStrongEnoughPassword, isValidInviteToken } from '../../utils/validation';

export default function AcceptInvite() {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string }>();
  const [token, setToken] = useState(typeof params.token === 'string' ? params.token : '');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit() {
    setErr(null);
    if (!isValidInviteToken(token)) return setErr(t.errToken);
    if (!isStrongEnoughPassword(pw)) return setErr(t.errWeak);
    if (pw !== pw2) return setErr(t.errMismatch);
    setBusy(true);
    const r = await callFunction<{ ok: boolean }>('accept-invitation', { token: token.trim(), password: pw });
    setBusy(false);
    if (r.ok) return setDone(true);
    setErr(r.status === 429 ? t.errTooMany : r.error === 'network_error' ? t.errNetwork : r.error === 'weak_password' ? t.errWeak : r.error === 'invitation_invalid' ? t.errInviteInvalid : t.errGeneric);
  }

  return (
    <Screen>
      <BrandHeader lang={lang} />
      <Card>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>{t.acceptTitle}</Text>
        {done ? (
          <>
            <Text style={{ color: colors.success }}>{t.inviteDone}</Text>
            <AppButton compact title={t.backToLogin} onPress={() => router.replace('/auth/login')} />
          </>
        ) : (
          <>
            <TextField refined label={t.inviteCode} value={token} onChangeText={setToken} />
            <TextField refined label={t.newPassword} value={pw} onChangeText={setPw} secure textContentType="newPassword" />
            <TextField refined label={t.confirmPassword} value={pw2} onChangeText={setPw2} secure textContentType="newPassword" />
            {err ? <Text accessibilityLiveRegion="polite" style={{ color: colors.danger }}>{err}</Text> : null}
            <AppButton compact title={t.setPassword} onPress={submit} loading={busy} />
            <AppButton compact variant="ghost" title={t.backToLogin} onPress={() => router.replace('/auth/login')} />
          </>
        )}
      </Card>
    </Screen>
  );
}
