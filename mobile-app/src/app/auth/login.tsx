import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useAuth, type SignInError } from '../../auth/AuthProvider';
import { BrandHeader } from '../../components/BrandHeader';
import { AppButton, Card, Screen, TextField } from '../../components/ui';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { isValidEmail, isValidLoginId } from '../../utils/validation';

export default function Login() {
  const { t, lang, setLang } = useI18n();
  const { colors } = useTheme();
  const { signInWithId, signInWithEmail } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<'id' | 'email'>('id');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errId, setErrId] = useState<string | null>(null);
  const [errPw, setErrPw] = useState<string | null>(null);
  const [errForm, setErrForm] = useState<string | null>(null);

  const msg = (e: SignInError) => ({ invalid: t.errInvalidCredentials, too_many: t.errTooMany, network: t.errNetwork, generic: t.errGeneric }[e]);

  async function submit() {
    setErrForm(null);
    const idOk = identifier.trim() !== '' && (mode === 'id' ? isValidLoginId(identifier) : isValidEmail(identifier));
    setErrId(identifier.trim() === '' ? t.errRequired : idOk ? null : mode === 'id' ? t.errLoginId : t.errEmail);
    setErrPw(password === '' ? t.errRequired : null);
    if (!idOk || password === '') return;
    setBusy(true);
    const err = mode === 'id' ? await signInWithId(identifier, password) : await signInWithEmail(identifier, password);
    setBusy(false);
    if (err) setErrForm(msg(err)); // navigation happens through the auth gate when the session appears
  }

  return (
    <Screen>
      <BrandHeader lang={lang} />
      <Card>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>{t.loginTitle}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['id', 'email'] as const).map((m) => (
            <Pressable key={m} accessibilityRole="tab" accessibilityState={{ selected: mode === m }} onPress={() => { setMode(m); setIdentifier(''); setErrId(null); setErrForm(null); }}
              style={{ flex: 1, padding: 10, borderRadius: 10, alignItems: 'center', backgroundColor: mode === m ? colors.primary : 'transparent', borderWidth: 1, borderColor: colors.primary }}>
              <Text style={{ color: mode === m ? colors.onPrimary : colors.primary, fontWeight: '600' }}>{m === 'id' ? t.tabId : t.tabEmail}</Text>
            </Pressable>
          ))}
        </View>
        <TextField label={mode === 'id' ? t.loginIdLabel : t.emailLabel} value={identifier} onChangeText={setIdentifier} error={errId}
          keyboardType={mode === 'email' ? 'email-address' : 'default'} textContentType={mode === 'email' ? 'emailAddress' : 'username'} />
        <TextField label={t.passwordLabel} value={password} onChangeText={setPassword} secure error={errPw} textContentType="password" onSubmitEditing={submit} />
        {errForm ? <Text accessibilityLiveRegion="polite" style={{ color: colors.danger }}>{errForm}</Text> : null}
        <AppButton title={t.signIn} onPress={submit} loading={busy} />
      </Card>
      <AppButton variant="ghost" title={t.forgotPassword} onPress={() => router.push('/auth/forgot-password')} />
      <AppButton variant="ghost" title={t.haveInvite} onPress={() => router.push('/auth/accept-invite')} />
      <AppButton variant="ghost" title={t.language} onPress={() => setLang(lang === 'ar' ? 'en' : 'ar')} />
    </Screen>
  );
}
