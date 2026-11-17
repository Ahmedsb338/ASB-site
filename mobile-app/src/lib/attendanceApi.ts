import { invokeFunction, type ApiResult } from './api';

export type PrecheckResult = { code: string | null; requires_justification: boolean; late_minutes: number; early_minutes: number };
export type ChallengeResult = { challenge_id: string; options: Record<string, unknown> };
export type SubmitResult = { status: 'recorded' | 'duplicate'; event_type: string; late_minutes?: number; early_minutes?: number; distance_m?: number };

export const precheck = (event_type: 'check_in' | 'check_out'): Promise<ApiResult<PrecheckResult>> =>
  invokeFunction('attendance-api', { action: 'precheck', event_type });

export const requestChallenge = (purpose: 'register' | 'check_in' | 'check_out'): Promise<ApiResult<ChallengeResult>> =>
  invokeFunction('attendance-api', { action: 'challenge', purpose });

export const registerPasskey = (challenge_id: string, response: unknown, device_label: string): Promise<ApiResult<{ ok: boolean }>> =>
  invokeFunction('attendance-api', { action: 'register', challenge_id, response, device_label });

export const submitAttendance = (p: {
  event_type: 'check_in' | 'check_out'; challenge_id: string; assertion: unknown; latitude: number; longitude: number;
  accuracy_m: number; idempotency_key: string; justification?: string;
}): Promise<ApiResult<SubmitResult>> => invokeFunction('attendance-api', { action: 'submit', ...p });
