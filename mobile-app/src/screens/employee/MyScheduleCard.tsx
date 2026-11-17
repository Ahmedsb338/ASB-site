import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton, Card, Muted } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { displayScheduleCode } from '../../utils/scheduleCodes';

type Row = { work_date: string; leave_status: string | null; shift: { code: string; name: string; start_time: string; end_time: string } | null };

export default function MyScheduleCard() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const { profile } = useAuth();
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState(false);

  const base = new Date(); const first = new Date(base.getFullYear(), base.getMonth() + offset, 1);
  const y = first.getFullYear(), m = first.getMonth() + 1;
  const pad = (n: number) => String(n).padStart(2, '0');
  const from = `${y}-${pad(m)}-01`; const to = `${y}-${pad(m)}-${pad(new Date(y, m, 0).getDate())}`;

  const load = useCallback(async () => {
    if (!profile) return;
    setRows(null); setErr(false);
    const me = await supabase.from('employees').select('id').eq('profile_id', profile.id).maybeSingle(); // managers can read the whole store, so filter to myself
    if (me.error || !me.data) { setRows([]); return; }
    const { data, error } = await supabase.from('schedule_entries').select('work_date, leave_status, shift:shift_definitions(code, name, start_time, end_time)')
      .eq('employee_id', me.data.id).gte('work_date', from).lte('work_date', to).order('work_date');
    if (error) setErr(true); else setRows((data as unknown as Row[]) ?? []);
  }, [profile, from, to]);
  useEffect(() => { void load(); }, [load]);

  // Codes are fixed identifiers: shown exactly as stored (never translated or reformatted), identical in Arabic and English.
  const label = (r: Row) => r.leave_status ? displayScheduleCode(r.leave_status)
    : r.shift ? `${displayScheduleCode(r.shift.code)}  ${r.shift.start_time.slice(0, 5)}–${r.shift.end_time.slice(0, 5)}` : '';
  return (
    <Card>
      <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t.mySchedule} — {y}-{pad(m)}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><AppButton variant="ghost" title={t.prevMonth} onPress={() => setOffset((o) => o - 1)} /></View>
        <View style={{ flex: 1 }}><AppButton variant="ghost" title={t.nextMonth} onPress={() => setOffset((o) => o + 1)} /></View>
      </View>
      {err ? <Text style={{ color: colors.danger }}>{t.errGeneric}</Text> : rows === null ? <Muted>{t.loading}</Muted> : rows.length === 0 ? <Muted>{t.noScheduleMonth}</Muted> : rows.map((r) => (
        <Text key={r.work_date} style={{ color: colors.text }}>{r.work_date.slice(8)}  •  {label(r)}</Text>
      ))}
    </Card>
  );
}
