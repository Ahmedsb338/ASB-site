import { rpcs, tables } from './fixtures';
declare const window: any;
function builder(name: string, kind: 'table' | 'rpc') {
  const data = () => { const d = kind === 'table' ? tables[name] ?? [] : rpcs[name] ?? null; return d; };
  const b: any = new Proxy({}, {
    get: (_t, k: string) => {
      if (k === 'then') return (res: any) => res({ data: data(), error: null });
      if (k === 'maybeSingle' || k === 'single') return async () => ({ data: Array.isArray(data()) ? (data() as any[])[0] ?? null : data(), error: null });
      return () => b;
    },
  });
  return b;
}
export const supabase = {
  from: (t: string) => builder(t, 'table'), rpc: (n: string) => builder(n, 'rpc'),
  auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
  functions: { invoke: async () => ({ data: null, error: null }) },
};
