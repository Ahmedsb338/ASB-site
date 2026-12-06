declare const window: any;
export const getItemAsync = async (k: string) => (k === 'asb.lang' ? (window.__H.lang ?? null) : k.includes('theme') ? window.__H.theme : null) // lang null = nothing saved (first install);
export const setItemAsync = async () => {}; export const deleteItemAsync = async () => {};
