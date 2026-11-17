import { FUNCTIONS_URL, SUPABASE_ANON_KEY } from './config';

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export async function callFunction<T>(name: string, body: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(`${FUNCTIONS_URL}/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status, error: String((json as { error?: string }).error ?? 'server_error') };
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, status: 0, error: 'network_error' };
  }
}

import { supabase } from './supabase';

/** Calls an authenticated Edge Function with the signed-in user's token (authorization is enforced server-side). */
export async function invokeFunction<T>(name: string, body: unknown): Promise<ApiResult<T>> {
  const { data, error } = await supabase.functions.invoke(name, { body: body as Record<string, unknown> });
  if (!error) return { ok: true, data: data as T };
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    const j = await ctx.json().catch(() => ({}));
    return { ok: false, status: ctx.status, error: String((j as { error?: string; code?: string }).error ?? (j as { code?: string }).code ?? 'server_error') };
  }
  return { ok: false, status: 0, error: 'network_error' };
}
