import * as SecureStore from 'expo-secure-store';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { ASB_BLUE, ON_ASB_BLUE } from './brand';

// header / onHeader: the ASB brand blue app header (ASB_BLUE, see ./brand.ts), identical in light and dark themes (brand identity). warning: amber with enough contrast on each surface.
// Brand blue is sampled from the supplied ASB Workforce logo (gradient ~#3360F2 to #234FE2).
const palette = {
  light: { primary: ASB_BLUE, onPrimary: '#FFFFFF', bg: '#F5F7FB', card: '#FFFFFF', text: '#0F172A', muted: '#64748B', border: '#E2E8F0', danger: '#DC2626', success: '#16A34A', warning: '#B45309', header: ASB_BLUE, onHeader: ON_ASB_BLUE },
  dark: { primary: '#5B82F5', onPrimary: '#0B1220', bg: '#0B1220', card: '#131C2E', text: '#E8EEF9', muted: '#93A0B8', border: '#243049', danger: '#F87171', success: '#4ADE80', warning: '#FBBF24', header: ASB_BLUE, onHeader: ON_ASB_BLUE },
};
export type Colors = typeof palette.light;
export type ThemePref = 'system' | 'light' | 'dark';
const KEY = 'asb.theme';

type Ctx = { colors: Colors; pref: ThemePref; setPref: (p: ThemePref) => Promise<void>; isDark: boolean };
const ThemeCtx = createContext<Ctx | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>('system');
  useEffect(() => { SecureStore.getItemAsync(KEY).then((v) => { if (v === 'light' || v === 'dark' || v === 'system') setPrefState(v); }); }, []);
  const setPref = useCallback(async (p: ThemePref) => { setPrefState(p); await SecureStore.setItemAsync(KEY, p); }, []);
  const isDark = pref === 'system' ? system === 'dark' : pref === 'dark';
  const value = useMemo(() => ({ colors: isDark ? palette.dark : palette.light, pref, setPref, isDark }), [isDark, pref, setPref]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export function useTheme(): Ctx {
  const c = useContext(ThemeCtx);
  if (!c) throw new Error('useTheme outside ThemeProvider');
  return c;
}
