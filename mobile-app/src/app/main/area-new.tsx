import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { AppButton, Card, Muted, Screen, TextField, PageHeader } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { rpcErrorMessage } from '../../lib/rpcErrors';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { isValidAreaCode, isValidOptionalEmail, isValidPhone, parseCoordinate } from '../../utils/validation';

/**
 * HR (master) only. One form for "New Area" (no id) and "Edit Area" (?id=...). Authorization and validation are enforced by
 * rpc_create_area / rpc_update_area on the server; the route guard is presentation-level.
 */
export default function AreaNew() {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editing = !!id;
  const [f, setF] = useState({ code: '', name: '', phone: '', email: '', description: '', location: '', lat: '', lng: '', manager: '' });
  const [hasManager, setHasManager] = useState(false);
  const [branches, setBranches] = useState<{ id: string; store_code: string; name: string; name_ar: string | null }[]>([]);
  const [loaded, setLoaded] = useState(!editing);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    if (!id) return;
    (async () => {
      const [a, m, b] = await Promise.all([
        supabase.from('areas').select('code, name, phone, email, description, location, latitude, longitude').eq('id', id).maybeSingle(),
        supabase.from('role_assignments').select('profiles(full_name)').eq('area_id', id).eq('role', 'area_manager').is('revoked_at', null).maybeSingle(),
        supabase.from('stores').select('id, store_code, name, name_ar').eq('area_id', id).order('store_code'),
      ]);
      if (a.error || !a.data) { setError(t.errGeneric); setLoaded(true); return; }
      const d = a.data as { code: string; name: string; phone: string | null; email: string | null; description: string | null; location: string | null; latitude: number | null; longitude: number | null };
      const mgr = (m.data as unknown as { profiles: { full_name: string } | null } | null)?.profiles?.full_name ?? '';
      setHasManager(!!mgr);
      setF({ code: d.code, name: d.name, phone: d.phone ?? '', email: d.email ?? '', description: d.description ?? '', location: d.location ?? '', lat: d.latitude === null ? '' : String(d.latitude), lng: d.longitude === null ? '' : String(d.longitude), manager: mgr });
      setBranches((b.data as typeof branches) ?? []);
      setLoaded(true);
    })();
  }, [id, t]);

  async function submit() {
    setError(null);
    const e: Record<string, string> = {};
    if (!editing && !isValidAreaCode(f.code)) e.code = t.errAreaCode;
    if (f.name.trim().length < 2) e.name = t.errName;
    if (!isValidPhone(f.phone)) e.phone = t.errPhone;
    if (!isValidOptionalEmail(f.email)) e.email = t.errEmail;
    let lat: number | null = null, lng: number | null = null;
    if (editing) {
      const hasLat = f.lat.trim() !== '', hasLng = f.lng.trim() !== '';
      if (hasLat || hasLng) {
        lat = parseCoordinate(f.lat, -90, 90); lng = parseCoordinate(f.lng, -180, 180);
        if (lat === null) e.lat = t.errLat;
        if (lng === null) e.lng = t.errLng;
      }
      if (hasManager && f.manager.trim().length < 2) e.manager = t.errName;
    }
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const { error: err } = editing
      ? await supabase.rpc('rpc_update_area', { p_area_id: id, p_name: f.name.trim(), p_phone: f.phone.trim() || null, p_email: f.email.trim() || null, p_description: f.description.trim() || null, p_location: f.location.trim() || null, p_latitude: lat, p_longitude: lng, p_manager_name: hasManager ? f.manager.trim() : null })
      : await supabase.rpc('rpc_create_area', { p_code: f.code.trim(), p_name: f.name.trim(), p_name_ar: null, p_description: f.description.trim() || null, p_phone: f.phone.trim() || null, p_email: f.email.trim() || null });
    setBusy(false);
    if (err) return setError(rpcErrorMessage(t, err));
    router.replace({ pathname: '/main/areas', params: editing ? { updated: String(Date.now()) } : { created: String(Date.now()) } } as never); // list reloads on focus and shows the success message
  }

  return (
    <Screen>
      <PageHeader title={editing ? t.editArea : t.newAreaTitle} />
      <Card>
        {!loaded ? <Muted>{t.loading}</Muted> : (<>
          <TextField label={t.areaCode} value={f.code} onChangeText={set('code')} error={errors.code} autoCapitalize="characters" editable={!editing} />
          <TextField label={t.areaName} value={f.name} onChangeText={set('name')} error={errors.name} />
          {editing && hasManager ? <TextField label={t.areaManagerName} value={f.manager} onChangeText={set('manager')} error={errors.manager} /> : null}
          <TextField label={t.areaPhone} value={f.phone} onChangeText={set('phone')} error={errors.phone} keyboardType="phone-pad" />
          <TextField label={t.areaEmail} value={f.email} onChangeText={set('email')} error={errors.email} keyboardType="email-address" />
          <TextField label={t.areaDescription} value={f.description} onChangeText={set('description')} />
          {editing ? (<>
            <TextField label={t.areaLocation} value={f.location} onChangeText={set('location')} />
            <TextField label={t.latitude} value={f.lat} onChangeText={set('lat')} error={errors.lat} keyboardType="numbers-and-punctuation" />
            <TextField label={t.longitude} value={f.lng} onChangeText={set('lng')} error={errors.lng} keyboardType="numbers-and-punctuation" />
            <Text style={{ color: colors.text, fontWeight: '700' }}>{t.areaRelatedBranches}</Text>
            {branches.length === 0 ? <Muted>{t.areaNoBranches}</Muted> : branches.map((b) => <Text key={b.id} style={{ color: colors.text }}>{b.store_code} — {lang === 'ar' ? b.name_ar || b.name : b.name}</Text>)}
          </>) : null}
          {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: colors.danger }}>{error}</Text> : null}
          <AppButton title={editing ? t.saveChanges : t.saveArea} onPress={submit} loading={busy} />
          <AppButton title={t.cancel} variant="ghost" onPress={() => router.back()} />
        </>)}
      </Card>
    </Screen>
  );
}
