import React, { useCallback, useEffect, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { AppButton, Card, Muted, Screen, PageHeader } from '../../components/ui';
import { AsbLoader } from '../../components/AsbLoader';
import { rpcErrorMessage } from '../../lib/rpcErrors';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { parsePrefs, type NotificationPrefs } from '../../utils/notificationPrefs';

/** Optional notification preferences. Stored server-side per user (synchronised across devices). Mandatory notifications are shown as always on and are not toggles. */
export default function Notifications() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [prefs, setPrefs] = useState<NotificationPrefs | null | 'error'>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('rpc_get_notification_preferences');
    setPrefs(error ? 'error' : parsePrefs(data));
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function toggle(next: boolean) {
    if (!prefs || prefs === 'error') return;
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc('rpc_set_notification_preference', { p_category: 'attendance_reminders', p_enabled: next });
    setBusy(false);
    if (error) return setMsg({ text: rpcErrorMessage(t, error), ok: false });
    setPrefs({ ...prefs, attendanceReminders: next }); // shown only after the server accepted it
    setMsg({ text: t.notifSaved, ok: true });
  }

  return (
    <Screen>
      <PageHeader title={t.notifTitle} />
      {prefs === null ? <AsbLoader size="inline" /> : prefs === 'error' ? (
        <Card><Text style={{ color: colors.danger }}>{t.notifLoadFail}</Text><AppButton compact title={t.retry} variant="ghost" onPress={load} /></Card>
      ) : (<>
        <Card>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{t.notifOptional}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text }}>{t.notifReminders}</Text>
              <Muted>{t.notifRemindersNote}</Muted>
            </View>
            <Switch accessibilityLabel={t.notifReminders} value={prefs.attendanceReminders} disabled={busy} onValueChange={toggle} trackColor={{ true: colors.primary }} />
          </View>
          {msg ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: msg.ok ? colors.success : colors.danger }}>{msg.text}</Text> : null}
        </Card>
        <Card>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{t.notifMandatory}</Text>
          <Muted>{t.notifMandatoryNote}</Muted>
        </Card>
      </>)}
    </Screen>
  );
}
