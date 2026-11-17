import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Text } from 'react-native';
import { AppButton, Card, Screen, TextField } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { rpcErrorMessage } from '../../lib/rpcErrors';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { isValidAreaCode } from '../../utils/validation';

/** HR (master) only. Authorization and validation are enforced by rpc_create_area on the server; the route guard is presentation-level. */
export default function AreaNew() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const [f, setF] = useState({ code: '', name: '', nameAr: '', description: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  async function submit() {
    setError(null);
    const e: Record<string, string> = {};
    if (!isValidAreaCode(f.code)) e.code = t.errAreaCode;
    if (f.name.trim().length < 2) e.name = t.errName;
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const { error: err } = await supabase.rpc('rpc_create_area', {
      p_code: f.code.trim(), p_name: f.name.trim(), p_name_ar: f.nameAr.trim() || null, p_description: f.description.trim() || null,
    });
    setBusy(false);
    if (err) return setError(rpcErrorMessage(t, err));
    router.replace({ pathname: '/main/areas', params: { created: String(Date.now()) } } as never); // list reloads on focus and shows the success message
  }

  return (
    <Screen>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{t.newAreaTitle}</Text>
      <Card>
        <TextField label={t.areaCode} value={f.code} onChangeText={set('code')} error={errors.code} autoCapitalize="characters" />
        <TextField label={t.areaName} value={f.name} onChangeText={set('name')} error={errors.name} />
        <TextField label={t.areaNameAr} value={f.nameAr} onChangeText={set('nameAr')} />
        <TextField label={t.areaDescription} value={f.description} onChangeText={set('description')} />
        {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: colors.danger }}>{error}</Text> : null}
        <AppButton title={t.saveArea} onPress={submit} loading={busy} />
        <AppButton title={t.cancel} variant="ghost" onPress={() => router.back()} />
      </Card>
    </Screen>
  );
}
