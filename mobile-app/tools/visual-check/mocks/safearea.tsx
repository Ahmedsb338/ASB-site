import React from 'react';
import { View } from '../rn-shim';
export const SafeAreaView = View; export const SafeAreaProvider = ({ children }: any) => <>{children}</>;
export const useSafeAreaInsets = () => ({ top: 24, bottom: 0, left: 0, right: 0 });
