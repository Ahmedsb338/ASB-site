import { useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AddUserButton } from '../../components/AddUser';
import { AppButton, Card, Muted, TextField, PageHeader } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { fmt } from '../../utils/issueText';

type Row = { id: string; profile_id: string; staff_id: string; status: string; profiles: { full_name: string; status: string } | null; stores: { name: string; name_ar: string | null; store_code: string } | null };

const EmployeeRow = React.memo(function EmployeeRow({ r, lang, canManage, onAction }: { r: Row; lang: 'ar' | 'en'; canManage: boolean; onAction: (r: Row, a: 'suspend' | 'reactivate' | 'remove') => void }) {
  const { colors } = useTheme(); const { t } = useI18n();
  const st = r.profiles?.status ?? 'active';
  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ color: colors.text, fontWeight: '700', flexShrink: 1 }}>{r.profiles?.full_name ?? '—'}</Text>
        <Text style={{ color: colors.muted }}>{r.staff_id}</Text>
      </View>
      <Muted>{r.stores ? `${lang === 'ar' ? r.stores.name_ar || r.stores.name : r.stores.name} (${r.stores.store_code})` : ''}</Muted>
      {st === 'suspended' ? <Text style={{ color: colors.warning, fontWeight: '700' }}>{t.userStatusSuspended}</Text> : st === 'deactivated' ? <Text style={{ color: colors.danger, fontWeight: '700' }}>{t.userStatusDeactivated}</Text> : null}
      {canManage && st !== 'deactivated' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><AppButton title={st === 'suspended' ? t.userReactivate : t.userSuspend} variant="ghost" onPress={() => onAction(r, st === 'suspended' ? 'reactivate' : 'suspend')} /></View>
          <View style={{ flex: 1 }}><AppButton title={t.userRemove} variant="danger" onPress={() => onAction(r, 'remove')} /></View>
        </View>
      ) : null}
    </Card>
  );
});

/** Read-only list, virtualized for speed. Rows are limited by RLS: master all, area manager own area, store manager own store. */
export default function Employees() {
  const { t, lang } = useI18n(); const { colors } = useTheme(); const { role } = useAuth();
  const canManage = role === 'master' || role === 'area_manager'; // buttons only; rpc_set_user_status enforces the real scope on the server
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null); const [failed, setFailed] = useState(false); const [q, setQ] = useState('');
  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase.from('employees').select('id, profile_id, staff_id, status, profiles(full_name, status), stores(name, name_ar, store_code)').order('staff_id').limit(500);
    if (error) { setFailed(true); setRows([]); } else setRows((data as unknown as Row[]) ?? []);
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const onAction = useCallback((r: Row, a: 'suspend' | 'reactivate' | 'remove') => {
    const msg = a === 'remove' ? t.userConfirmRemove : a === 'suspend' ? t.userConfirmSuspend : t.userConfirmReactivate;
    Alert.alert(r.profiles?.full_name ?? r.staff_id, msg, [{ text: t.cancel, style: 'cancel' }, { text: a === 'remove' ? t.userRemove : a === 'suspend' ? t.userSuspend : t.userReactivate, style: a === 'remove' ? 'destructive' : 'default', onPress: async () => {
      const { data, error } = await supabase.rpc('rpc_set_user_status', { p_profile_id: r.profile_id, p_action: a });
      if (error) return setNote({ text: error.code === '42501' ? t.errForbidden : t.errGeneric, ok: false });
      if (data && (data as { ok: boolean }).ok === false) return setNote({ text: t.userInvalidState, ok: false });
      setNote({ text: t.userDone, ok: true }); await load();
    } }]);
  }, [t, load]);
  const shown = useMemo(() => { const n = q.trim().toLowerCase(); return (rows ?? []).filter((r) => !n || r.staff_id.toLowerCase().includes(n) || (r.profiles?.full_name ?? '').toLowerCase().includes(n)); }, [rows, q]);
  const header = (
    <View style={{ gap: 12, paddingBottom: 8 }}>
      <PageHeader title={t.navEmployees} />
      <AddUserButton />
      <TextField label={t.empSearch} value={q} onChangeText={setQ} />
      {failed ? <Text style={{ color: colors.danger }}>{t.errGeneric}</Text> : null}
      {note ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: note.ok ? colors.success : colors.danger, fontWeight: '700' }}>{note.text}</Text> : null}
      <Muted>{rows === null ? t.loading : fmt(t.empCount, { count: shown.length })}</Muted>
    </View>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={[]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <FlatList
          data={shown} keyExtractor={(r) => r.id} renderItem={({ item }) => <EmployeeRow r={item} lang={lang} canManage={canManage} onAction={onAction} />}
          ListHeaderComponent={header} ListEmptyComponent={rows !== null && !failed ? <Card><Muted>{t.empNone}</Muted></Card> : undefined}
          contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 120 }} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          initialNumToRender={12} maxToRenderPerBatch={12} windowSize={7} removeClippedSubviews
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
