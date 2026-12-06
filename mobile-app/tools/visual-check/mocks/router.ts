import { useEffect } from 'react';
declare const window: any;
export const useRouter = () => ({ push() {}, replace() {}, back() {} });
export const usePathname = () => window.__H.path;
export const useLocalSearchParams = () => ({});
export const useFocusEffect = (cb: () => any) => { useEffect(() => { cb(); }, []); };
export const Stack = () => null; export const Slot = () => null; export const Link = () => null;
