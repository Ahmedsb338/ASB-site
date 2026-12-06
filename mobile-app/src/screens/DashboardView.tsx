import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { AsbLoader } from '../components/AsbLoader';
import { AppButton, Card, Muted, StatTile } from '../components/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../localization';
import { useTheme } from '../theme/ThemeProvider';
import { fmt } from '../utils/issueText';

export type Summary = {
  generated_at: string; today: string; stores_in_scope: number;
  facts: { employees_total: number; checked_in_today: number; late_today: number; late_minutes_today: number; early_departures_today: number; missing_checkout_today: number; check_ins_7d: number; late_7d: number };
  calculated: { punctuality_pct_7d: number | null };
  schedule: { available: false; reason: string } | { available: true; scheduled_today: number; on_leave_today: number; off_today?: number; absent_today: number };
  trend: { date: string; check_ins: number; late: number }[];
  branches: { store_id: string; store_code: string; name: string; name_ar: string | null; check_ins: number; late: number; punctuality_pct: number | null }[];
};

export function useSummary() {
  const [s, setS] = useState<Summary | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setFailed(false);
    const { data, error } = await supabase.rpc('rpc_dashboard_summary');
    setLoading(false);
    if (error) { setFailed(true); setS(null); } else setS(data as Summary);
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  return { s, failed, loading, reload: load };
}

function Tile({ label, value, kind, tone }: { label: string; value: string | number; kind: 'fact' | 'calc'; tone?: string }) {
  const { t } = useI18n();
  return <StatTile label={label} value={value} tone={tone} caption={kind === 'fact' ? t.dashFacts : t.dashCalc} />;
}

/** Real, role-scoped data from rpc_dashboard_summary. Every tile is labelled as a database fact or a calculated metric; nothing is estimated. */
export function DashboardView() {
  const { t, lang } = useI18n(); const { colors } = useTheme();
  const { s, failed, loading, reload } = useSummary();
  if (loading && !s) return <View style={{ padding: 24 }}><AsbLoader size="inline" /></View>;
  if (failed || !s) return <Card><Text style={{ color: colors.danger }}>{t.dashError}</Text><AppButton title={t.retry} onPress={reload} /></Card>;
  const f = s.facts; const max = Math.max(1, ...s.trend.map((d) => d.check_ins));
  const time = new Date(s.generated_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) // Latin digits in both languages, same as every date in the app;
  return (
    <View style={{ gap: 12 }}>
      <Muted>{fmt(t.dashAsOf, { time, date: s.today })}</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Tile label={t.dashEmployees} value={f.employees_total} kind="fact" />
        <Tile label={t.dashCheckedIn} value={f.checked_in_today} kind="fact" tone={colors.success} />
        <Tile label={t.dashLate} value={f.late_today} kind="fact" tone={f.late_today ? colors.warning : undefined} />
        <Tile label={t.dashLateMin} value={f.late_minutes_today} kind="fact" />
        <Tile label={t.dashEarly} value={f.early_departures_today} kind="fact" />
        <Tile label={t.dashMissingOut} value={f.missing_checkout_today} kind="fact" />
        {s.schedule.available ? (<>
          <Tile label={t.dashScheduled} value={s.schedule.scheduled_today} kind="fact" />
          <Tile label={t.dashAbsent} value={s.schedule.absent_today} kind="calc" tone={s.schedule.absent_today ? colors.danger : undefined} />
          <Tile label={t.dashOnLeave} value={s.schedule.on_leave_today} kind="fact" />
          {s.schedule.off_today !== undefined ? <Tile label={t.dashOff} value={s.schedule.off_today} kind="fact" /> : null}
        </>) : null}
        <Tile label={t.dashPunctuality} value={s.calculated.punctuality_pct_7d === null ? t.dashUnavail : `${s.calculated.punctuality_pct_7d}%`} kind="calc" />
      </View>
      {!s.schedule.available ? <Muted>{t.dashNoSchedule}</Muted> : null}

      <Card>
        <Text style={{ color: colors.text, fontWeight: '700' }}>{t.dashTrend}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 96 }}>
          {s.trend.map((d) => (
            <View key={d.date} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: 96 }} accessible accessibilityLabel={`${d.date}: ${d.check_ins} / ${d.late}`}>
              <View style={{ width: '70%', height: Math.max(2, (d.check_ins / max) * 70), backgroundColor: colors.primary, borderRadius: 4 }}>
                {d.late > 0 ? <View style={{ position: 'absolute', bottom: 0, width: '100%', height: Math.max(2, (d.late / d.check_ins) * Math.max(2, (d.check_ins / max) * 70)), backgroundColor: colors.warning, borderRadius: 4 }} /> : null}
              </View>
              <Text style={{ color: colors.muted, fontSize: 10 }}>{d.date.slice(8)}</Text>
            </View>
          ))}
        </View>
      </Card>

      {s.branches.length > 0 ? (
        <Card>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{t.dashBranches}</Text>
          {s.branches.map((b) => (
            <View key={b.store_id} style={{ gap: 3 }}>
              <Text style={{ color: colors.text, fontSize: 13 }}>{lang === 'ar' ? b.name_ar || b.name : b.name} — {b.punctuality_pct === null ? t.dashUnavail : `${b.punctuality_pct}%`}</Text>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.border }}>
                <View style={{ height: 8, borderRadius: 4, width: `${b.punctuality_pct ?? 0}%`, backgroundColor: (b.punctuality_pct ?? 0) >= 90 ? colors.success : (b.punctuality_pct ?? 0) >= 75 ? colors.warning : colors.danger }} />
              </View>
            </View>
          ))}
        </Card>
      ) : null}

      <Card><Text style={{ color: colors.text, fontWeight: '700' }}>{t.dashAiTitle}</Text><Muted>{t.dashAiBlocked}</Muted></Card>
    </View>
  );
}
