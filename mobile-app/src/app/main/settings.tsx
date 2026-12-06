import { useRouter } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { ListGroup, ListRow, Muted, PageHeader, Screen, Segmented } from '../../components/ui';
import { useI18n } from '../../localization';
import { useTheme, type ThemePref } from '../../theme/ThemeProvider';

/** Settings: grouped rows (existing destinations only) and the two preference controls. No new features were added. */
export default function Settings() {
  const { t, lang, setLang } = useI18n(); const { colors, pref, setPref } = useTheme();
  const { role } = useAuth(); const router = useRouter();
  const manager = role === 'master' || role === 'area_manager' || role === 'store_manager';
  const go = (route: string) => () => router.push(route as never);
  const themes: { id: ThemePref; label: string }[] = [{ id: 'system', label: t.setThemeSystem }, { id: 'light', label: t.setThemeLight }, { id: 'dark', label: t.setThemeDark }];
  return (
    <Screen>
      <PageHeader title={t.setTitle} />
      {manager ? (
        <ListGroup title={t.userMgmt}>
          <ListRow icon="people" title={t.invitationsTitle} subtitle={t.setUserMgmtNote} onPress={go('/main/invitations')} last={role !== 'master'} />
          {role === 'master' ? <ListRow icon="clock" title={t.shiftsPolicy} subtitle={t.setShiftsNote} onPress={go('/main/attendance-settings')} last /> : null}
        </ListGroup>
      ) : null}
      <ListGroup title={t.setAccount}>
        <ListRow icon="lock" title={t.setSecurity} subtitle={t.setSecurityNote} onPress={go('/main/security')} />
        <ListRow icon="bell" title={t.setNotifications} subtitle={t.setNotificationsNote} onPress={go('/main/notifications')} last />
      </ListGroup>
      <ListGroup title={t.setPreferences}>
        <View style={{ gap: 8, paddingVertical: 8 }}>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>{t.setLanguage}</Text>
          <Segmented options={[{ id: 'en', label: t.langEnglish }, { id: 'ar', label: t.langArabic }]} value={lang} onChange={(id) => { if (id !== lang) void setLang(id as 'ar' | 'en'); }} />
          <Muted>{t.setLangNote}</Muted>
        </View>
        <View style={{ gap: 8, paddingVertical: 8 }}>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>{t.setTheme}</Text>
          <Segmented options={themes} value={pref} onChange={(id) => { void setPref(id as ThemePref); }} />
        </View>
      </ListGroup>
    </Screen>
  );
}
