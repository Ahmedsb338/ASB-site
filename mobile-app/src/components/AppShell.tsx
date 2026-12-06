import { usePathname, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Animated, BackHandler, Image, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../localization';
import { activeKey, drawerItemsFor, tabItemsFor, type NavItem } from '../navigation/config';
import { useTheme } from '../theme/ThemeProvider';
import { breakpointFor, contentMaxWidth } from '../utils/layout';
import type { Role } from '../utils/roles';
import { Icon, type AnyIcon } from './Icon';

const MIN = 48; // minimum touch target

function IconButton({ icon, label, onPress, color, flip, active }: { icon: AnyIcon; label: string; onPress: () => void; color: string; flip?: boolean; active?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}
      android_ripple={{ color: colors.border, radius: 24, borderless: true }}
      style={({ pressed }) => [styles.iconBtn, active && { backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 22 }, { opacity: pressed ? 0.6 : 1 }]}>
      <Icon name={icon} color={color} flip={flip} />
    </Pressable>
  );
}

export function AppShell({ role, children }: { role: Role; children: React.ReactNode }) {
  const { t, lang, setLang, isRTL } = useI18n();
  const { colors, isDark, setPref } = useTheme();
  const { profile, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [kbOpen, setKbOpen] = useState(false);
  useEffect(() => { // while typing, give the space to the form: the bottom tabs are hidden until the keyboard closes
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKbOpen(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKbOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const progress = useRef(new Animated.Value(0)).current;
  const reduce = useRef(false);
  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then((v) => { reduce.current = v; }).catch(() => undefined); }, []);

  const animate = useCallback((to: 0 | 1, done?: () => void) => {
    Animated.timing(progress, { toValue: to, duration: reduce.current ? 0 : 200, useNativeDriver: true }).start(done);
  }, [progress]);
  const openDrawer = useCallback(() => { setOpen(true); animate(1); }, [animate]);
  const closeDrawer = useCallback(() => { animate(0, () => setOpen(false)); }, [animate]);
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { closeDrawer(); return true; });
    return () => sub.remove();
  }, [open, closeDrawer]);

  const go = useCallback((item: NavItem) => { if (open) closeDrawer(); router.replace(item.route as never); }, [open, closeDrawer, router]);
  const label = (i: NavItem) => (i.key === 'home' && role === 'employee' ? t.navHome : (t as unknown as Record<string, string>)[i.label] ?? i.label);
  const current = activeKey(pathname);
  const tabs = tabItemsFor(role);
  const drawer = drawerItemsFor(role);
  const roleLabel = role === 'master' ? t.roleMaster : role === 'area_manager' ? t.roleAreaManager : role === 'store_manager' ? t.roleStoreManager : t.roleEmployee;
  const panelW = Math.min(320, Math.round(width * 0.85));
  // The panel sits at the start edge (right in Arabic/RTL, left in English/LTR); off-screen translation depends on direction.
  const off = (isRTL ? 1 : -1) * panelW;
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [off, 0] });

  const confirmSignOut = () => Alert.alert(t.signOutTitle, t.signOutBody, [{ text: t.cancel, style: 'cancel' }, { text: t.signOut, style: 'destructive', onPress: () => { void signOut(); } }]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Header (ASB brand blue, same in both themes): menu + brand at the start; language, theme, profile, sign-out at the end */}
      <View style={[styles.header, { paddingTop: insets.top + 6, backgroundColor: colors.header }]} accessibilityRole="header">
        <IconButton icon="menu" label={t.menuOpen} color={colors.onHeader} onPress={openDrawer} />
        <Image source={require('../assets/asb-logo.webp')} style={styles.logo} accessibilityLabel="ASB Workforce" />
        {width >= 420 ? <Text numberOfLines={1} style={[styles.brand, { color: colors.onHeader }]}>ASB Workforce</Text> : null}
        <View style={{ flex: 1 }} />
        <IconButton icon="globe" label={`${t.switchLanguage} (${lang === 'ar' ? 'English' : 'العربية'})`} color={colors.onHeader} onPress={() => { void setLang(lang === 'ar' ? 'en' : 'ar'); }} />
        <IconButton icon="contrast" label={t.switchTheme} color={colors.onHeader} onPress={() => { void setPref(isDark ? 'light' : 'dark'); }} />
        <IconButton icon="user" label={t.navProfile} color={colors.onHeader} active={current === 'profile'} onPress={() => router.replace('/main/profile' as never)} />
        <IconButton icon="logout" label={t.signOut} color={colors.onHeader} flip={isRTL} onPress={confirmSignOut} />
      </View>

      <View style={{ flex: 1 }}>{children}</View>

      {/* Bottom navigation (role-specific, at most 5 tabs) */}
      {kbOpen ? null : <View style={[styles.tabs, { paddingBottom: Math.max(insets.bottom, 6), backgroundColor: colors.card, borderTopColor: colors.border }]} accessibilityRole="tablist">
        <View style={{ flexDirection: 'row', flex: 1, alignSelf: 'center', maxWidth: contentMaxWidth(breakpointFor(width)) }}>
        {tabs.map((i) => {
          const active = current === i.key;
          return (
            <Pressable key={i.key} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={label(i)} onPress={() => go(i)}
              style={({ pressed }) => [styles.tab, { opacity: pressed ? 0.6 : 1 }]}>
              <View style={[styles.pill, active && { backgroundColor: colors.primary + '22' }]}><Icon name={i.icon} size={22} color={active ? colors.primary : colors.muted} /></View>
              <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: active ? '700' : '500', color: active ? colors.primary : colors.muted }}>{label(i)}</Text>
            </Pressable>
          );
        })}
        </View>
      </View>}

      {/* Role-specific drawer */}
      {open ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 0.45] }) }]}>
            <Pressable accessibilityRole="button" accessibilityLabel={t.menuClose} style={StyleSheet.absoluteFill} onPress={closeDrawer} />
          </Animated.View>
          <Animated.View style={[styles.panel, { width: panelW, start: 0, backgroundColor: colors.card, transform: [{ translateX }] }]} accessibilityViewIsModal>
            <View style={[styles.panelHead, { backgroundColor: colors.primary, paddingTop: insets.top + 16 }]}>
              <Image source={require('../assets/asb-logo.webp')} style={styles.panelLogo} accessibilityLabel="ASB Workforce" />
              <Text numberOfLines={1} style={{ color: colors.onPrimary, fontSize: 18, fontWeight: '800' }}>{profile?.full_name ?? ''}</Text>
              <Text numberOfLines={1} style={{ color: colors.onPrimary, opacity: 0.85, fontSize: 13 }}>{roleLabel}</Text>
            </View>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 10, gap: 2 }}>
              {drawer.map((i) => {
                const active = current === i.key;
                return (
                  <Pressable key={i.key} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => go(i)}
                    style={({ pressed }) => [styles.row, { backgroundColor: active ? colors.primary + '1F' : 'transparent', opacity: pressed ? 0.7 : 1 }]}>
                    <Icon name={i.icon} size={22} color={active ? colors.primary : colors.muted} />
                    <Text style={{ flex: 1, color: active ? colors.primary : colors.text, fontSize: 16, fontWeight: active ? '700' : '500' }}>{label(i)}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={[styles.panelFoot, { borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 10) }]}>
              <Pressable accessibilityRole="button" onPress={() => { closeDrawer(); confirmSignOut(); }} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}>
                <Icon name="logout" size={22} color={colors.danger} flip={isRTL} />
                <Text style={{ color: colors.danger, fontSize: 16, fontWeight: '700' }}>{t.signOut}</Text>
              </Pressable>
            </View>
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingBottom: 8, gap: 2 },
  iconBtn: { width: 40, height: 44, minWidth: 40, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 32, height: 32, borderRadius: 9, marginStart: 2, backgroundColor: '#FFFFFF' },
  brand: { fontSize: 16, fontWeight: '800', marginStart: 8, flexShrink: 1 },
  tabs: { flexDirection: 'row', justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  tab: { flex: 1, minHeight: MIN, alignItems: 'center', justifyContent: 'center', gap: 2 },
  pill: { paddingHorizontal: 16, paddingVertical: 3, borderRadius: 14 },
  panel: { position: 'absolute', top: 0, bottom: 0, elevation: 16, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12 },
  panelHead: { paddingHorizontal: 18, paddingBottom: 18, gap: 4 },
  panelLogo: { width: 52, height: 52, borderRadius: 14, marginBottom: 8, backgroundColor: '#fff' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: MIN, paddingHorizontal: 12, borderRadius: 12 },
  panelFoot: { borderTopWidth: StyleSheet.hairlineWidth, padding: 10 },
});
