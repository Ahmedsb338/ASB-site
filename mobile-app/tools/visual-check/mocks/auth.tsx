declare const window: any;
export const useAuth = () => ({ status: 'ready', role: window.__H.role, profile: { full_name: window.__H.role === 'employee' ? 'Sara Ahmed' : 'Ahmed Hassan' }, signOut: async () => {}, signInWithId: async () => null, signInWithEmail: async () => null, signInWithPasskey: async () => null });
export const AuthProvider = ({ children }: any) => children;
export type SignInError = 'invalid' | 'too_many' | 'network' | 'generic';
