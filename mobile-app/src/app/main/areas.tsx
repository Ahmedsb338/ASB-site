import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { AppButton, Card, Muted, Screen } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';

type Area = { id: string; code: string; name: string; name_ar: string | null; status: string };

export default function Areas() {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const { created } = useLocalSearchParams<{ created?: string }>();
  const [areas, setAreas] = useState<Area[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase.from('areas').select('id, code, name, name_ar, status').order('code');
    if (error) { setFailed(true); setAreas([]); } else setAreas((data as Area[]) ?? []);
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load, created]));

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 22, fontWeight: '800', flexShrink: 1 }}>{t.areasTitle}</Text>
      </View>
      <AppButton title={`+ ${t.addArea}`} onPress={() => router.push('/main/area-new' as never)} />
      <AppButton title={`+ ${t.addBranch}`} variant="ghost" onPress={() => router.push('/main/store-new' as never)} />
      {created ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: colors.success, fontWeight: '700' }}>{t.areaCreated}</Text> : null}
      {failed ? <Text style={{ color: colors.danger }}>{t.errGeneric}</Text> : null}
      <Card>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t.existingItems} ({areas?.length ?? '…'})</Text>
        {areas === null ? <Muted>{t.loading}</Muted> : areas.length === 0 ? <Muted>{t.noAreasYet}</Muted> : areas.map((a) => (
          <Text key={a.id} style={{ color: colors.text }}>{a.code} — {lang === 'ar' ? a.name_ar || a.name : a.name}</Text>
        ))}
      </Card>
    </Screen>
  );
}
