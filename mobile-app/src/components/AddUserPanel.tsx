import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { invokeFunction } from '../lib/api';
import { supabase } from '../lib/supabase';
import { useI18n } from '../localization';
import { useTheme } from '../theme/ThemeProvider';
import {
  allowedKinds,
  buildInvitePayload,
  inviteDeliveryKey,
  inviteFailureKey,
  validateAddUser,
  type AddUserErrorKey,
  type AddUserFields,
  type AddUserKind,
  type EmailDelivery,
} from '../utils/addUser';
import { AppButton, Card, Muted, TextField } from './ui';

type Opt = { id: string; label: string };

function Chips({ options, value, onChange }: { options: Opt[]; value: string | null; onChange: (id: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => (
        <Pressable key={o.id} accessibilityRole="button" accessibilityState={{ selected: value === o.id }} onPress={() => onChange(o.id)}
          style={{ minHeight: 48, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.primary, backgroundColor: value === o.id ? colors.primary : 'transparent' }}>
          <Text style={{ color: value === o.id ? colors.onPrimary : colors.primary, fontWeight: '600' }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function AddUserForm({ onClose }: { onClose: () => void }) {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const { role } = useAuth();
  const router = useRouter();
  const allowed = allowedKinds(role);
  const [kind, setKind] = useState<AddUserKind>(allowed[0] ?? 'employee');
  const [areas, setAreas] = useState<Opt[]>([]);
  const [stores, setStores] = useState<Opt[]>([]);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [f, setF] = useState<AddUserFields>({ fullName: '', displayName: '', email: '', phone: '', staffId: '', managerCode: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; ok: boolean } | null>(null);

  const [loaded, setLoaded] = useState(false);
  useFocusEffect(useCallback(() => {
    let alive = true;
    (async () => {
      const [a, s] = await Promise.all([
        supabase.from('areas').select('id, name, name_ar').eq('status', 'active').order('name'),
        supabase.from('stores').select('id, name, name_ar, store_code').eq('status', 'active').order('name').limit(500),
      ]);
      if (!alive) return;
      setAreas((a.data ?? []).map((x) => ({ id: x.id as string, label: (lang === 'ar' ? x.name_ar || x.name : x.name) as string })));
      setStores((s.data ?? []).map((x) => ({ id: x.id as string, label: `${(lang === 'ar' ? x.name_ar || x.name : x.name) as string} (${x.store_code})` })));
      setLoaded(true);
    })();
    return () => { alive = false; };
  }, [lang]));

  useEffect(() => { if (role === 'store_manager' && stores.length === 1) setStoreId(stores[0].id); }, [role, stores]);

  const shownStores = useMemo(() => stores.filter((s) => s.label.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8), [stores, q]);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  async function submit() {
    setResult(null);
    const keys = validateAddUser(kind, f, areaId, storeId);
    const e: Record<string, string> = {};
    for (const [field, key] of Object.entries(keys)) e[field] = t[key as AddUserErrorKey];
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const data = buildInvitePayload(kind, f, areaId, storeId, lang);
    const r = await invokeFunction<{ email_delivery: EmailDelivery }>('invite-user', { action: 'create', kind, data });
    setBusy(false);
    if (!r.ok) {
      return setResult({ text: t[inviteFailureKey(r.status, r.error)], ok: false });
    }
    const d = r.data.email_delivery;
    setResult({ text: t[inviteDeliveryKey(d)], ok: d === 'sent' });
    if (d === 'sent') {
      setF({ fullName: '', displayName: '', email: '', phone: '', staffId: '', managerCode: '' });
      setStoreId(role === 'store_manager' ? storeId : null);
      setAreaId(null);
    }
  }

  const label: Record<AddUserKind, string> = { area_manager: t.kindAreaManager, store_manager: t.kindStoreManager, employee: t.kindEmployee };
  if (!allowed.length) return (
    <>
      <Card><Text style={{ color: colors.danger }}>{t.errForbidden}</Text></Card>
      <AppButton title={t.cancel} variant="ghost" onPress={onClose} />
    </>
  );

  return (
    <>
      <Card>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>{t.inviteUserTitle}</Text>
        <Chips options={allowed.map((k) => ({ id: k, label: label[k] }))} value={kind} onChange={(k) => { setKind(k as AddUserKind); setErrors({}); setResult(null); }} />
        <TextField label={t.fullName} value={f.fullName} onChangeText={set('fullName')} error={errors.fullName} autoCapitalize="words" />
        {kind !== 'area_manager' ? <TextField label={t.displayName} value={f.displayName} onChangeText={set('displayName')} /> : null}
        <TextField label={t.emailGmail} value={f.email} onChangeText={set('email')} error={errors.email} keyboardType="email-address" />
        <TextField label={t.phone} value={f.phone} onChangeText={set('phone')} error={errors.phone} keyboardType="phone-pad" />
        {kind === 'area_manager' ? (
          <>
            <Muted>{t.selectArea}</Muted>
            {!loaded ? <Muted>{t.loading}</Muted> : areas.length === 0 ? (
              <>
                <Text style={{ color: colors.danger }}>{t.noAreasYet}</Text>
                {role === 'master' ? <AppButton variant="ghost" title={t.createAreaFirst} onPress={() => router.push('/main/areas')} /> : null}
              </>
            ) : <Chips options={areas} value={areaId} onChange={setAreaId} />}
            {errors.area ? <Text style={{ color: colors.danger }}>{errors.area}</Text> : null}
            <TextField label={t.managerCode} value={f.managerCode} onChangeText={set('managerCode')} />
          </>
        ) : (
          <>
            <Muted>{t.selectStore}</Muted>
            {!loaded ? <Muted>{t.loading}</Muted> : stores.length === 0 ? (
              <>
                <Text style={{ color: colors.danger }}>{t.noStoresYet}</Text>
                {role === 'master' || role === 'area_manager' ? <AppButton variant="ghost" title={t.createStoreFirst} onPress={() => router.push('/main/stores')} /> : null}
              </>
            ) : (
              <>
                {role !== 'store_manager' && stores.length > 8 ? <TextField label={t.searchStore} value={q} onChangeText={setQ} /> : null}
                {(role === 'store_manager' ? stores : shownStores).length ? <Chips options={role === 'store_manager' ? stores : shownStores} value={storeId} onChange={setStoreId} /> : <Muted>{t.noStores}</Muted>}
              </>
            )}
            {errors.store ? <Text style={{ color: colors.danger }}>{errors.store}</Text> : null}
            <TextField label={t.staffIdField} value={f.staffId} onChangeText={set('staffId')} error={errors.staffId} />
          </>
        )}
        {result ? <Text accessibilityLiveRegion="polite" style={{ color: result.ok ? colors.success : colors.danger }}>{result.text}</Text> : null}
        <AppButton title={t.sendInvite} onPress={submit} loading={busy} />
      </Card>
      <AppButton title={t.invitationsTitle} variant="ghost" onPress={() => router.push('/main/invitations')} />
    </>
  );
}

export function AddUserPanel() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 16 }}>
      <AppButton title={open ? t.cancel : `+ ${t.addUser}`} variant={open ? 'ghost' : 'primary'} onPress={() => setOpen((v) => !v)} />
      {open ? <AddUserForm onClose={() => setOpen(false)} /> : null}
    </View>
  );
}
