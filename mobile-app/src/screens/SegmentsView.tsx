import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { AsbLoader } from '../components/AsbLoader';
import { AppButton, Card, ChipGroup, Muted } from '../components/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../localization';
import { useTheme } from '../theme/ThemeProvider';
import { band, tabsFor, type SegmentTab, type Segments } from '../utils/segments';

/** Attendance and lateness statistics segmented by Areas, Branches and Employees (rpc_dashboard_segments: role-scoped on the server). */
export function SegmentsView() {
  const { t, lang } = useI18n(); const { colors } = useTheme();
  const [seg, setSeg] = useState<Segments | null>(null); const [failed, setFailed] = useState(false); const [tab, setTab] = useState<SegmentTab>('branches');
  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase.rpc('rpc_dashboard_segments');
    if (error) { setFailed(true); setSeg(null); return; }
    const d = data as Segments; setSeg(d); setTab((cur) => (tabsFor(d).includes(cur) ? cur : tabsFor(d)[0]));
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  if (failed) return <Card><Text style={{ color: colors.danger }}>{t.dashError}</Text><AppButton title={t.retry} onPress={load} /></Card>;
  if (!seg) return <AsbLoader size="inline" />;
  const nm = (x: { name: string; name_ar: string | null }) => (lang === 'ar' ? x.name_ar || x.name : x.name);
  const color = (p: number | null) => { const b = band(p); return b === 'good' ? colors.success : b === 'warn' ? colors.warning : b === 'bad' ? colors.danger : colors.border; };
  const label: Record<SegmentTab, string> = { areas: t.segAreas, branches: t.segBranches, employees: t.segEmployees };
  const bar = (p: number | null) => (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.border }}><View style={{ height: 8, borderRadius: 4, width: `${p ?? 0}%`, backgroundColor: color(p) }} /></View>
  );
  return (
    <View style={{ gap: 10 }}>
      <ChipGroup options={tabsFor(seg).map((k) => ({ id: k, label: label[k] }))} value={tab} onChange={(k) => setTab(k as SegmentTab)} />
      <Muted>{t.segRange}</Muted>
      {tab === 'areas' ? seg.areas.map((a) => (
        <Card key={a.area_id}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{a.code} — {nm(a)}</Text>
          <Muted>{a.branches} {t.navBranches} · {a.employees} {t.navEmployees} · {t.dashCheckedIn}: {a.today_checked_in}</Muted>
          <Text style={{ color: colors.text, fontSize: 13 }}>{t.dashPunctuality}: {a.punctuality_pct === null ? t.dashUnavail : `${a.punctuality_pct}%`} · {t.statLateArrivals}: {a.late_7d} · {t.statLateMinutes}: {a.late_minutes_7d}</Text>
          {bar(a.punctuality_pct)}
        </Card>
      )) : null}
      {tab === 'branches' ? seg.branches.map((b) => (
        <Card key={b.store_id}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{b.store_code} — {nm(b)}</Text>
          <Muted>{b.employees} {t.navEmployees} · {t.dashCheckedIn}: {b.today_checked_in} · {t.dashLate}: {b.today_late}</Muted>
          <Text style={{ color: colors.text, fontSize: 13 }}>{t.dashPunctuality}: {b.punctuality_pct === null ? t.dashUnavail : `${b.punctuality_pct}%`} · {t.statLateArrivals}: {b.late_7d} · {t.statLateMinutes}: {b.late_minutes_7d}</Text>
          {bar(b.punctuality_pct)}
        </Card>
      )) : null}
      {tab === 'employees' ? (seg.employees.length === 0 ? <Card><Muted>{t.noDataYet}</Muted></Card> : seg.employees.map((e) => (
        <Card key={e.employee_id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ color: colors.text, fontWeight: '700', flexShrink: 1 }}>{e.name}</Text><Text style={{ color: colors.muted }}>{e.staff_id} · {e.store_code}</Text>
          </View>
          <Text style={{ color: colors.text, fontSize: 13 }}>{t.statCheckIns}: {e.check_ins_30d} · {t.statLateArrivals}: {e.late_30d} · {t.statLateMinutes}: {e.late_minutes_30d} · {t.dashPunctuality}: {e.punctuality_pct === null ? t.dashUnavail : `${e.punctuality_pct}%`}</Text>
          {bar(e.punctuality_pct)}
        </Card>
      ))) : null}
    </View>
  );
}
