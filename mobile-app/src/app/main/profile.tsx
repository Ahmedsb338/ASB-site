import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton, Card, Muted, Screen, TextField } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';

type P = { full_name: string; display_name: string | null; email: string; phone: string | null };
const PHONE = /^\+?[0-9]{7,15}$/;

/** Users may edit only display name and phone through rpc_update_my_profile. Role, status, email and assignments are never editable here. */
export default function Profile() {
  const { t } = useI18n(); const { colors } = useTheme(); const { profile, role } = useAuth();
  const [p, setP] = useState<P | null>(null); const [display, setDisplay] = useState(''); const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null); const [phoneErr, setPhoneErr] = useState<string | undefined>();
  useEffect(() => { (async () => {
    if (!profile?.id) return;
    const { data, error } = await supabase.from('profiles').select('full_name, display_name, email, phone').eq('id', profile.id).maybeSingle();
    if (error || !data) return setMsg({ text: t.errGeneric, ok: false });
    setP(data as P); setDisplay((data as P).display_name ?? ''); setPhone((data as P).phone ?? '');
  })(); }, [profile?.id, t]);
  const roleLabel = role === 'master' ? t.roleMaster : role === 'area_manager' ? t.roleAreaManager : role === 'store_manager' ? t.roleStoreManager : t.roleEmployee;

  async function save() {
    setMsg(null); setPhoneErr(undefined);
    if (phone.trim() && !PHONE.test(phone.trim())) return setPhoneErr(t.errPhone);
    setBusy(true);
    const { error } = await supabase.rpc('rpc_update_my_profile', { p_display_name: display.trim() || null, p_phone: phone.trim() || null });
    setBusy(false);
    if (error) return setMsg({ text: error.code === 'PGRST202' || error.code === '42883' ? t.profUnavailable : t.errGeneric, ok: false });
    setMsg({ text: t.profSaved, ok: true });
  }
  return (
    <Screen>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{t.profTitle}</Text>
      <Card>
        <Muted>{t.profName}</Muted><Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{p?.full_name ?? '…'}</Text>
        <Muted>{t.profEmail}</Muted><Text style={{ color: colors.text }}>{p?.email ?? '…'}</Text>
        <Muted>{t.profRole}</Muted><Text style={{ color: colors.text }}>{roleLabel}</Text>
        <Muted>{t.profNote}</Muted>
      </Card>
      <Card>
        <TextField label={t.profDisplay} value={display} onChangeText={setDisplay} />
        <TextField label={t.profPhone} value={phone} onChangeText={setPhone} error={phoneErr} keyboardType="phone-pad" />
        {msg ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: msg.ok ? colors.success : colors.danger }}>{msg.text}</Text> : null}
        <AppButton title={t.profSave} onPress={save} loading={busy} disabled={!p} />
      </Card>
    </Screen>
  );
}
