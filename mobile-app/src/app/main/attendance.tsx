import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { Card, Muted, Screen } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { fmt } from '../../utils/issueText';

type Mine = { event_type: 'check_in' | 'check_out'; business_date: string; server_ts: string; late_minutes: number; early_minutes: number };
type Today = { staff_id: string; employee_name: string; store_name: string; check_in_local: string; check_out_local: string | null; late_minutes: number; status: string };

export default function Attendance() {
  const { role } = useAuth();
  return role === 'employee' ? <MyAttendance /> : <Monitoring />;
}

function MyAttendance() {
  const { t } = useI18n(); const { colors } = useTheme(); const { profile } = useAuth();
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
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{t.attMine}</Text>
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

function Monitoring() {
  const { t } = useI18n(); const { colors } = useTheme();
  const [rows, setRows] = useState<Today[] | null>(null); const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    const s = await supabase.rpc('rpc_dashboard_summary'); // provides the server's Cairo business date; scope and authorization stay server-side
    if (s.error) { setFailed(true); setRows([]); return; }
    const day = (s.data as { today: string }).today;
    const r = await supabase.rpc('rpc_attendance_report', { p_from: day, p_to: day });
    if (r.error) { setFailed(true); setRows([]); } else setRows((r.data as Today[]) ?? []);
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  return (
    <Screen>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{t.attToday}</Text>
      {failed ? <Text style={{ color: colors.danger }}>{t.errGeneric}</Text> : null}
      {rows === null ? <Muted>{t.loading}</Muted> : rows.length === 0 && !failed ? <Card><Muted>{t.attNone}</Muted></Card> : rows.map((r, i) => (
        <Card key={i}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ color: colors.text, fontWeight: '700', flexShrink: 1 }}>{r.employee_name}</Text>
            <Text style={{ color: colors.muted }}>{r.staff_id}</Text>
          </View>
          <Muted>{r.store_name}</Muted>
          <Text style={{ color: r.status === 'late' ? '#D97706' : r.status === 'missing_checkout' ? colors.muted : colors.success, fontWeight: '600' }}>
            {t.attIn} {r.check_in_local.slice(11, 16)} · {r.status === 'late' ? fmt(t.attLate, { m: r.late_minutes }) : r.status === 'missing_checkout' ? t.attMissingOut : t.attOnTime}{r.check_out_local ? ` · ${t.attOut} ${r.check_out_local.slice(11, 16)}` : ''}
          </Text>
        </Card>
      ))}
    </Screen>
  );
}
