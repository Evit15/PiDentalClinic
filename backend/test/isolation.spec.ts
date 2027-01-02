import { assertDisposableMigration } from '../src/common/environment.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import {
  development,
  productionDatabase,
  targets,
  verifyTargets,
  type Target,
} from '../src/common/targets.js';
const fixture = {
  ...productionDatabase,
  firebase: 'first-scarab-454506-e4',
  origin: 'https://staff.example.invalid',
};
function settings(t: Target) {
  const prod = t === fixture;
  const url = (host: string, role: string) =>
    'postgresql://' +
    (prod ? role : 'fixture') +
    ':' +
    randomBytes(12).toString('hex') +
    '@' +
    host +
    '/' +
    t.database +
    '?sslmode=require';
  return {
    APP_ENV: prod ? 'production' : 'development',
    NODE_ENV: 'production',
    STAFF_ORIGIN: t.origin,
    FIREBASE_PROJECT_ID: t.firebase,
    GOOGLE_APPLICATION_CREDENTIALS: 'fixture',
    STAFF_TOTP_KEY: randomBytes(32).toString('hex'),
    LINK_HMAC_KEY: randomBytes(32).toString('hex'),
    DATABASE_URL: url(t.host.replace('.', '-pooler.'), 'pidental_runtime'),
    MIGRATION_DATABASE_URL: url(t.host, 'pidental_inspect'),
  };
}
test('pin both endpoints, Firebase and Origin in each direction', () => {
  for (const [a, b] of [
    [development, fixture],
    [fixture, development],
  ]) {
    const valid = settings(a),
      other = settings(b);
    assert.equal(targets(valid, fixture).t, a);
    for (const change of [
      { APP_ENV: undefined },
      { APP_ENV: 'staging' },
      { DATABASE_URL: other.DATABASE_URL },
      { MIGRATION_DATABASE_URL: other.MIGRATION_DATABASE_URL },
      { DATABASE_URL: valid.DATABASE_URL + '&host=localhost' },
      { FIREBASE_PROJECT_ID: other.FIREBASE_PROJECT_ID },
      { STAFF_ORIGIN: other.STAFF_ORIGIN },
      { FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' },
      { TEST_BOOKING_CLOCK: 'test' },
      { NODE_ENV: 'test' },
    ])
      assert.throws(() => targets({ ...valid, ...change }, fixture));
  }
});
test('production requires separately approved infrastructure and secrets', () => {
  const env = settings(fixture);
  assert.throws(() => targets(env));
  for (const field of ['branch', 'database', 'host'])
    assert.throws(() => targets(env, { ...fixture, [field]: 'unexpected' }));
  assert.throws(() =>
    targets(env, { ...fixture, project: 'icy-water-91218654' }),
  );
  assert.throws(() =>
    targets(
      { ...env, FIREBASE_PROJECT_ID: 'wrong' },
      { ...fixture, firebase: 'wrong' },
    ),
  );
  for (const key of [
    'STAFF_TOTP_KEY',
    'LINK_HMAC_KEY',
    'GOOGLE_APPLICATION_CREDENTIALS',
    'MIGRATION_DATABASE_URL',
  ])
    assert.throws(() => targets({ ...env, [key]: undefined }, fixture));
  assert.throws(() =>
    targets(env, { ...fixture, project: development.project }),
  );
});

test('PROD API rejects crossed, administrative and reused credentials', () => {
  const env = settings(fixture);
  for (const key of ['DATABASE_URL', 'MIGRATION_DATABASE_URL'] as const) {
    for (const role of [
      'pidental_runtime',
      'pidental_inspect',
      'pidental_migrate',
      'owner',
    ]) {
      const url = new URL(env[key]);
      if (role === url.username) continue;
      url.username = role;
      assert.throws(
        () => targets({ ...env, [key]: url.href }, fixture),
        /Unexpected database target/,
      );
    }
  }
  const direct = new URL(env.MIGRATION_DATABASE_URL);
  const password = new URL(env.DATABASE_URL).password;
  direct.password =
    '%' + password.charCodeAt(0).toString(16) + password.slice(1);
  assert.throws(
    () => targets({ ...env, MIGRATION_DATABASE_URL: direct.href }, fixture),
    /Separate database passwords/,
  );
});

test('persistent or redirected targets cannot enter disposable Prisma tooling', () => {
  const local = 'postgresql://127.0.0.1:5432/auth_test';
  const env = { APP_ENV: 'test', NODE_ENV: 'test' };
  assertDisposableMigration(local, env, ['migrate', 'deploy']);
  for (const raw of [
    settings(development).MIGRATION_DATABASE_URL,
    settings(fixture).MIGRATION_DATABASE_URL,
    local + '?host=other',
    local.replace('auth_test', 'neondb'),
  ])
    assert.throws(() =>
      assertDisposableMigration(raw, env, ['migrate', 'deploy']),
    );
  for (const command of ['dev', 'push', 'reset'])
    assert.throws(() => assertDisposableMigration(local, env, [command]));
  assert.throws(() =>
    assertDisposableMigration(local, { ...env, APP_ENV: 'production' }, [
      'deploy',
    ]),
  );
});

test('PROD verifies both login and effective roles on each connection', async (t) => {
  const pair = targets(settings(fixture), fixture);
  t.mock.method(Client.prototype, 'connect', async () => {});
  t.mock.method(Client.prototype, 'end', async () => {});
  let attempt = 0;
  let mismatch = -1;
  let field = '';
  t.mock.method(Client.prototype, 'query', async () => {
    const index = attempt++;
    const role = ['pidental_runtime', 'pidental_inspect'][index];
    return {
      rows: [
        {
          project: fixture.project,
          branch: fixture.branch,
          db: fixture.database,
          major: 18,
          login_role: role,
          effective_role: role,
          ...(index === mismatch
            ? { [field]: field === 'major' ? 17 : 'pidental_migrate' }
            : {}),
        },
      ],
    };
  });
  await verifyTargets(pair);
  assert.equal(attempt, 2);
  for (field of ['login_role', 'effective_role', 'major']) {
    for (mismatch of [0, 1]) {
      attempt = 0;
      await assert.rejects(
        verifyTargets(pair),
        /Database identity verification failed/,
      );
      assert.equal(attempt, mismatch + 1);
    }
  }
});

test('production compares hex key material independently of casing', () => {
  const env = settings(fixture);
  env.LINK_HMAC_KEY = env.STAFF_TOTP_KEY.toUpperCase();
  assert.throws(() => targets(env, fixture), /Separate keys/);
  env.LINK_HMAC_KEY = 'aBAb'.repeat(16);
  assert.throws(() => targets(env, fixture), /Invalid LINK_HMAC_KEY/);
});
