import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Secret } from 'otpauth';
import { randomBytes } from 'node:crypto';
import {
  factor,
  hashPassword,
  matches,
  normalize,
  opaque,
  openSecret,
  seal,
  step,
} from '../src/modules/staff/security.js';
import { browser } from '../src/modules/staff/session.js';
import type { Request, Response } from 'express';

test('Local usernames and long passwords retain all significant characters', async () => {
  assert.equal(normalize(' Staff.123 '), 'staff.123');
  assert.throws(() => normalize('a b'));
  const p = opaque().repeat(8),
    hash = await hashPassword(p);
  assert(!hash.includes(p));
  assert(await matches(p, hash));
  assert(!(await matches(p + 'x', hash)));
  await assert.rejects(hashPassword(p.repeat(2)));
  await assert.rejects(hashPassword('short'));
});
test('TOTP is bound to a credential, one step skew, encrypted and replay resistant', () => {
  const before = process.env.STAFF_TOTP_KEY;
  try {
    delete process.env.STAFF_TOTP_KEY;
    const key = new Secret({ size: 20 });
    assert.throws(() => seal(key, 'one'));
    process.env.STAFF_TOTP_KEY = randomBytes(32).toString('hex');
    const sealed = seal(key, 'one');
    assert(!sealed.includes(Buffer.from(key.bytes)));
    assert.throws(() => openSecret(sealed, 'two'));
    const restored = openSecret(sealed, 'one');
    const timestamp = 1900000000000;
    const code = factor(key, 'staff').generate({ timestamp });
    const accepted = step(restored, code, null, timestamp);
    assert(accepted !== null);
    assert.equal(step(restored, code, null, timestamp + 30000), accepted);
    assert.equal(step(restored, code, accepted, timestamp), null);
    assert.equal(step(restored, 'invalid', null, timestamp), null);
    assert.equal(step(restored, code, null, timestamp + 90000), null);
  } finally {
    if (before === undefined) delete process.env.STAFF_TOTP_KEY;
    else process.env.STAFF_TOTP_KEY = before;
  }
});
test('Production staff sessions require HTTPS origin and explicit JSON header', () => {
  const before = process.env;
  process.env = {
    ...before,
    NODE_ENV: 'production',
    STAFF_ORIGIN: 'https://staff.example.test',
  };
  try {
    const headers: Record<string, string> = {
      origin: process.env.STAFF_ORIGIN!,
    };
    const req = { headers, is: () => true } as unknown as Request;
    assert.throws(() => browser(req));
    headers['x-pidental'] = 'admin';
    let checked = false;
    browser(req).set(
      {
        cookie(name: string, _value: string, options: Record<string, unknown>) {
          assert.equal(name, '__Host-pi_staff');
          assert.equal(options.httpOnly, true);
          assert.equal(options.secure, true);
          assert.equal(options.sameSite, 'strict');
          assert.equal(options.domain, undefined);
          checked = true;
        },
      } as unknown as Response,
      opaque(),
    );
    assert(checked);
    headers.origin = 'https://different.example.test';
    assert.throws(() => browser(req));
    headers.origin = process.env.STAFF_ORIGIN = 'http://localhost:5173';
    assert.throws(() => browser(req));
  } finally {
    process.env = before;
  }
});

test('sessions do not cross environments even if the cookie is renamed', () => {
  const before = process.env;
  try {
    const raw = opaque();
    const read = (cookie: string) =>
      browser({
        headers: {
          cookie,
          origin: process.env.STAFF_ORIGIN,
          'x-pidental': 'admin',
        },
        is: () => true,
      } as unknown as Request).id;
    process.env = {
      APP_ENV: 'development',
      NODE_ENV: 'development',
      STAFF_ORIGIN: 'http://localhost:5173',
    };
    const dev = read('pi_local=' + raw);
    process.env = {
      APP_ENV: 'production',
      NODE_ENV: 'production',
      STAFF_ORIGIN: 'https://staff.example.test',
    };
    assert.equal(read('pi_local=' + raw), read(''));
    assert.notEqual(read('__Host-pi_prod=' + raw), dev);
    assert.notEqual(read('__Host-pi_prod=' + raw), read(''));
  } finally {
    process.env = before;
  }
});
