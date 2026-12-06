import { useRouter } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { AsbLoader } from '../../components/AsbLoader';
import { AppButton, Card, Screen, PageHeader } from '../../components/ui';
import { useI18n } from '../../localization';
import AttendanceCard from '../../screens/employee/AttendanceCard';
import { MyStoreCard } from '../../screens/employee/EmployeeHome';
import { DashboardView } from '../../screens/DashboardView';
import { SegmentsView } from '../../screens/SegmentsView';
import { PersonalStats } from '../../screens/PersonalStats';
import { useTheme } from '../../theme/ThemeProvider';

export default function Main() {
  const { status, role, signOut, retryIdentity, profile } = useAuth();
  const { t } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();

  // Identity not resolved yet: never show account-state messages or protected content.
  if (status === 'initializing' || status === 'resolving' || status === 'signed_out') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: colors.bg }}>
        <AsbLoader />
        {status === 'resolving' ? <Text style={{ color: colors.muted }}>{t.resolvingIdentity}</Text> : null}
      </View>
    );
  }
  if (status === 'error') {
    return (<Screen><Card><Text style={{ color: colors.danger }}>{t.identityError}</Text></Card><AppButton title={t.retry} onPress={retryIdentity} /><AppButton title={t.signOut} onPress={signOut} variant="ghost" /></Screen>);
  }
  if (status === 'no_profile' || status === 'inactive' || !role) {
    return (<Screen><Card><Text style={{ color: colors.danger }}>{status === 'no_profile' ? t.accountNoProfile : t.accountInactive}</Text></Card><AppButton title={t.signOut} onPress={signOut} variant="danger" /></Screen>);
  }
  // Home per role (presentation only; every query is authorized by the database).
  const hello = profile?.full_name ? <PageHeader title={profile.full_name} /> : null;
  if (role === 'employee') {
    return (<Screen>{hello}<PersonalStats /><MyStoreCard /><AttendanceCard /><AppButton variant="ghost" title={t.navSchedule} onPress={() => router.replace('/main/schedule' as never)} /></Screen>);
  }
  return (<Screen>{hello}<DashboardView /><SegmentsView />{role === 'store_manager' ? (<><PersonalStats /><AttendanceCard /></>) : null}</Screen>);
}
