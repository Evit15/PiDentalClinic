// The runner supplies a new loopback snapshot and a demo Auth Emulator.
import { Database } from '../dist/database/database.js';
import { firstAdmin } from '../dist/modules/staff/invite.js';
import { opaque, hashPassword } from '../dist/modules/staff/security.js';
import assert from 'node:assert/strict';
const url = new URL(process.env.TEST_DATABASE_URL);
assert(
  process.env.NODE_ENV === 'test' &&
    url.hostname === '127.0.0.1' &&
    url.pathname === '/auth_test' &&
    url.port &&
    !url.search,
);
const db = new Database(url.href);
try {
  const t = db.client,
    initial = opaque(),
    hash = await hashPassword(initial);
  await t.$transaction((tx) =>
    firstAdmin(tx, 'STAFFTEST', 'Staff test', 'crossadmin', 'Admin', hash),
  );
  const api = 'http://127.0.0.1:18081/api/v1/';
  async function google(name) {
    const claims = {
      sub: name,
      name,
      email: name + '@example.test',
      email_verified: true,
    };
    const postBody = new URLSearchParams({
      providerId: 'google.com',
      id_token: JSON.stringify(claims),
    }).toString();
    const r = await fetch(
      'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          postBody,
          requestUri: 'http://localhost',
          returnSecureToken: true,
        }),
      },
    );
    assert(r.ok);
    return (await r.json()).idToken;
  }
  async function profile(name) {
    const r = await fetch(api + 'auth/me', {
      headers: { authorization: 'Bearer ' + (await google(name)) },
    });
    assert(r.ok);
    return r.json();
  }
  async function onboard(username, password, activate = true) {
    let cookie = '';
    async function call(action, values = {}, status = 200) {
      const r = await fetch(api + 'staff', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://127.0.0.1:5173',
          'x-pidental': 'admin',
          cookie,
        },
        body: JSON.stringify({ action, ...values }),
      });
      assert.equal(r.status, status, action);
      cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      return r.json();
    }
    await call('login', { username, password });
    await call('password', { password: opaque() });
    const { nonce } = await call('begin');
    await call('link', { proof: await google(username), code: nonce });
    assert.equal((await profile(username)).memberships.length, 0);
    if (activate) await call('activate');
    const row = await t.staffCredential.findUniqueOrThrow({
      where: { username },
    });
    assert.equal(row.userId, (await profile(username)).id);
    return { call, target: row.id };
  }
  const admin = await onboard('crossadmin', initial);
  const existing = await profile('crossdoctor');
  for (const [username, role] of [
    ['crossdoctor', 'DOCTOR'],
    ['crossdesk', 'RECEPTIONIST'],
    ['crosspending', 'ASSISTANT'],
    ['crosspaused', 'DOCTOR'],
  ]) {
    const { temporary } = await admin.call('invite', {
      username,
      role,
      name: username,
    });
    const { call, target } = await onboard(
      username,
      temporary,
      username !== 'crosspending',
    );
    if (username === 'crosspaused') {
      await admin.call('pause', { target });
      await call('status', {}, 401);
    }
  }
  assert.equal(existing.id, (await profile('crossdoctor')).id);
  console.log('PASS Web activation and Mobile identity fixtures');
} finally {
  await db.onApplicationShutdown();
}
