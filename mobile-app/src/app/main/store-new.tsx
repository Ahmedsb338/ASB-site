import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton, Card, Muted, Screen, TextField } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { rpcErrorMessage } from '../../lib/rpcErrors';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { isValidStoreCode, parseCoordinate, parseRadius } from '../../utils/validation';

type Area = { id: string; code: string; name: string; name_ar: string | null };

/** HR (master) and Area Manager (own area). Authorization, area scoping and validation are enforced by rpc_create_store on the server. */
export default function StoreNew() {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const { role } = useAuth();
  const router = useRouter();
  const [areas, setAreas] = useState<Area[] | null>(null);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [f, setF] = useState({ code: '', name: '', nameAr: '', lat: '', lng: '', radius: '100' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [locBusy, setLocBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; ok: boolean } | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const label = (x: { name: string; name_ar: string | null }) => (lang === 'ar' ? x.name_ar || x.name : x.name);

  const load = useCallback(async () => {
    const a = await supabase.from('areas').select('id, code, name, name_ar').eq('status', 'active').order('code');
    if (a.error) setResult({ text: t.errGeneric, ok: false });
    setAreas((a.data as Area[]) ?? []);
    setAreaId((cur) => cur ?? ((a.data as Area[] | null)?.length === 1 ? (a.data as Area[])[0].id : null));
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  async function useMyLocation() {
    setResult(null); setLocBusy(true);
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') { setLocBusy(false); return setResult({ text: t.locDenied, ok: false }); }
    try {
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
      setF((p) => ({ ...p, lat: loc.coords.latitude.toFixed(6), lng: loc.coords.longitude.toFixed(6) }));
      setResult({ text: `${t.locFilled} (±${Math.round(loc.coords.accuracy ?? 0)} m)`, ok: true });
    } catch { setResult({ text: t.errGeneric, ok: false }); }
    setLocBusy(false);
  }

  async function submit() {
    setResult(null);
    const e: Record<string, string> = {};
    if (!areaId) e.area = t.errSelectArea;
    if (!isValidStoreCode(f.code)) e.code = t.errStoreCode;
    if (f.name.trim().length < 2) e.name = t.errName;
    const lat = parseCoordinate(f.lat, -90, 90); const lng = parseCoordinate(f.lng, -180, 180); const radius = parseRadius(f.radius);
    if (lat === null) e.lat = t.errLat;
    if (lng === null) e.lng = t.errLng;
    if (radius === null) e.radius = t.errRadius;
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const { error } = await supabase.rpc('rpc_create_store', {
      p_store_code: f.code.trim(), p_name: f.name.trim(), p_name_ar: f.nameAr.trim() || null,
      p_latitude: lat, p_longitude: lng, p_radius_m: radius, p_area_id: areaId,
    });
    setBusy(false);
    if (error) return setResult({ text: rpcErrorMessage(t, error), ok: false });
    router.replace({ pathname: '/main/stores', params: { created: String(Date.now()) } } as never); // list reloads on focus and shows the success message
  }

  if (role !== 'master' && role !== 'area_manager') return <Screen><Card><Text style={{ color: colors.danger }}>{t.errForbidden}</Text></Card></Screen>;
  return (
    <Screen>
      <Card>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>{t.newBranchTitle}</Text>
        <Muted>{t.areaFieldLabel}</Muted>
        {areas === null ? <Muted>{t.loading}</Muted> : areas.length === 0 ? (
          <>
            <Text style={{ color: colors.danger }}>{t.noAreaForStore}</Text>
            {role === 'master' ? <AppButton variant="ghost" title={t.createAreaFirst} onPress={() => router.push('/main/area-new' as never)} /> : null}
          </>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {areas.map((a) => (
              <Pressable key={a.id} accessibilityRole="button" accessibilityState={{ selected: areaId === a.id }} onPress={() => setAreaId(a.id)}
                style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.primary, backgroundColor: areaId === a.id ? colors.primary : 'transparent' }}>
                <Text style={{ color: areaId === a.id ? colors.onPrimary : colors.primary, fontWeight: '600' }}>{a.code} • {label(a)}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {errors.area ? <Text style={{ color: colors.danger }}>{errors.area}</Text> : null}
        <TextField label={t.storeCodeLabel} value={f.code} onChangeText={set('code')} error={errors.code} autoCapitalize="characters" />
        <TextField label={t.storeName} value={f.name} onChangeText={set('name')} error={errors.name} />
        <TextField label={t.storeNameAr} value={f.nameAr} onChangeText={set('nameAr')} />
        <AppButton variant="ghost" title={locBusy ? t.locating : t.useMyLocation} loading={locBusy} onPress={useMyLocation} />
        <TextField label={t.latitude} value={f.lat} onChangeText={set('lat')} error={errors.lat} keyboardType="numbers-and-punctuation" />
        <TextField label={t.longitude} value={f.lng} onChangeText={set('lng')} error={errors.lng} keyboardType="numbers-and-punctuation" />
        <TextField label={t.radiusM} value={f.radius} onChangeText={set('radius')} error={errors.radius} keyboardType="number-pad" />
        {result ? <Text accessibilityLiveRegion="polite" style={{ color: result.ok ? colors.success : colors.danger }}>{result.text}</Text> : null}
        <AppButton title={t.saveStore} onPress={submit} loading={busy} disabled={areas !== null && areas.length === 0} />
        <AppButton title={t.cancel} variant="ghost" onPress={() => router.back()} />
      </Card>
    </Screen>
  );
}
