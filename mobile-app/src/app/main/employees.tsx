import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { AppButton, Card, Muted, Screen, TextField } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { fmt } from '../../utils/issueText';

type Row = { id: string; staff_id: string; status: string; profiles: { full_name: string } | null; stores: { name: string; name_ar: string | null; store_code: string } | null };

/** Read-only list. Rows are limited by RLS: master all, area manager own area, store manager own store. */
export default function Employees() {
  const { t, lang } = useI18n(); const { colors } = useTheme(); const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null); const [failed, setFailed] = useState(false); const [q, setQ] = useState('');
  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase.from('employees').select('id, staff_id, status, profiles(full_name), stores(name, name_ar, store_code)').order('staff_id').limit(500);
    if (error) { setFailed(true); setRows([]); } else setRows((data as unknown as Row[]) ?? []);
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const shown = useMemo(() => { const n = q.trim().toLowerCase(); return (rows ?? []).filter((r) => !n || r.staff_id.toLowerCase().includes(n) || (r.profiles?.full_name ?? '').toLowerCase().includes(n)); }, [rows, q]);
  return (
    <Screen>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{t.navEmployees}</Text>
      <AppButton title={`+ ${t.addUser}`} onPress={() => router.push('/main/invite' as never)} />
      <TextField label={t.empSearch} value={q} onChangeText={setQ} />
      {failed ? <Text style={{ color: colors.danger }}>{t.errGeneric}</Text> : null}
      <Muted>{rows === null ? t.loading : fmt(t.empCount, { count: shown.length })}</Muted>
      {rows !== null && shown.length === 0 && !failed ? <Card><Muted>{t.empNone}</Muted></Card> : null}
      {shown.map((r) => (
        <Card key={r.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ color: colors.text, fontWeight: '700', flexShrink: 1 }}>{r.profiles?.full_name ?? '—'}</Text>
            <Text style={{ color: colors.muted }}>{r.staff_id}</Text>
          </View>
          <Muted>{r.stores ? `${lang === 'ar' ? r.stores.name_ar || r.stores.name : r.stores.name} (${r.stores.store_code})` : ''}</Muted>
        </Card>
      ))}
    </Screen>
  );
}
