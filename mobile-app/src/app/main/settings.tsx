import React from 'react';
import { Text } from 'react-native';
import { AppButton, Card, Muted, Screen } from '../../components/ui';
import { useI18n } from '../../localization';
import { useTheme, type ThemePref } from '../../theme/ThemeProvider';

export default function Settings() {
  const { t, lang, setLang } = useI18n(); const { colors, pref, setPref } = useTheme();
  const themes: { id: ThemePref; label: string }[] = [{ id: 'system', label: t.setThemeSystem }, { id: 'light', label: t.setThemeLight }, { id: 'dark', label: t.setThemeDark }];
  return (
    <Screen>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{t.setTitle}</Text>
      <Card>
        <Text style={{ color: colors.text, fontWeight: '700' }}>{t.setLanguage}</Text>
        <AppButton title={t.langArabic} variant={lang === 'ar' ? 'primary' : 'ghost'} onPress={() => { if (lang !== 'ar') void setLang('ar'); }} />
        <AppButton title={t.langEnglish} variant={lang === 'en' ? 'primary' : 'ghost'} onPress={() => { if (lang !== 'en') void setLang('en'); }} />
        <Muted>{t.setLangNote}</Muted>
      </Card>
      <Card>
        <Text style={{ color: colors.text, fontWeight: '700' }}>{t.setTheme}</Text>
        {themes.map((x) => <AppButton key={x.id} title={x.label} variant={pref === x.id ? 'primary' : 'ghost'} onPress={() => { void setPref(x.id); }} />)}
      </Card>
    </Screen>
  );
}
