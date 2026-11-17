import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { BrandHeader } from '../components/BrandHeader';
import { AppButton, Card, Muted, Screen } from '../components/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../localization';
import { useTheme, type ThemePref } from '../theme/ThemeProvider';

/** Row count visible to the signed-in user (RLS decides what is counted). */
export function useCount(table: 'areas' | 'stores' | 'employees') {
  const [n, setN] = useState<number | null>(null);
  const [err, setErr] = useState(false);
  const load = useCallback(async () => {
    const { count, error } = await supabase.from(table).select('id', { count: 'exact', head: true });
    if (error) setErr(true); else { setErr(false); setN(count ?? 0); }
  }, [table]);
  useEffect(() => { void load(); }, [load]);
  return { n, err, reload: load };
}

export function StatCard({ label, value, error }: { label: string; value: number | null; error?: boolean }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <Card>
      <Muted>{label}</Muted>
      <Text style={{ color: error ? colors.danger : colors.text, fontSize: 30, fontWeight: '800' }}>{error ? t.errGeneric : value ?? '…'}</Text>
    </Card>
  );
}

export function RoleShell({ roleLabel, children }: { roleLabel: string; children: React.ReactNode }) {
  const { t, lang, setLang } = useI18n();
  const { colors, pref, setPref } = useTheme();
  const { profile, signOut } = useAuth();
  const prefs: ThemePref[] = ['system', 'light', 'dark'];
  const label = (p: ThemePref) => (p === 'system' ? t.themeSystem : p === 'light' ? t.themeLight : t.themeDark);
  return (
    <Screen>
      <BrandHeader lang={lang} />
      <Card>
        <Muted>{t.welcome}</Muted>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>{profile?.full_name}</Text>
        <Text style={{ color: colors.primary, fontWeight: '600' }}>{roleLabel}</Text>
      </Card>
      {children}
      <Card>
        <Muted>{t.theme}</Muted>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {prefs.map((p) => (
            <Pressable key={p} accessibilityRole="button" accessibilityState={{ selected: pref === p }} onPress={() => setPref(p)}
              style={{ flex: 1, padding: 10, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: colors.primary, backgroundColor: pref === p ? colors.primary : 'transparent' }}>
              <Text style={{ color: pref === p ? colors.onPrimary : colors.primary, fontWeight: '600' }}>{label(p)}</Text>
            </Pressable>
          ))}
        </View>
        <AppButton variant="ghost" title={t.language} onPress={() => setLang(lang === 'ar' ? 'en' : 'ar')} />
      </Card>
      <AppButton variant="danger" title={t.signOut} onPress={signOut} />
    </Screen>
  );
}

/** Entry points by role: Master (areas, stores, invitations), Area Manager (stores, invitations), Store Manager (invitations). */
export function InviteActions() {
  const { t } = useI18n();
  const { role } = useAuth();
  const router = useRouter();
  return (
    <Card>
      {role === 'master' ? <AppButton title={t.areasTitle} onPress={() => router.push('/main/areas')} /> : null}
      {role === 'master' || role === 'area_manager' ? <AppButton title={t.storesTitle} onPress={() => router.push('/main/stores')} /> : null}
      {role === 'master' ? <AppButton title={t.attSettingsTitle} onPress={() => router.push('/main/attendance-settings')} /> : null}
      <AppButton title={t.scheduleUploadTitle} onPress={() => router.push('/main/schedule-upload')} />
      <AppButton title={t.addUser} onPress={() => router.push('/main/invite')} />
      <AppButton variant="ghost" title={t.invitationsTitle} onPress={() => router.push('/main/invitations')} />
    </Card>
  );
}
