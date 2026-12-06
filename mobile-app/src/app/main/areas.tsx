import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { AppButton, Card, IconAction, Muted, Screen, PageHeader } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';

type Area = { id: string; code: string; name: string; name_ar: string | null; status: string };

export default function Areas() {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const { created, updated } = useLocalSearchParams<{ created?: string; updated?: string }>();
  const [areas, setAreas] = useState<Area[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase.from('areas').select('id, code, name, name_ar, status').order('code');
    if (error) { setFailed(true); setAreas([]); } else setAreas((data as Area[]) ?? []);
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load, created, updated]));

  return (
    <Screen>
      <PageHeader title={t.areasTitle} />
      <AppButton compact title={`+ ${t.areaNewBtn}`} onPress={() => router.push('/main/area-new' as never)} />
      {created ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: colors.success, fontWeight: '700' }}>{t.areaCreated}</Text> : null}
      {updated ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: colors.success, fontWeight: '700' }}>{t.areaUpdated}</Text> : null}
      {failed ? <Text style={{ color: colors.danger }}>{t.errGeneric}</Text> : null}
      <Card>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t.existingItems} ({areas?.length ?? '…'})</Text>
        {areas === null ? <Muted>{t.loading}</Muted> : areas.length === 0 ? <Muted>{t.noAreasYet}</Muted> : areas.map((a) => (
          <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
            <Text style={{ color: colors.text, flex: 1 }}>{a.code} — {lang === 'ar' ? a.name_ar || a.name : a.name}</Text>
            <IconAction icon="edit" label={`${t.editArea}: ${a.code}`} onPress={() => router.push({ pathname: '/main/area-new', params: { id: a.id } } as never)} />
          </View>
        ))}
      </Card>
    </Screen>
  );
}
