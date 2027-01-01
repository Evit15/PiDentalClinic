// Only the disposable local PostgreSQL test runner supplies this connection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Test } from '@nestjs/testing';
import { FirebaseVerifier } from '../src/modules/auth/firebase.js';
import { AppModule } from '../src/app.module.js';
import { Database } from '../src/database/database.js';
import { configureHttp } from '../src/common/http.js';

test('concurrent authenticated requests create exactly one user and one mapping', async (t) => {
  const url = new URL(process.env.TEST_DATABASE_URL!);
  assert.equal(process.env.APP_ENV, 'test');
  assert.ok(url.port && !url.search && !url.hash);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.pathname, '/auth_test');
  const mod = await Test.createTestingModule({
    imports: [AppModule.configure(url.href)],
  })
    .overrideProvider(FirebaseVerifier)
    .useValue({
      verify: async () => ({
        uid: 'synthetic-google',
        projectId: 'test',
        email: 'test@example.invalid',
        displayName: 'Test',
        avatarUrl: null,
      }),
    })
    .compile();
  const app = mod.createNestApplication({ logger: false });
  configureHttp(app, 'test');
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const endpoint = (await app.getUrl()) + '/api/v1/auth/me';
  const get = () =>
    fetch(endpoint, {
      headers: { authorization: 'Bearer synthetic', 'x-role': 'Admin' },
    });
  const users = await Promise.all(
    Array.from({ length: 10 }, async () => {
      const res = await get();
      assert.equal(res.status, 200);
      return await res.json();
    }),
  );
  const first = users[0];
  assert.match(first.id, /^[a-f0-9-]{36}$/);
  assert.deepEqual(first, {
    id: first.id,
    email: 'test@example.invalid',
    memberships: [],
    displayName: 'Test',
    avatarUrl: null,
  });
  for (const profile of users) assert.deepEqual(profile, first);
  assert.deepEqual(await (await get()).json(), first);
  const db = app.get(Database).client!;
  assert.equal(await db.user.count(), 1);
  assert.equal(await db.firebaseIdentity.count(), 1);
  await db.user.update({
    where: { id: first.id },
    data: { status: 'DISABLED' },
  });
  assert.equal((await get()).status, 403);
});
