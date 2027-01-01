import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parity } from '../../admin-web/tests/parity.mjs';
// The runner supplies a new loopback snapshot and a demo Auth Emulator.
import { Database } from '../dist/database/database.js';
import { PatientAccessService } from '../dist/modules/patient-access/service.js';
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
    firstAdmin(tx, 'PARITY', 'Parity', 'parityadmin', 'Admin', hash),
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

  const barrier = process.env.PARITY_DIR;
  assert(barrier);
  const signal = (k) => writeFileSync(join(barrier, k), '', { flag: 'wx' });
  async function wait(k) {
    for (let i = 0; i < 450; i++) {
      if (existsSync(join(barrier, k))) return;
      await delay(200);
    }
    throw Error('Barrier timeout');
  }
  async function submit() {
    const profile = await fetch(api + 'auth/me', {
      headers: { authorization: 'Bearer ' + (await google('paritypatient')) },
    });
    assert(profile.ok);
    // Only the fixture process targets PARITY. Keep the shared API's primary
    // clinic binding intact for concurrent Android access scenarios.
    process.env.LINK_CLINIC_CODE = 'PARITY';
    await new PatientAccessService(db).submit((await profile.json()).id, {
      clinicCode: 'PARITY',
      fullName: 'Hồ sơ kiểm thử',
      birthDate: '2000-01-01',
      phone: '0912345678',
      relationship: 'SPOUSE',
      acknowledged: true,
    });
  }
  await parity({ base: api, initial, google, submit, signal, wait });
} catch (error) {
  // Report only source positions, never Playwright messages or page content.
  for (const match of error.stack?.matchAll(/parity\.mjs:(\d+):/g) ?? []) {
    console.error('Parity source line', Number(match[1]));
  }
  process.exitCode = 1;
} finally {
  await db.onApplicationShutdown();
}
