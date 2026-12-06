import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { useRouter } from 'expo-router';
import { AppButton, Card, Muted, Screen, PageHeader } from '../../components/ui';
import AttendanceCard from '../../screens/employee/AttendanceCard';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { fmt } from '../../utils/issueText';

type Mine = { event_type: 'check_in' | 'check_out'; business_date: string; server_ts: string; late_minutes: number; early_minutes: number };

export default function Attendance() {
  return <MyAttendance />; // route access: employee and store manager only (navigation/config.ts); history is limited to the caller's own rows by RLS + employee filter
}

function MyAttendance() {
  const { t } = useI18n(); const { colors } = useTheme(); const { profile } = useAuth(); const router = useRouter();
  const [rows, setRows] = useState<Mine[] | null>(null); const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    const e = await supabase.from('employees').select('id').eq('profile_id', profile?.id ?? '').maybeSingle();
    if (e.error || !e.data) { setFailed(!!e.error); setRows([]); return; }
    const { data, error } = await supabase.from('attendance_events').select('event_type, business_date, server_ts, late_minutes, early_minutes').eq('employee_id', e.data.id).order('server_ts', { ascending: false }).limit(30);
    if (error) { setFailed(true); setRows([]); } else setRows((data as Mine[]) ?? []);
  }, [profile?.id]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const hm = (ts: string) => { try { return new Date(ts).toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }); } catch { return ts.slice(11, 16); } };
  return (
    <Screen>
      <PageHeader title={t.attOwnTitle} />
      <AttendanceCard />
      <AppButton title={t.excOpen} variant="ghost" onPress={() => router.push('/main/excuses' as never)} />
      <Text style={{ color: colors.text, fontWeight: '700' }}>{t.attMine}</Text>
      {failed ? <Text style={{ color: colors.danger }}>{t.errGeneric}</Text> : null}
      {rows === null ? <Muted>{t.loading}</Muted> : rows.length === 0 ? <Card><Muted>{t.attNone}</Muted></Card> : rows.map((r, i) => (
        <Card key={i}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{r.event_type === 'check_in' ? t.attIn : t.attOut} · {r.business_date}</Text>
            <Text style={{ color: colors.text }}>{hm(r.server_ts)}</Text>
          </View>
          {r.event_type === 'check_in' ? <Muted>{r.late_minutes > 0 ? fmt(t.attLate, { m: r.late_minutes }) : t.attOnTime}</Muted> : r.early_minutes > 0 ? <Muted>{r.early_minutes} min</Muted> : null}
        </Card>
      ))}
    </Screen>
  );
}
