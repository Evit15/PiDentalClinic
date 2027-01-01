import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Test } from '@nestjs/testing';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  FirebaseVerifier,
  googleIdentity,
} from '../src/modules/auth/firebase.js';
import { Accounts } from '../src/modules/auth/accounts.js';
import { AppModule } from '../src/app.module.js';
import { Database } from '../src/database/database.js';
import { configureHttp } from '../src/common/http.js';
const identity = {
  uid: 'fixture-uid',
  projectId: 'synthetic',
  email: 'fixture@example.invalid',
  displayName: 'Test',
  avatarUrl: null,
};
const claims = {
  ...identity,
  sub: identity.uid,
  email_verified: true,
  aud: 'synthetic',
  iss: 'https://securetoken.google.com/synthetic',
  exp: Date.now() / 1000 + 60,
  firebase: { sign_in_provider: 'google.com' },
} as unknown as DecodedIdToken;
test('claims must be current, Google verified and for this issuer and project', () => {
  for (const change of [
    { exp: 0 },
    { aud: 'wrong' },
    { iss: 'wrong' },
    { uid: '' },
  ]) {
    assert.throws(
      () => googleIdentity({ ...claims, ...change }, 'synthetic'),
      UnauthorizedException,
    );
  }
  assert.throws(
    () => googleIdentity({ ...claims, email_verified: false }, 'synthetic'),
    ForbiddenException,
  );
  assert.equal(googleIdentity(claims, 'synthetic').uid, identity.uid);
});
const verifier = {
  async verify(token: string) {
    if (token === 'expired')
      return googleIdentity({ ...claims, exp: 1 }, 'synthetic');
    if (token !== 'fixture') throw new UnauthorizedException();
    return identity;
  },
};
test('auth/me refuses missing, invalid, expired and privilege input and sanitizes DB failures', async (t) => {
  const mod = await Test.createTestingModule({
    imports: [AppModule.configure()],
  })
    .overrideProvider(FirebaseVerifier)
    .useValue(verifier)
    .compile();
  const app = mod.createNestApplication({ logger: false });
  configureHttp(app, 'test');
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = (await app.getUrl()) + '/api/v1/auth/me';
  for (const [token, path, status] of [
    ['', '', 401],
    ['invalid', '', 401],
    ['expired', '', 401],
    ['fixture', '?role=admin', 403],
    ['fixture', '?uid=other', 403],
    ['fixture', '', 503],
  ] as const) {
    const res = await fetch(url + path, {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    });
    assert.equal(res.status, status);
    assert.doesNotMatch(await res.text(), /fixture|private|postgres/i);
  }
});
test('disabled application accounts are denied', async () => {
  const accounts = new Accounts({
    client: {
      firebaseIdentity: {
        findUnique: async () => ({ user: { status: 'DISABLED' } }),
      },
    },
  } as unknown as Database);
  await assert.rejects(accounts.resolve(identity), ForbiddenException);
});

test('production verifier refuses emulator config and unsigned emulator tokens', async () => {
  const projectId = 'demo-pidental-test';
  assert.throws(
    () => new FirebaseVerifier({ production: true, emulated: true, projectId }),
  );
  const verifier = new FirebaseVerifier({ production: true, projectId });
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const payload = {
    ...claims,
    aud: projectId,
    iss: 'https://securetoken.google.com/' + projectId,
  };
  try {
    await assert.rejects(
      verifier.verify(
        encode({ alg: 'none', typ: 'JWT' }) + '.' + encode(payload) + '.',
      ),
      UnauthorizedException,
    );
  } finally {
    await verifier.onApplicationShutdown();
  }
});

test('a verified Google identity cannot cross Firebase projects', () => {
  for (const [aud, other] of [
    ['examplegcm123', 'first-scarab-454506-e4'],
    ['first-scarab-454506-e4', 'examplegcm123'],
  ]) {
    const token = {
      ...claims,
      aud,
      iss: 'https://securetoken.google.com/' + aud,
    };
    assert.equal(googleIdentity(token, aud).projectId, aud);
    assert.throws(
      () => googleIdentity({ ...token, aud: other }, aud),
      UnauthorizedException,
    );
    assert.throws(
      () =>
        googleIdentity(
          { ...token, iss: 'https://securetoken.google.com/' + other },
          aud,
        ),
      UnauthorizedException,
    );
    assert.throws(() => googleIdentity(token, other), UnauthorizedException);
  }
});
