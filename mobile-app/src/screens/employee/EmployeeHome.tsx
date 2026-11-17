import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { Card, Muted } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { RoleShell } from '../shared';
import AttendanceCard from './AttendanceCard';
import MyScheduleCard from './MyScheduleCard';

type MyStore = { store_name: string; store_name_ar: string | null; store_code: string; area_name: string; staff_id: string };

export function MyStoreCard() {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const [s, setS] = useState<MyStore | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    supabase.rpc('rpc_my_store').then(({ data, error }) => { if (error) setErr(true); else setS(((data as MyStore[]) ?? [])[0] ?? null); });
  }, []);
  if (err) return <Card><Text style={{ color: colors.danger }}>{t.errGeneric}</Text></Card>;
  if (!s) return <Card><Muted>{t.loading}</Muted></Card>;
  return (
    <Card>
      <Muted>{t.myStore}</Muted>
      <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{lang === 'ar' ? s.store_name_ar || s.store_name : s.store_name}</Text>
      <Muted>{t.storeCode}: {s.store_code}</Muted>
      <Muted>{t.area}: {s.area_name}</Muted>
      <Muted>{t.staffId}: {s.staff_id}</Muted>
    </Card>
  );
}

export default function EmployeeHome() {
  const { t } = useI18n();
  return (<RoleShell roleLabel={t.roleEmployee}><MyStoreCard /><AttendanceCard /><MyScheduleCard /></RoleShell>);
}
