import { Stack, useRouter, usePathname } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { AppShell } from '../../components/AppShell';
import { AppButton, Card } from '../../components/ui';
import { useI18n } from '../../localization';
import { canAccessRoute } from '../../navigation/config';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * Authenticated area. The shell (header, drawer, bottom tabs) is shown only after identity is fully resolved.
 * Route guard: default-deny by role (navigation/config.ts). This is presentation-level defense in depth;
 * every query/RPC behind these screens is independently authorized by the database.
 */
export default function MainLayout() {
  const { status, role } = useAuth();
  const { t } = useI18n();
  const { colors } = useTheme();
  const pathname = usePathname();
  const router = useRouter();

  const stack = <Stack screenOptions={{ headerShown: false, animation: 'fade', animationDuration: 150 }} />;
  if (status !== 'ready' || !role) return stack; // Main (index) renders the loading / inactive / error states without the shell

  const allowed = canAccessRoute(role, pathname);
  return (
    <AppShell role={role}>
      {allowed ? stack : (
        <View style={{ flex: 1, padding: 20, justifyContent: 'center', backgroundColor: colors.bg }}>
          <Card>
            <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 16, fontWeight: '700' }}>{t.accessDenied}</Text>
            <AppButton title={t.goHome} onPress={() => router.replace('/main' as never)} />
          </Card>
        </View>
      )}
    </AppShell>
  );
}
