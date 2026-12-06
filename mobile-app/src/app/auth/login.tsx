import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { useAuth, type SignInError } from '../../auth/AuthProvider';
import { BrandHeader } from '../../components/BrandHeader';
import { AppButton, Card, Screen, TextField } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { PASSKEY_LOGIN_ENABLED } from '../../lib/features';
import { passkeysSupported } from '../../lib/passkeys';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { isValidEmail, isValidLoginId } from '../../utils/validation';

export default function Login() {
  const { t, lang, setLang } = useI18n();
  const { colors, isDark, setPref } = useTheme();
  const { signInWithPasskey, signInWithId, signInWithEmail } = useAuth();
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

  async function passkeyLogin() {
    setErrForm(null); setBusy(true);
    const r = await signInWithPasskey();
    setBusy(false);
    if (r === null || r === 'cancelled') return;
    setErrForm(r === 'too_many' ? t.errTooMany : r === 'network' ? t.errNetwork : r === 'invalid' ? t.errPasskeyLogin : t.errGeneric);
  }
  const thin = { fontWeight: '300' as const, fontFamily: Platform.select({ android: 'sans-serif-light', default: undefined }) };
  const cornerBtn = (icon: 'globe' | 'contrast', label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, opacity: pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={20} color={colors.text} />
    </Pressable>
  );

  return (
    <Screen>
      {/* top corners: language (start) and light/dark theme (end); they mirror automatically in Arabic/RTL */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {cornerBtn('globe', `${t.switchLanguage} (${lang === 'ar' ? 'English' : 'العربية'})`, () => { void setLang(lang === 'ar' ? 'en' : 'ar'); })}
        {cornerBtn('contrast', t.switchTheme, () => { void setPref(isDark ? 'light' : 'dark'); })}
      </View>
      <BrandHeader lang={lang} />
      <Card>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 22, fontWeight: '700' }}>{t.loginTitle}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['id', 'email'] as const).map((m) => (
            <Pressable key={m} accessibilityRole="tab" accessibilityState={{ selected: mode === m }} onPress={() => { setMode(m); setIdentifier(''); setErrId(null); setErrForm(null); }}
              style={{ flex: 1, minHeight: 40, justifyContent: 'center', borderRadius: 10, alignItems: 'center', backgroundColor: mode === m ? colors.primary : 'transparent', borderWidth: 1, borderColor: mode === m ? colors.primary : colors.border }}>
              <Text style={{ color: mode === m ? colors.onPrimary : colors.muted, fontWeight: '600', fontSize: 14 }}>{m === 'id' ? t.tabId : t.tabEmail}</Text>
            </Pressable>
          ))}
        </View>
        <TextField label={mode === 'id' ? t.loginIdLabel : t.emailLabel} value={identifier} onChangeText={setIdentifier} error={errId}
          refined keyboardType={mode === 'email' ? 'email-address' : 'default'} textContentType={mode === 'email' ? 'emailAddress' : 'username'} returnKeyType="next" />
        <TextField refined label={t.passwordLabel} value={password} onChangeText={setPassword} secure error={errPw} textContentType="password" onSubmitEditing={submit} returnKeyType="go" />
        {errForm ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: colors.danger }}>{errForm}</Text> : null}
        <AppButton compact title={t.signIn} onPress={submit} loading={busy} />
      </Card>
      {/* secondary actions: subtle, thin-font text links (same destinations as before) */}
      <View style={{ alignItems: 'center', gap: 4 }}>
        {PASSKEY_LOGIN_ENABLED && passkeysSupported() ? (
          <Pressable accessibilityRole="link" onPress={passkeyLogin} hitSlop={8} style={{ minHeight: 40, justifyContent: 'center' }}>
            <Text style={[thin, { color: colors.primary, fontSize: 14, textDecorationLine: 'underline' }]}>{t.signInPasskey}</Text>
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="link" onPress={() => router.push('/auth/forgot-password')} hitSlop={8} style={{ minHeight: 40, justifyContent: 'center' }}>
          <Text style={[thin, { color: colors.primary, fontSize: 14, textDecorationLine: 'underline' }]}>{t.forgotPassword}</Text>
        </Pressable>
        <Pressable accessibilityRole="link" onPress={() => router.push('/auth/accept-invite')} hitSlop={8} style={{ minHeight: 40, justifyContent: 'center' }}>
          <Text style={[thin, { color: colors.muted, fontSize: 14, textDecorationLine: 'underline' }]}>{t.haveInvite}</Text>
        </Pressable>
      </View>
    </Screen>
  );
}
