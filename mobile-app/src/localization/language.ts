/** Language selection (pure). English is the default; Arabic is used only when the user explicitly saved it. */
export type Lang = 'ar' | 'en';
export const DEFAULT_LANG: Lang = 'en';
export const resolveLang = (saved: string | null | undefined): Lang => (saved === 'ar' ? 'ar' : saved === 'en' ? 'en' : DEFAULT_LANG);
