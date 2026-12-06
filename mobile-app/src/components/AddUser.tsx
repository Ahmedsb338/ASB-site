import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { AppButton, Card, Muted, Screen, TextField } from './ui';
import { invokeFunction } from '../lib/api';
import { supabase } from '../lib/supabase';
import { useI18n } from '../localization';
import { useTheme } from '../theme/ThemeProvider';
import { isValidEmail, isValidFullName, isValidPhone, isValidStaffId } from '../utils/validation';

type Kind = 'area_manager' | 'store_manager' | 'employee';
type Opt = { id: string; label: string };

function Chips({ options, value, onChange }: { options: Opt[]; value: string | null; onChange: (id: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => (
        <Pressable key={o.id} accessibilityRole="button" accessibilityState={{ selected: value === o.id }} onPress={() => onChange(o.id)}
          style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.primary, backgroundColor: value === o.id ? colors.primary : 'transparent' }}>
          <Text style={{ color: value === o.id ? colors.onPrimary : colors.primary, fontWeight: '600' }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The single Add User form (used by every Add User button). The server (invite-user function + caller_can_invite) decides who may invite whom:
 *  master: any role; area manager: store managers and employees in their area; store manager: employees of their own store only. */
function InviteUserForm({ onClose }: { onClose: () => void }) {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const { role } = useAuth();
  const router = useRouter();
  const go = (path: string) => { onClose(); router.push(path as never); };
  const allowed: Kind[] = role === 'master' ? ['area_manager', 'store_manager', 'employee'] : role === 'area_manager' ? ['store_manager', 'employee'] : role === 'store_manager' ? ['employee'] : [];
  const [kind, setKind] = useState<Kind>(allowed[0] ?? 'employee');
  const [areas, setAreas] = useState<Opt[]>([]);
  const [stores, setStores] = useState<Opt[]>([]);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [f, setF] = useState({ fullName: '', displayName: '', email: '', phone: '', staffId: '', managerCode: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; ok: boolean } | null>(null);

  const [loaded, setLoaded] = useState(false);
  // Reload on every focus so areas/stores created on the other screens appear immediately after coming back.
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

  // A store manager's only store is preselected.
  useEffect(() => { if (role === 'store_manager' && stores.length === 1) setStoreId(stores[0].id); }, [role, stores]);

  const shownStores = useMemo(() => stores.filter((s) => s.label.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8), [stores, q]);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  async function submit() {
    setResult(null);
    const e: Record<string, string> = {};
    if (!isValidFullName(f.fullName)) e.fullName = t.errName;
    if (!isValidEmail(f.email)) e.email = t.errEmail;
    if (!isValidPhone(f.phone)) e.phone = t.errPhone;
    if (kind === 'area_manager') { if (!areaId) e.area = t.errSelectArea; }
    else { if (!storeId) e.store = t.errSelectStore; if (!isValidStaffId(f.staffId)) e.staffId = t.errStaffId; }
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const data: Record<string, string | undefined> = {
      full_name: f.fullName.trim(), email: f.email.trim().toLowerCase(), phone: f.phone.trim() || undefined, language: lang,
      ...(kind === 'area_manager' ? { area_id: areaId!, manager_code: f.managerCode.trim() || undefined }
        : { store_id: storeId!, staff_id: f.staffId.trim(), display_name: f.displayName.trim() || undefined }),
    };
    const r = await invokeFunction<{ email_delivery: 'sent' | 'not_configured' | 'failed' }>('invite-user', { action: 'create', kind, data });
    setBusy(false);
    if (!r.ok) {
      const m = r.status === 403 ? t.errForbidden : r.status === 409 ? t.errDuplicate : r.status === 400 ? t.errInvalidRequest : r.error === 'network_error' ? t.errNetwork : t.errGeneric;
      return setResult({ text: m, ok: false });
    }
    const d = r.data.email_delivery;
    setResult({ text: d === 'sent' ? t.invSent : d === 'not_configured' ? t.invNotConfigured : t.invFailed, ok: d === 'sent' });
    if (d === 'sent') { setF({ fullName: '', displayName: '', email: '', phone: '', staffId: '', managerCode: '' }); setStoreId(role === 'store_manager' ? storeId : null); setAreaId(null); }
  }

  const label: Record<Kind, string> = { area_manager: t.kindAreaManager, store_manager: t.kindStoreManager, employee: t.kindEmployee };
  if (!allowed.length) return <Screen><Card><Text style={{ color: colors.danger }}>{t.errForbidden}</Text></Card><AppButton title={t.cancel} variant="ghost" onPress={onClose} /></Screen>;

  return (
    <Screen>
      <Card>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>{t.inviteUserTitle}</Text>
        <Chips options={allowed.map((k) => ({ id: k, label: label[k] }))} value={kind} onChange={(k) => { setKind(k as Kind); setErrors({}); setResult(null); }} />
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
                {role === 'master' ? <AppButton variant="ghost" title={t.createAreaFirst} onPress={() => go('/main/areas')} /> : null}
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
                {role === 'master' || role === 'area_manager' ? <AppButton variant="ghost" title={t.createStoreFirst} onPress={() => go('/main/stores')} /> : null}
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
      <AppButton title={t.invitationsTitle} variant="ghost" onPress={() => go('/main/invitations')} />
      <AppButton title={t.cancel} variant="ghost" onPress={onClose} />
    </Screen>
  );
}

/** Shared Add User button. The ONLY entry point to user creation: used on the Employees, Branches and Areas pages. Opens the form in a dialog (no separate page). */
export function AddUserButton({ variant = 'primary' }: { variant?: 'primary' | 'ghost' }) {
  const { t } = useI18n();
  const { role } = useAuth();
  const [open, setOpen] = useState(false);
  if (role !== 'master' && role !== 'area_manager' && role !== 'store_manager') return null; // presentation only; the server enforces who can invite whom
  return (
    <>
      <AppButton title={`+ ${t.addUser}`} variant={variant} onPress={() => setOpen(true)} />
      {open ? (
        <Modal animationType="slide" onRequestClose={() => setOpen(false)}>
          <InviteUserForm onClose={() => setOpen(false)} />
        </Modal>
      ) : null}
    </>
  );
}
