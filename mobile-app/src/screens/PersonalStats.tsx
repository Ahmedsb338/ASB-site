import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { Card, Muted } from '../components/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../localization';
import { useTheme } from '../theme/ThemeProvider';
import { summarizeOwn, type Ev, type Stats } from '../utils/personalStats';

/** Personal analytics from the user's OWN attendance events (RLS returns only the caller's rows for an employee-scoped query). */
export function PersonalStats() {
  const { t } = useI18n(); const { colors } = useTheme(); const { profile } = useAuth();
  const [s, setS] = useState<Stats | null>(null); const [failed, setFailed] = useState(false);
  useEffect(() => { (async () => {
    if (!profile?.id) return;
    const e = await supabase.from('employees').select('id').eq('profile_id', profile.id).maybeSingle();
    if (e.error) return setFailed(true);
    if (!e.data) return setS(summarizeOwn([]));
    const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const { data, error } = await supabase.from('attendance_events').select('event_type, late_minutes').eq('employee_id', e.data.id).gte('business_date', since).limit(200);
    if (error) return setFailed(true);
    setS(summarizeOwn((data as Ev[]) ?? []));
  })(); }, [profile?.id]);
  if (failed) return <Card><Text style={{ color: colors.danger }}>{t.errGeneric}</Text></Card>;
  if (!s) return <Card><Muted>{t.loading}</Muted></Card>;
  const tile = (label: string, v: string | number, tone?: string) => (
    <View key={label} style={{ flexGrow: 1, flexBasis: '45%', backgroundColor: colors.bg, borderRadius: 12, padding: 10 }} accessible accessibilityLabel={`${label}: ${v}`}>
      <Text numberOfLines={2} style={{ color: colors.muted, fontSize: 12 }}>{label}</Text>
      <Text style={{ color: tone ?? colors.text, fontSize: 22, fontWeight: '800' }}>{v}</Text>
    </View>
  );
  return (
    <Card>
      <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>{t.myStatsTitle}</Text>
      {s.checkIns === 0 ? <Muted>{t.statsNoData}</Muted> : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {tile(t.statCheckIns, s.checkIns)}{tile(t.statLateArrivals, s.late, s.late ? colors.warning : undefined)}
          {tile(t.statLateMinutes, s.lateMinutes)}{tile(t.statOnTime, s.onTimePct === null ? t.dashUnavail : `${s.onTimePct}%`, colors.success)}
        </View>
      )}
    </Card>
  );
}
