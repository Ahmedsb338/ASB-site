import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pickRole, routeAllowed, isOffScheduleEntry, offScheduleWriteAllowed, csvCell, buildReportQuery, captureFlowTokens, redactTokenFromMessage, escapeHtml, safeCount, renderUploadPreview, bridgeNavigation, createSingleFlight, retryAfterUnauthorized, createRequestGeneration, replaceUrlPreservingState, createRefreshCoordinator, safeApiError, isPublicSupabaseKey, createUserErrorMapper, USER_ERROR_KEYS } from './core.mjs';
import { USER_ERROR_MESSAGES } from './errors.mjs';

const routes = {
  schedule: { roles: ['area_manager', 'store_manager', 'employee'] },
  attendance: { roles: ['store_manager', 'employee'] },
  excuses: { roles: ['employee', 'store_manager', 'area_manager'] },
};

test('role resolution follows the mobile app privilege precedence', () => {
  assert.equal(pickRole(['employee', 'store_manager']), 'store_manager');
  assert.equal(pickRole(['area_manager', 'master']), 'master');
  assert.equal(pickRole([]), null);
});

test('navigation matrix omits HR schedule and area manager attendance', () => {
  assert.equal(routeAllowed('master', routes, 'schedule'), false);
  assert.equal(routeAllowed('area_manager', routes, 'schedule'), true);
  assert.equal(routeAllowed('area_manager', routes, 'attendance'), false);
  assert.equal(routeAllowed('employee', routes, 'attendance'), true);
});

test('OFF is distinct from leave and recognized as a non-working schedule entry', () => {
  assert.equal(isOffScheduleEntry({ leave_status: 'OFF' }), true);
  assert.equal(isOffScheduleEntry({ is_off: true, leave_status: null }), true);
  assert.equal(isOffScheduleEntry({ leave_status: 'ANNUAL_LEAVE' }), false);
  assert.equal(isOffScheduleEntry({ shift_id: 'shift-id', leave_status: null }), false);
  assert.equal(offScheduleWriteAllowed(), false);
});

test('CSV export neutralizes spreadsheet formulas and quotes fields', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('normal, value'), '"normal, value"');
});

test('report filter query includes date range and nonempty scoped filters', () => {
  assert.equal(buildReportQuery({ from: '2026-01-01', to: '2026-01-31', staff: ' 007 ', area: 'north area' }).toString(), 'from=2026-01-01&to=2026-01-31&staff=007&area=north+area');
});

test('report filter query rejects invalid calendar dates and reversed ranges', () => {
  assert.throws(() => buildReportQuery({ from: '2026-02-30', to: '2026-03-01' }));
  assert.throws(() => buildReportQuery({ from: '2026-02-02', to: '2026-02-01' }));
});

const inviteToken = 'a'.repeat(64);
const resetToken = 'b'.repeat(64);

test('legacy token query is captured for invitation/reset routes and removed from URL', () => {
  let inviteHistoryUrl = '';
  const invite = captureFlowTokens(`https://asb.example/accept-invite/?token=${inviteToken}&source=email#form`, (url) => { inviteHistoryUrl = url; });
  assert.deepEqual(invite, { inviteToken, resetToken: '', invalid: false, cleanedUrl: '/accept-invite/?source=email#form' });
  assert.equal(inviteHistoryUrl, '/accept-invite/?source=email#form');
  let resetHistoryUrl = '';
  const reset = captureFlowTokens(`https://asb.example/reset-password?token=${resetToken}`, (url) => { resetHistoryUrl = url; });
  assert.deepEqual(reset, { inviteToken: '', resetToken, invalid: false, cleanedUrl: '/reset-password' });
  assert.equal(resetHistoryUrl, '/reset-password');
});

test('named invitation and reset tokens are captured and removed from root URL', () => {
  let inviteHistoryUrl = '';
  const invite = captureFlowTokens(`https://asb.example/?accept_invite=${inviteToken}&source=email`, (url) => { inviteHistoryUrl = url; });
  assert.deepEqual(invite, { inviteToken, resetToken: '', invalid: false, cleanedUrl: '/?source=email' });
  assert.equal(inviteHistoryUrl, '/?source=email');
  let resetHistoryUrl = '';
  const reset = captureFlowTokens(`https://asb.example/?reset_token=${resetToken}#password`, (url) => { resetHistoryUrl = url; });
  assert.deepEqual(reset, { inviteToken: '', resetToken, invalid: false, cleanedUrl: '/#password' });
  assert.equal(resetHistoryUrl, '/#password');
});

test('fragment handoffs capture invite/reset before cleaning and preserve query, opaque fragment and history state', () => {
  const marker = { preserved: true };
  const historyLike = { state: marker, replacement: null, replaceState(state, title, url) { this.replacement = { state, title, url }; } };
  const invite = captureFlowTokens(`https://asb.example/?source=mail#panel&accept_invite=${inviteToken}`,
    (url) => replaceUrlPreservingState(historyLike, url));
  assert.equal(invite.inviteToken, inviteToken);
  assert.equal(invite.cleanedUrl, '/?source=mail#panel');
  assert.equal(historyLike.replacement.state, marker);
  assert.equal(historyLike.replacement.url, '/?source=mail#panel');
  const reset = captureFlowTokens(`https://asb.example/?campaign=x#reset_token=${resetToken}`);
  assert.equal(reset.resetToken, resetToken);
  assert.equal(reset.cleanedUrl, '/?campaign=x');
  let renderToken = '';
  const beforeRender = captureFlowTokens(`https://asb.example/#accept_invite=${inviteToken}`, () => { renderToken = ''; });
  renderToken = beforeRender.inviteToken;
  assert.equal(renderToken, inviteToken);
  assert.equal(beforeRender.cleanedUrl, '/');
});

test('malformed fragment components are removed while valid unrelated values and query remain', () => {
  const marker = { router: 'keep' };
  const historyLike = { state: marker, url: null, replaceState(state, _title, url) { this.stateAfter = state; this.url = url; } };
  const cases = [
    ['%ZZ', '/?keep=yes'],
    ['incomplete=%', '/?keep=yes'],
    ['%ZZ=value&valid=ok', '/?keep=yes#valid=ok'],
    ['safe=ok&bad=value%ZZ', '/?keep=yes#safe=ok'],
    [`keep=fragment&accept_invite=${inviteToken}&broken=%`, '/?keep=yes#keep=fragment'],
    ['reset_token=%ZZ&valid=kept', '/?keep=yes#valid=kept'],
  ];
  for (const [fragment, expected] of cases) {
    const result = captureFlowTokens(`https://asb.example/?keep=yes#${fragment}`,
      (url) => replaceUrlPreservingState(historyLike, url));
    assert.equal(result.cleanedUrl, expected, fragment);
    assert.equal(historyLike.url, expected, fragment);
    assert.equal(historyLike.stateAfter, marker, fragment);
  }
});

test('malformed encoded flow value is rejected and removed from the URL', () => {
  let cleaned = '';
  const result = captureFlowTokens('https://asb.example/?source=mail#accept_invite=%ZZ&panel=open', (url) => { cleaned = url; });
  assert.equal(result.invalid, true);
  assert.equal(result.inviteToken, '');
  assert.equal(result.resetToken, '');
  assert.equal(cleaned, '/?source=mail#panel=open');
});

test('malformed-only fragment is cleaned even when it contains no flow token', () => {
  let replaced = '';
  const result = captureFlowTokens('https://asb.example/?campaign=mail#%ZZ&broken=%', (url) => { replaced = url; });
  assert.equal(result.invalid, false);
  assert.equal(result.inviteToken, '');
  assert.equal(result.resetToken, '');
  assert.equal(result.cleanedUrl, '/?campaign=mail');
  assert.equal(replaced, '/?campaign=mail');
});

test('ambiguous token handoffs fail closed and clean sensitive parameters', () => {
  const cases = [
    `/?token=${inviteToken}&token=${inviteToken}`,
    `/?accept_invite=${inviteToken}&accept_invite=${inviteToken}`,
    `/?reset_token=${resetToken}&reset_token=${resetToken}`,
    `/?accept_invite=${inviteToken}&reset_token=${resetToken}`,
    `/?token=${inviteToken}&accept_invite=${resetToken}`,
    `/#token=${inviteToken}&token=${inviteToken}`,
    `/#accept_invite=${inviteToken}&reset_token=${resetToken}`,
    '/?accept_invite=bad',
    `/?accept_invite=${inviteToken}&reset_token=${resetToken}&keep=yes`,
  ];
  for (const path of cases) {
    let cleaned = '';
    const result = captureFlowTokens(`https://asb.example${path}`, (url) => { cleaned = url; });
    assert.equal(result.invalid, true, path);
    assert.equal(result.inviteToken, '', path);
    assert.equal(result.resetToken, '', path);
    assert.equal(cleaned.includes('accept_invite'), false, path);
    assert.equal(cleaned.includes('reset_token'), false, path);
    assert.equal(cleaned.includes('token='), false, path);
    if (path.includes('keep=yes')) assert.equal(cleaned.includes('keep=yes'), true);
  }
});

test('token values are redacted from displayed error text', () => {
  assert.equal(redactTokenFromMessage('Failure for INVITE-SECRET', 'invite-secret'), 'Failure for [redacted]');
});

test('HTML and attribute payloads are escaped and API counts must be numeric', () => {
  const hostile = `"><img src=x onerror=alert(1)>`;
  assert.equal(escapeHtml(hostile), '&quot;&gt;&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(safeCount(hostile), '—');
  assert.equal(safeCount(12), '12');
  assert.equal(safeCount(-1), '—');
  const preview = renderUploadPreview({
    ok: true,
    month: hostile,
    stats: { employees: '<svg onload=1>', days: 31, filled: 4 },
    conflicts: { changed: 2, with_attendance: 0 },
  }, { month: 'Month', employees: 'Employees' });
  assert.ok(!preview.includes('<img'));
  assert.ok(!preview.includes('<svg'));
  assert.ok(preview.includes('&lt;svg onload=1&gt;') === false);
  assert.ok(preview.includes('Upload preview response was invalid.'));
  const valid = renderUploadPreview({ ok: true, month: hostile, stats: { employees: 2, days: 31, filled: 4 }, conflicts: { changed: 2, with_attendance: 0 } }, { month: hostile, employees: 'Employees' });
  assert.ok(valid.includes('&quot;&gt;&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!valid.includes('<img'));
  const errors = renderUploadPreview({ ok: false, errors: 1, warnings: 0, issues: [hostile] }, { month: 'Month', employees: 'Employees' });
  assert.ok(errors.includes('&lt;img'));
  assert.ok(!errors.includes('<img'));
});

test('bridge URL cleanup preserves the app handoff and unrelated query values', () => {
  const invite = bridgeNavigation(`https://asb.example/accept-invite/?token=${inviteToken}&source=email&campaign=a%20b#form`);
  assert.deepEqual(invite, {
    token: inviteToken,
    invalid: false,
    cleanedUrl: '/accept-invite/?source=email&campaign=a+b#form',
    deepLink: `asbworkforce://auth/accept-invite?token=${inviteToken}`,
    webUrl: `/?source=email&campaign=a+b#form&accept_invite=${inviteToken}`,
  });
  const reset = bridgeNavigation(`https://asb.example/reset-password/?token=${resetToken}&source=email`);
  assert.equal(reset.cleanedUrl, '/reset-password/?source=email');
  assert.equal(reset.deepLink, `asbworkforce://auth/reset-password?token=${resetToken}`);
  assert.equal(reset.webUrl, `/?source=email#reset_token=${resetToken}`);
  assert.equal(bridgeNavigation('https://asb.example/accept-invite/?source=email').token, '');
});

test('bridge and form source never renders captured flow tokens into visible text or value attributes', async () => {
  const [app, link, invitePage, resetPage] = await Promise.all([
    readFile(new URL('./app.js', import.meta.url), 'utf8'),
    readFile(new URL('./link.js', import.meta.url), 'utf8'),
    readFile(new URL('./accept-invite/index.html', import.meta.url), 'utf8'),
    readFile(new URL('./reset-password/index.html', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /urlInviteToken\s*\|\|\s*document\.getElementById\('invite-token'\)\.value/);
  assert.match(app, /token\s*\|\|\s*document\.getElementById\('reset-code'\)\.value/);
  assert.doesNotMatch(app, /value="\$\{esc\(token\)\}"/);
  assert.doesNotMatch(app, /\.value\s*=\s*(?:urlInviteToken|urlResetToken|token)\b/);
  assert.doesNotMatch(link, /textContent\s*=\s*token/);
  for (const html of [invitePage, resetPage]) {
    assert.doesNotMatch(html, /id="code"/);
    assert.doesNotMatch(html, /copy the code|انسخ الكود/i);
  }
});

test('simultaneous 401 requests share one refresh and both retry once', async () => {
  let refreshCount = 0;
  let hasSession = true;
  let accessToken = 'expired';
  let releaseRefresh;
  const refreshGate = new Promise((resolve) => { releaseRefresh = resolve; });
  const refresh = createSingleFlight(async () => {
    refreshCount += 1;
    await refreshGate;
    hasSession = true;
    accessToken = 'fresh';
  });
  const sends = [];
  const makeRequest = (index) => {
    let count = 0;
    return async () => {
      count += 1;
      sends[index] = count;
      return { status: count === 1 ? 401 : 200 };
    };
  };
  const responsesPromise = Promise.all([
    retryAfterUnauthorized(makeRequest(0), refresh, () => hasSession, () => accessToken),
    retryAfterUnauthorized(makeRequest(1), refresh, () => hasSession, () => accessToken),
  ]);
  await new Promise((resolve) => setImmediate(resolve));
  releaseRefresh();
  const responses = await responsesPromise;
  assert.equal(refreshCount, 1);
  assert.deepEqual(sends, [2, 2]);
  assert.deepEqual(responses.map((response) => response.status), [200, 200]);
});

test('a retried 401 is returned after exactly one retry and never starts a refresh loop', async () => {
  let sends = 0;
  let refreshes = 0;
  const response = await retryAfterUnauthorized(async () => { sends += 1; return { status: 401 }; }, async () => { refreshes += 1; return { ok: true }; }, () => true, () => 'same-token');
  assert.equal(response.status, 401);
  assert.equal(sends, 2);
  assert.equal(refreshes, 1);
});

test('failed shared refresh is propagated and does not retry unauthorized calls', async () => {
  let refreshCount = 0;
  let hasSession = true;
  let releaseRefresh;
  const refreshGate = new Promise((resolve) => { releaseRefresh = resolve; });
  const refresh = createSingleFlight(async () => {
    refreshCount += 1;
    await refreshGate;
    hasSession = false;
  });
  const sends = [0, 0];
  const resultsPromise = Promise.all([
    retryAfterUnauthorized(async () => { sends[0] += 1; return { status: 401 }; }, refresh, () => hasSession, () => 'expired'),
    retryAfterUnauthorized(async () => { sends[1] += 1; return { status: 401 }; }, refresh, () => hasSession, () => 'expired'),
  ]);
  await new Promise((resolve) => setImmediate(resolve));
  releaseRefresh();
  const results = await resultsPromise;
  assert.equal(refreshCount, 1);
  assert.deepEqual(sends, [1, 1]);
  assert.deepEqual(results.map((result) => result.status), [401, 401]);
});

test('a delayed 401 retries once with the session another request already refreshed', async () => {
  let token = 'fresh';
  let refreshes = 0;
  let sends = 0;
  const delayed = await retryAfterUnauthorized(async (usedToken) => {
    sends += 1;
    assert.equal(usedToken, sends === 1 ? 'fresh' : 'newer');
    if (sends === 1) token = 'newer';
    return { status: sends === 1 ? 401 : 200 };
  }, async () => { refreshes += 1; return { ok: true }; }, () => true, () => token);
  assert.equal(delayed.status, 200);
  assert.equal(refreshes, 0);
  assert.equal(sends, 2);
});

test('refresh coordinator clears only definitive failures and preserves recoverable sessions', async () => {
  for (const [code, definitive] of [['refresh_token_not_found', true], ['refresh_token_already_used', true], ['session_not_found', true], ['session_expired', true], ['request_failed', false], ['server_error', false], [null, false]]) {
    let cleared = 0;
    let recoverable = 0;
    const coordinate = createRefreshCoordinator({ refresh: async () => { throw code ? Object.assign(Error('redacted'), { code }) : new TypeError('fetch failed'); }, onDefinitiveFailure: () => { cleared += 1; }, onTransientFailure: () => { recoverable += 1; } });
    const result = await coordinate();
    assert.equal(result.definitive === true, definitive, code);
    assert.equal(cleared, definitive ? 1 : 0, code);
    assert.equal(recoverable, definitive ? 0 : 1, code);
  }
  const ok = createRefreshCoordinator({ refresh: async () => {}, onDefinitiveFailure: assert.fail, onTransientFailure: assert.fail });
  assert.deepEqual(await ok(), { ok: true });
});

test('API errors allow safe known codes but redact raw HTML and diagnostics', () => {
  const safe = safeApiError({ message: '<img src=x onerror=alert(1)> SQLSTATE 42501 at /internal/stack.js' }, 500);
  assert.equal(safe.code, 'server_error');
  assert.equal(safe.message, 'The service is temporarily unavailable. Please try again.');
  assert.equal(safe.message.includes('<img'), false);
  assert.equal(safeApiError({ error_code: 'invitation_invalid' }, 400).code, 'invitation_invalid');
  assert.equal(safeApiError({ error_code: 'refresh_token_already_used' }, 400).code, 'refresh_token_already_used');
  assert.equal(safeApiError({ message: 'timeout details' }, 408).code, 'request_timeout');
});

test('central error mapper localizes known codes and preserves safe local messages', () => {
  const english = USER_ERROR_MESSAGES.en;
  const arabic = USER_ERROR_MESSAGES.ar;
  const isTranslated = (message) => Object.values(english).includes(message) || Object.values(arabic).includes(message);
  const mapEnglish = createUserErrorMapper((key) => english[key], isTranslated);
  const mapArabic = createUserErrorMapper((key) => arabic[key], isTranslated);
  for (const code of Object.keys(USER_ERROR_KEYS)) {
    const englishMessage = mapEnglish(Object.assign(Error(code), { code }));
    const arabicMessage = mapArabic(Object.assign(Error(code), { code }));
    assert.ok(englishMessage && !englishMessage.includes(code), `English message for ${code}`);
    assert.ok(arabicMessage && !arabicMessage.includes(code), `Arabic message for ${code}`);
    assert.notEqual(englishMessage, arabicMessage, `locale differs for ${code}`);
  }
  for (const [message, key] of [['Passkeys require a secure supported browser context.', 'passkeyUnavailable'], ['Passkey request cancelled.', 'passkeyCancelled'], ['Location requires a secure browser context.', 'locationUnavailable'], ['OFF schedule changes remain unavailable until the deployed contract is verified.', 'offWriteBlocked'], ['Enter a valid start and end date.', 'reportDateInvalid'], ['The start date must be on or before the end date.', 'reportDateOrder']]) {
    assert.equal(mapEnglish(Error(message)), english[key]);
    assert.equal(mapArabic(Error(message)), arabic[key]);
  }
  assert.equal(mapEnglish(Object.assign(Error('sensitive browser detail'), { name: 'NotAllowedError' })), english.passkeyCancelled);
  assert.equal(mapArabic(Object.assign(Error('sensitive browser detail'), { name: 'AbortError' })), arabic.passkeyCancelled);
  const diagnostic = Error('<img> SQLSTATE 42501 relation private.table at stack trace');
  assert.equal(mapEnglish(diagnostic), english.generic);
  assert.equal(mapArabic(diagnostic), arabic.generic);
  const tokenDiagnostic = Error(`Request failed for invitation ${inviteToken}`);
  assert.equal(mapEnglish(tokenDiagnostic), english.generic);
  assert.equal(mapArabic(tokenDiagnostic), arabic.generic);
  const code = 'challenge_invalid';
  const apiError = Object.assign(Error(code), { code });
  assert.equal(apiError.code, 'challenge_invalid');
  assert.equal(mapEnglish(apiError), english.challengeInvalid);
  assert.equal(mapArabic(apiError), arabic.challengeInvalid);
});

test('public key validation accepts supported public formats and rejects privileged formats', () => {
  const encode = (object) => Buffer.from(JSON.stringify(object)).toString('base64url');
  const jwt = (role) => `eyJhbGciOiJub25lIn0.${encode({ role })}.signature`;
  assert.equal(isPublicSupabaseKey('sb_publishable_test_123'), true);
  assert.equal(isPublicSupabaseKey(jwt('anon')), true);
  assert.equal(isPublicSupabaseKey(jwt('service_role')), false);
  assert.equal(isPublicSupabaseKey('sb_secret_test_secret'), false);
  assert.equal(isPublicSupabaseKey('not-a-key'), false);
});

test('request generation prevents stale pages from becoming current', () => {
  const requests = createRequestGeneration();
  const first = requests.begin();
  const second = requests.begin();
  assert.equal(requests.isCurrent(first), false);
  assert.equal(requests.isCurrent(second), true);
});
