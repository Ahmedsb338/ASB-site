import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';

export default function ResetPasswordLink() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  return <Redirect href={{ pathname: '/auth/reset-password', params: { token: typeof token === 'string' ? token : '' } }} />;
}
