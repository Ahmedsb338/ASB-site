export const ROLE_ORDER = ['master', 'area_manager', 'store_manager', 'employee'];
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
export const safeCount = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? String(value) : '—';
const FLOW_KEYS = ['token', 'accept_invite', 'reset_token'];
const FLOW_TOKEN_RE = /^[0-9a-f]{64}$/i;

const decodeFragmentPart = (part) => {
  const separator = part.indexOf('=');
  const rawKey = separator < 0 ? part : part.slice(0, separator);
  const rawValue = separator < 0 ? '' : part.slice(separator + 1);
  let key;
  try {
    key = decodeURIComponent(rawKey.replaceAll('+', ' '));
  } catch {
    return { key: null, value: null, malformed: true };
  }
  try {
    return { key, value: decodeURIComponent(rawValue.replaceAll('+', ' ')), malformed: false };
  } catch {
    return { key, value: null, malformed: true };
  }
};

const fragmentParts = (hash) => hash ? hash.slice(1).split('&') : [];
const cleanFragment = (parts) => parts.filter((part) => {
  const { key, malformed } = decodeFragmentPart(part);
  return key !== null && !malformed && !FLOW_KEYS.includes(key);
}).join('&');
const withFlowFragment = (hash, key, token) => {
  const base = cleanFragment(fragmentParts(hash));
  const flow = `${encodeURIComponent(key)}=${encodeURIComponent(token)}`;
  return `#${base ? `${base}&` : ''}${flow}`;
};

export const replaceUrlPreservingState = (historyObject, cleanedUrl) => {
  historyObject.replaceState(historyObject.state, '', cleanedUrl);
};

export const safeApiError = (data, status) => {
  const candidate = [data?.error_code, data?.code, data?.error, data?.message, data?.error_description]
    .find((value) => typeof value === 'string' && value.length > 0) || '';
  const knownCodes = new Set([
    'invitation_invalid', 'invalid_credentials', 'too_many_attempts', 'bad_request', 'invalid_request',
    'weak_password', 'invalid_file', 'file_too_large', 'sheet_too_large', 'duplicate_cells',
    'upload_not_pending', 'forbidden', 'unauthorized', 'DAY_OFF', 'OFF_DAY', 'JUSTIFICATION_REQUIRED',
    'no_passkey', 'challenge_invalid', 'passkey_verification_failed', 'passkey_not_configured', 'duplicate',
    'server_error', 'method_not_allowed', 'invalid', 'request_timeout',
    'refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'session_expired',
  ]);
  if (knownCodes.has(candidate)) return { code: candidate, message: candidate };
  if (status === 401) return { code: 'unauthorized', message: 'Please sign in again.' };
  if (status === 403) return { code: 'forbidden', message: 'You do not have permission to perform this action.' };
  if (status === 404) return { code: 'not_found', message: 'The requested information could not be found.' };
  if (status === 409) return { code: 'conflict', message: 'This request conflicts with the current state. Refresh and try again.' };
  if (status === 408) return { code: 'request_timeout', message: 'The request timed out. Check your connection and try again.' };
  if (status === 413) return { code: 'file_too_large', message: 'The selected file is too large.' };
  if (status === 429) return { code: 'too_many_attempts', message: 'Too many attempts. Try again later.' };
  if (typeof status === 'number' && status >= 500) return { code: 'server_error', message: 'The service is temporarily unavailable. Please try again.' };
  return { code: 'request_failed', message: 'The request could not be completed. Check the information and try again.' };
};

export const USER_ERROR_KEYS = Object.freeze({
  invalid_credentials: 'invalid', unauthorized: 'reauthenticate', forbidden: 'forbiddenError',
  too_many_attempts: 'tooMany', weak_password: 'passwordLength', invitation_invalid: 'inviteInvalid',
  challenge_invalid: 'challengeInvalid', passkey_verification_failed: 'passkeyFailed',
  passkey_not_configured: 'passkeyNotConfigured', no_passkey: 'noPasskey',
  DAY_OFF: 'offDayAttendance', OFF_DAY: 'offDayAttendance', JUSTIFICATION_REQUIRED: 'justificationRequired',
  request_timeout: 'requestTimeout', server_error: 'serverUnavailable', session_retry: 'retrySession',
  refresh_token_not_found: 'sessionExpired', refresh_token_already_used: 'sessionExpired',
  session_not_found: 'sessionExpired', session_expired: 'sessionExpired',
  request_failed: 'checkInput', network_error: 'networkError', invalid_file: 'invalidXlsx',
  file_too_large: 'invalidXlsx', sheet_too_large: 'invalidXlsx', duplicate_cells: 'uploadInvalid',
  upload_not_pending: 'uploadInvalid', not_found: 'notFound', conflict: 'conflictError',
  bad_request: 'checkInput', invalid_request: 'checkInput', method_not_allowed: 'generic',
  invalid: 'generic', duplicate: 'duplicateError',
});

const SAFE_LOCAL_ERROR_KEYS = Object.freeze({
  'Passkeys require a secure supported browser context.': 'passkeyUnavailable',
  'Passkey request cancelled.': 'passkeyCancelled',
  'Location requires a secure browser context.': 'locationUnavailable',
  'OFF schedule changes remain unavailable until the deployed contract is verified.': 'offWriteBlocked',
  'Enter a valid start and end date.': 'reportDateInvalid',
  'The start date must be on or before the end date.': 'reportDateOrder',
});

export const createUserErrorMapper = (translate, isTranslatedMessage = () => false) => (error) => {
  const message = typeof error === 'string' ? error : String(error?.message ?? '');
  if (['NotAllowedError', 'AbortError'].includes(error?.name)) return translate('passkeyCancelled');
  const candidateCode = typeof error?.code === 'string' ? error.code : message;
  const code = Object.hasOwn(USER_ERROR_KEYS, candidateCode) ? candidateCode : '';
  const key = (code && USER_ERROR_KEYS[code]) || (Object.hasOwn(SAFE_LOCAL_ERROR_KEYS, message) ? SAFE_LOCAL_ERROR_KEYS[message] : '');
  if (key) return translate(key);
  if (isTranslatedMessage(message)) return message;
  const status = Number(error?.status);
  if (status === 401) return translate('reauthenticate');
  if (status === 403) return translate('forbiddenError');
  if (status === 404) return translate('notFound');
  if (status === 409) return translate('conflictError');
  if (status === 413) return translate('invalidXlsx');
  if (status === 429) return translate('tooMany');
  if (status >= 500) return translate('serverUnavailable');
  return translate('generic');
};

const DEFINITIVE_REFRESH_CODES = new Set(['refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'session_expired']);
export const isDefinitiveRefreshFailure = (error) => DEFINITIVE_REFRESH_CODES.has(error?.code);
export const createRefreshCoordinator = ({ refresh, onDefinitiveFailure, onTransientFailure }) => createSingleFlight(async () => {
  try {
    await refresh();
    return { ok: true };
  } catch (error) {
    if (isDefinitiveRefreshFailure(error)) {
      onDefinitiveFailure(error);
      return { ok: false, definitive: true };
    }
    onTransientFailure(error);
    return { ok: false, recoverable: true };
  }
});

export const isPublicSupabaseKey = (key) => {
  if (typeof key !== 'string' || !key.trim()) return false;
  const value = key.trim();
  if (/^sb_secret_/i.test(value)) return false;
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) return true;
  const parts = value.split('.');
  if (parts.length !== 3 || !parts[1]) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.role === 'anon';
  } catch {
    return false;
  }
};

export const createSingleFlight = (operation) => {
  let inFlight = null;
  return (...args) => {
    if (!inFlight) {
      inFlight = Promise.resolve().then(() => operation(...args)).finally(() => { inFlight = null; });
    }
    return inFlight;
  };
};
export const retryAfterUnauthorized = async (send, refresh, hasSession, getAccessToken = () => null) => {
  const requestToken = getAccessToken();
  const response = await send(requestToken);
  if (response.status !== 401 || !hasSession()) return response;
  if (getAccessToken() === requestToken) {
    const result = await refresh();
    if (result?.ok === false) return response;
  }
  return hasSession() ? send(getAccessToken()) : response;
};

export const createRequestGeneration = () => {
  let generation = 0;
  return {
    begin: () => ++generation,
    isCurrent: (requestGeneration) => requestGeneration === generation,
  };
};

export const renderUploadPreview = (preview, labels) => {
  const count = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? String(value) : null;
  if (!preview || typeof preview !== 'object') return '<div class="error">Upload preview response was invalid.</div>';
  if (!preview.ok) {
    const errors = count(preview.errors);
    const warnings = count(preview.warnings);
    if (errors === null || warnings === null) return '<div class="error">Upload preview response was invalid.</div>';
    return `<div class="error">${errors} errors · ${warnings} warnings</div><pre>${escapeHtml(JSON.stringify(preview.issues || [], null, 2))}</pre>`;
  }
  const values = [preview.stats?.employees, preview.stats?.days, preview.stats?.filled, preview.conflicts?.changed, preview.conflicts?.with_attendance].map(count);
  if (values.some((value) => value === null)) return '<div class="error">Upload preview response was invalid.</div>';
  const [employees, days, filled, changed, blocked] = values.map(Number);
  const safeMonth = escapeHtml(preview.month);
  return `<div class="success">${escapeHtml(labels.month)}: ${safeMonth} · ${escapeHtml(labels.employees)}: ${employees} · Days: ${days} · Filled: ${filled} · Existing changed: ${changed} · Attendance protected: ${blocked}</div>${changed && !blocked ? '<label><input type="checkbox" id="replace-existing"> Replace changed cells (old values stay in history)</label>' : ''}<div class="inline" style="margin-top:12px"><button class="btn" id="confirm-upload" ${blocked ? 'disabled' : ''}>Confirm</button><button class="btn ghost" id="cancel-upload">Cancel</button></div>`;
};

export const pickRole = (roles) => ROLE_ORDER.find((role) => roles.includes(role)) ?? null;
export const routeAllowed = (role, routes, route) => !!role && !!routes[route]?.roles?.includes(role);
export const isOffScheduleEntry = (entry) => entry?.is_off === true || entry?.leave_status === 'OFF';
export const offScheduleWriteAllowed = () => false; // Keep OFF writes disabled until the deployed schedule/attendance contract is verified.
export const csvCell = (value) => {
  let text = String(value ?? '');
  if (/^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
};

export const captureFlowTokens = (href, replaceUrl) => {
  const url = new URL(href);
  const query = url.searchParams;
  const pathInvite = /(?:^|\/)accept-invite\/?$/.test(url.pathname);
  const pathReset = /(?:^|\/)reset-password\/?$/.test(url.pathname);
  const queryEntries = FLOW_KEYS.flatMap((key) => query.getAll(key).map((value) => ({ key, value, source: 'query' })));
  const rawFragment = fragmentParts(url.hash);
  const decodedFragment = rawFragment.map(decodeFragmentPart);
  const malformedFragment = decodedFragment.some(({ key, malformed }) => key === null || malformed);
  const fragmentEntries = decodedFragment.flatMap((decoded) => {
    return decoded.key && FLOW_KEYS.includes(decoded.key) ? [{ key: decoded.key, value: decoded.value, source: 'fragment' }] : [];
  });
  const entries = [...queryEntries, ...fragmentEntries];
  const counts = new Map();
  for (const entry of entries) counts.set(entry.key, (counts.get(entry.key) || 0) + 1);
  let invalid = [...counts.values()].some((count) => count > 1);
  if (decodedFragment.some(({ key, malformed }) => malformed && FLOW_KEYS.includes(key))) invalid = true;

  const namedInvite = entries.filter((entry) => entry.key === 'accept_invite');
  const namedReset = entries.filter((entry) => entry.key === 'reset_token');
  const legacy = entries.filter((entry) => entry.key === 'token');
  const hasBothTypes = namedInvite.length > 0 && namedReset.length > 0;
  if (hasBothTypes || (pathInvite && namedReset.length) || (pathReset && namedInvite.length)) invalid = true;

  let type = namedInvite.length ? 'invite' : namedReset.length ? 'reset' : pathInvite ? 'invite' : pathReset ? 'reset' : '';
  if (legacy.length && !type) invalid = true;
  const typed = type === 'invite' ? namedInvite : type === 'reset' ? namedReset : [];
  const typedToken = typed[0]?.value || '';
  const legacyToken = legacy[0]?.value || '';
  if (legacyToken && typedToken && legacyToken !== typedToken) invalid = true;
  const token = typedToken || legacyToken;
  if (entries.length && (!type || !FLOW_TOKEN_RE.test(token))) invalid = true;

  for (const key of FLOW_KEYS) query.delete(key);
  const nextFragment = cleanFragment(rawFragment);
  const needsCleanup = entries.length > 0 || malformedFragment;
  const cleanedUrl = needsCleanup ? `${url.pathname}${url.search}${nextFragment ? `#${nextFragment}` : ''}` : null;
  if (cleanedUrl && replaceUrl) replaceUrl(cleanedUrl);

  return {
    inviteToken: !invalid && type === 'invite' ? token.toLowerCase() : '',
    resetToken: !invalid && type === 'reset' ? token.toLowerCase() : '',
    invalid,
    cleanedUrl,
  };
};

export const bridgeNavigation = (href) => {
  const url = new URL(href);
  const flow = captureFlowTokens(href);
  const isReset = /(?:^|\/)reset-password\/?$/.test(url.pathname);
  const route = isReset ? 'reset-password' : 'accept-invite';
  const token = isReset ? flow.resetToken : flow.inviteToken;
  if (flow.invalid || !token || (isReset && !url.pathname.match(/(?:^|\/)reset-password\/?$/)) || (!isReset && !url.pathname.match(/(?:^|\/)accept-invite\/?$/))) {
    return { token: '', invalid: true, cleanedUrl: flow.cleanedUrl, deepLink: '', webUrl: '' };
  }

  const cleanBridge = new URL(flow.cleanedUrl || url.pathname, url);
  const web = new URL('/', url);
  for (const [key, value] of cleanBridge.searchParams) web.searchParams.append(key, value);
  web.hash = withFlowFragment(cleanBridge.hash, isReset ? 'reset_token' : 'accept_invite', token);
  return {
    token,
    invalid: false,
    cleanedUrl: flow.cleanedUrl,
    deepLink: `asbworkforce://auth/${route}?token=${encodeURIComponent(token)}`,
    webUrl: `${web.pathname}${web.search}${web.hash}`,
  };
};

export const redactTokenFromMessage = (message, token) => {
  const value = String(token ?? '');
  if (!value) return String(message ?? '');
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return String(message ?? '').replace(new RegExp(escaped, 'gi'), '[redacted]');
};

export const buildReportQuery = (filters) => {
  const from = String(filters.from ?? '');
  const to = String(filters.to ?? '');
  const validDate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  if (!validDate(from) || !validDate(to)) throw new Error('Enter a valid start and end date.');
  if (from > to) throw new Error('The start date must be on or before the end date.');
  const query = new URLSearchParams();
  query.set('from', from);
  query.set('to', to);
  for (const key of ['staff', 'area', 'store']) {
    const value = String(filters[key] ?? '').trim();
    if (value) query.set(key, value);
  }
  return query;
};
