import test from 'node:test';
import assert from 'node:assert/strict';
import { ipKey, userHandleMatches, UUID_RE } from '../../functions/passkey-login/logic.ts';
const b64url = (s: string) => Buffer.from(s).toString('base64url');
test('ipKey takes the first safe address and falls back to "unknown"', () => {
  assert.equal(ipKey('203.0.113.7, 10.0.0.1'), '203.0.113.7'); assert.equal(ipKey('2001:db8::1'), '2001:db8::1');
  assert.equal(ipKey(null), 'unknown'); assert.equal(ipKey("1.1.1.1'; drop table x"), 'unknown'); assert.equal(ipKey('x'.repeat(60)), 'unknown');
});
test('the authenticator user handle must equal the credential owner when it is returned', () => {
  const id = '8f14e45f-ceea-467f-a0e6-1d3c5a9b2b11';
  assert.equal(userHandleMatches(b64url(id), id), true);
  assert.equal(userHandleMatches(b64url('11111111-2222-3333-4444-555555555555'), id), false);
  assert.equal(userHandleMatches(undefined, id), true); assert.equal(userHandleMatches('', id), true);
  assert.equal(userHandleMatches(12345, id), false); assert.equal(userHandleMatches('not base64 !!', id), false);
});
test('challenge ids must be UUIDs', () => { assert.ok(UUID_RE.test('8f14e45f-ceea-467f-a0e6-1d3c5a9b2b11')); assert.ok(!UUID_RE.test("1' or '1'='1")); });
