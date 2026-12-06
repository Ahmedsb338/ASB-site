import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DevSettings, I18nManager } from 'react-native';
import { ar, type Dict } from './ar';
import { DEFAULT_LANG, resolveLang, type Lang } from './language';
import { en } from './en';

export type { Lang };
const KEY = 'asb.lang';
const dicts: Record<Lang, Dict> = { ar, en };

type Ctx = { lang: Lang; t: Dict; isRTL: boolean; setLang: (l: Lang) => Promise<void>; ready: boolean };
const I18nCtx = createContext<Ctx | null>(null);

/** Applies layout direction; returns true when a reload is required for it to take effect. */
function applyDirection(lang: Lang): boolean {
  const rtl = lang === 'ar';
  if (I18nManager.isRTL === rtl) return false;
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  return true;
}

async function reload() {
  try { await Updates.reloadAsync(); } catch { DevSettings.reload(); }
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(DEFAULT_LANG); // English is the default language; Arabic only when the user explicitly saved it
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      const saved = (await SecureStore.getItemAsync(KEY)) as Lang | null;
      const l: Lang = resolveLang(saved);
      setLangState(l);
      if (applyDirection(l)) { await reload(); return; }
      setReady(true);
    })();
  }, []);

  const setLang = useCallback(async (l: Lang) => {
    await SecureStore.setItemAsync(KEY, l);
    setLangState(l);
    if (applyDirection(l)) await reload();
  }, []);

  const value = useMemo(() => ({ lang, t: dicts[lang], isRTL: lang === 'ar', setLang, ready }), [lang, setLang, ready]);
  return <I18nCtx.Provider value={value}>{children}</I18nCtx.Provider>;
}

export function useI18n(): Ctx {
  const c = useContext(I18nCtx);
  if (!c) throw new Error('useI18n outside I18nProvider');
  return c;
}
