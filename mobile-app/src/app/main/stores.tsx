import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton, Card, IconAction, Muted, Screen, TextField, PageHeader } from '../../components/ui';
import { rpcErrorMessage } from '../../lib/rpcErrors';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { matchesBranch } from '../../utils/branchSearch';

type Store = { id: string; store_code: string; name: string; name_ar: string | null; radius_m: number; area_id: string; status: string };

export default function Stores() {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const { role } = useAuth();
  const canSuspend = role === 'master'; // HR only; the database enforces the same rule in rpc_suspend_store
  const router = useRouter();
  const { created, updated } = useLocalSearchParams<{ created?: string; updated?: string }>();
  const [stores, setStores] = useState<Store[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [banner, setBanner] = useState<{ text: string; ok: boolean } | null>(null);
  const [managers, setManagers] = useState<Record<string, string>>({}); // area_id -> area manager name
  const label = (x: { name: string; name_ar: string | null }) => (lang === 'ar' ? x.name_ar || x.name : x.name);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase.from('stores').select('id, store_code, name, name_ar, radius_m, area_id, status').order('store_code').limit(500);
    if (error) { setFailed(true); setStores([]); } else setStores((data as Store[]) ?? []);
    // Area manager names come from role assignments the caller is already allowed to read (RLS); anything not visible simply shows as unassigned.
    const m = await supabase.from('role_assignments').select('area_id, profiles(full_name)').eq('role', 'area_manager').is('revoked_at', null);
    if (!m.error) {
      const map: Record<string, string> = {};
      for (const r of (m.data ?? []) as unknown as { area_id: string | null; profiles: { full_name: string } | null }[]) if (r.area_id && r.profiles?.full_name) map[r.area_id] = r.profiles.full_name;
      setManagers(map);
    }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load, created, updated]));

  const shown = useMemo(() => (stores ?? []).filter((s) => matchesBranch(s, query)), [stores, query]);

  function confirmSuspend(s: Store) {
    Alert.alert(t.suspendBranch, `${s.store_code} — ${label(s)}\n\n${t.suspendBranchBody}`, [
      { text: t.cancel, style: 'cancel' },
      { text: t.suspendBranch, style: 'destructive', onPress: async () => {
        const { data, error } = await supabase.rpc('rpc_suspend_store', { p_store_id: s.id });
        if (error) return setBanner({ text: rpcErrorMessage(t, error), ok: false });
        const r = data as { ok: boolean };
        setBanner(r.ok ? { text: t.branchSuspendedOk, ok: true } : { text: t.userInvalidState, ok: false });
        await load();
      } },
    ]);
  }

  return (
    <Screen>
      <PageHeader title={t.branchesTitle} />
      <AppButton compact title={`+ ${t.branchNewBtn}`} onPress={() => router.push('/main/store-new' as never)} />
      <TextField refined label={t.searchBranchOrId} value={query} onChangeText={setQuery} returnKeyType="search" />
      {created ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: colors.success, fontWeight: '700' }}>{t.branchCreated}</Text> : null}
      {updated ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: colors.success, fontWeight: '700' }}>{t.branchUpdated}</Text> : null}
      {banner ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: banner.ok ? colors.success : colors.danger, fontWeight: '700' }}>{banner.text}</Text> : null}
      {failed ? <Text style={{ color: colors.danger }}>{t.errGeneric}</Text> : null}
      <Card>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t.existingItems} ({stores === null ? '…' : shown.length})</Text>
        {stores === null ? <Muted>{t.loading}</Muted> : stores.length === 0 ? <Muted>{t.noBranchesYet}</Muted> : shown.length === 0 ? <Muted>{t.noMatches}</Muted> : shown.map((s, i) => (
          <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>{s.store_code} — {label(s)}</Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>{`\u202A${s.radius_m} m\u202C`} · {t.areaManagerLabel}: {managers[s.area_id] ?? t.noAreaManager}</Text>
              {s.status !== 'active' ? <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '700' }}>{t.branchSuspendedTag}</Text> : null}
            </View>
            <IconAction icon="edit" label={`${t.editBranch}: ${s.store_code}`} disabled={s.status !== 'active'} onPress={() => router.push({ pathname: '/main/store-new', params: { id: s.id } } as never)} />
            {canSuspend ? <IconAction icon="suspend" tone="danger" label={`${t.suspendBranch}: ${s.store_code}`} disabled={s.status !== 'active'} onPress={() => confirmSuspend(s)} /> : null}
          </View>
        ))}
      </Card>
    </Screen>
  );
}
