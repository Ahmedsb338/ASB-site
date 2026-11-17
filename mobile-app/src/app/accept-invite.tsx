import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';

// https://<domain>/accept-invite?token=... (universal / app link) -> in-app screen
export default function AcceptInviteLink() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  return <Redirect href={{ pathname: '/auth/accept-invite', params: { token: typeof token === 'string' ? token : '' } }} />;
}
