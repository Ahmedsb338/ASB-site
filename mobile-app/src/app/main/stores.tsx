import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text } from 'react-native';
import { AppButton, Card, Muted, Screen } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { useAuth } from '../../auth/AuthProvider';

type Store = { id: string; store_code: string; name: string; name_ar: string | null; radius_m: number; area_id: string };

export default function Stores() {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const { role } = useAuth();
  const router = useRouter();
  const { created } = useLocalSearchParams<{ created?: string }>();
  const [stores, setStores] = useState<Store[] | null>(null);
  const [failed, setFailed] = useState(false);
  const label = (x: { name: string; name_ar: string | null }) => (lang === 'ar' ? x.name_ar || x.name : x.name);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase.from('stores').select('id, store_code, name, name_ar, radius_m, area_id').order('store_code').limit(500);
    if (error) { setFailed(true); setStores([]); } else setStores((data as Store[]) ?? []);
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load, created]));

  return (
    <Screen>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{t.branchesTitle}</Text>
      <AppButton title={`+ ${t.addBranch}`} onPress={() => router.push('/main/store-new' as never)} />
      {role === 'master' ? <AppButton title={`+ ${t.addArea}`} variant="ghost" onPress={() => router.push('/main/area-new' as never)} /> : null}
      {created ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: colors.success, fontWeight: '700' }}>{t.branchCreated}</Text> : null}
      {failed ? <Text style={{ color: colors.danger }}>{t.errGeneric}</Text> : null}
      <Card>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t.existingItems} ({stores?.length ?? '…'})</Text>
        {stores === null ? <Muted>{t.loading}</Muted> : stores.length === 0 ? <Muted>{t.noBranchesYet}</Muted> : stores.map((s) => (
          <Text key={s.id} style={{ color: colors.text }}>{s.store_code} — {label(s)} • {s.radius_m} m</Text>
        ))}
      </Card>
    </Screen>
  );
}
