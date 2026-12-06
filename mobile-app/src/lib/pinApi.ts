import { invokeFunction, type ApiResult } from './api';

export type PinStatus = { has_pin: boolean; locked_until: string | null };
export const pinStatus = (): Promise<ApiResult<PinStatus>> => invokeFunction('pin-api', { action: 'status' });
/** First-time setup: requires a fresh password re-authentication (verified server-side). */
export const pinSet = (pin: string, password: string): Promise<ApiResult<{ ok: boolean }>> => invokeFunction('pin-api', { action: 'set', pin, password });
export const pinChange = (current_pin: string, new_pin: string): Promise<ApiResult<{ ok: boolean }>> => invokeFunction('pin-api', { action: 'change', current_pin, new_pin });
/** Forgotten PIN: authorized by the account password (server-verified). */
export const pinReset = (new_pin: string, password: string): Promise<ApiResult<{ ok: boolean }>> => invokeFunction('pin-api', { action: 'reset', new_pin, password });
