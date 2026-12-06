import test from 'node:test';
import assert from 'node:assert/strict';
import { isPassword, isPinShape, isStrongPin, toHttp } from '../../functions/pin-api/logic.ts';

test('strong PIN: exactly 6 digits, not repeated, not a straight run', () => {
  for (const ok of ['135790', '480261', '120398', '908172']) assert.equal(isStrongPin(ok), true, ok);
  for (const bad of ['111111', '000000', '123456', '654321', '012345', '567890', '098765', '12345', '1234567', 'abcdef', '12 456', '', null, undefined, 123456]) assert.equal(isStrongPin(bad as never), false, String(bad));
});
test('PIN shape for verification only needs 6 digits', () => {
  assert.equal(isPinShape('123456'), true); assert.equal(isPinShape('12345a'), false); assert.equal(isPinShape(123456 as never), false);
});
test('password input bounds', () => { assert.equal(isPassword('x'), true); assert.equal(isPassword(''), false); assert.equal(isPassword('x'.repeat(257)), false); assert.equal(isPassword(5 as never), false); });
test('database results map to generic, non-enumerating HTTP responses', () => {
  assert.deepEqual(toHttp({ ok: true }), { status: 200, body: { ok: true } });
  assert.deepEqual(toHttp({ ok: false, code: 'INVALID' }), { status: 401, body: { error: 'pin_invalid' } });
  assert.deepEqual(toHttp({ ok: false, code: 'LOCKED', locked_until: '2026-11-20T10:00:00Z' }), { status: 423, body: { error: 'pin_locked', locked_until: '2026-11-20T10:00:00Z' } });
  assert.equal(toHttp({ ok: false, code: 'NO_PIN' }).status, 409);
  assert.equal(toHttp({ ok: false, code: 'PIN_WEAK' }).status, 400);
  assert.equal(toHttp({ ok: false, code: 'SOMETHING_ELSE' }).status, 403);
  assert.ok(!JSON.stringify(toHttp({ ok: false, code: 'INVALID' })).includes('hash'));
});
