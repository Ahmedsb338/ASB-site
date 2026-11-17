import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../auth/AuthProvider';
import { I18nProvider, useI18n } from '../localization';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';

function Gate() {
  const { session, status } = useAuth();
  const { ready } = useI18n();
  const { colors, isDark } = useTheme();
  const segments = useSegments() as string[];
  const router = useRouter();
  const seg0 = segments[0];
  const seg1 = segments[1];
  const inAuth = seg0 === 'auth';
  const publicLink = seg0 === 'accept-invite' || seg0 === 'reset-password';
  const initializing = status === 'initializing' || !ready;

  useEffect(() => {
    if (initializing) return;
    if (!session && !inAuth && !publicLink) router.replace('/auth/login');
    else if (session && inAuth && seg1 !== 'accept-invite' && seg1 !== 'reset-password') router.replace('/main');
  }, [session, initializing, inAuth, publicLink, seg1, router]);

  const spinner = <ActivityIndicator color={colors.primary} size="large" accessibilityLabel="Loading" />;
  if (initializing) {
    return <View style={[styles.center, { backgroundColor: colors.bg }]}>{spinner}</View>;
  }
  // While a session exists but its identity (profile/role) is still being resolved, the navigation tree stays mounted
  // (so deep links and callbacks are preserved) and an opaque overlay prevents any protected or auth-state-specific UI from showing.
  const resolving = !!session && status === 'resolving' && !publicLink;
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }} />
      {resolving ? <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: colors.bg }]} pointerEvents="auto">{spinner}</View> : null}
    </>
  );
}

const styles = StyleSheet.create({ center: { flex: 1, alignItems: 'center', justifyContent: 'center' } });

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <I18nProvider><ThemeProvider><AuthProvider><Gate /></AuthProvider></ThemeProvider></I18nProvider>
    </SafeAreaProvider>
  );
}
