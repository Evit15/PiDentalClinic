import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readEnvironment,
  postgresUrl,
  runtimeSettings,
} from '../src/common/environment.js';

test('defaults permit credential-free development', () => {
  assert.deepEqual(readEnvironment({}), {
    mode: 'development',
    port: 8080,
    databaseUrl: undefined,
  });
});
test('rejects invalid ports and unknown modes', () => {
  for (const PORT of ['0', '-1', '1.5', '8800x', '65536', '']) {
    assert.throws(() => readEnvironment({ PORT }), /Invalid PORT/);
  }
  assert.throws(() => readEnvironment({ NODE_ENV: 'prod' }), /NODE_ENV/);
});
test('production requires its own database URL and never uses migration credentials', () => {
  const settings = {
    NODE_ENV: 'production',
    PORT: '9123',
    MIGRATION_DATABASE_URL: 'postgres://migration.invalid/db',
  };
  assert.throws(() => readEnvironment(settings), /Missing DATABASE_URL/);
  const runtime = readEnvironment({
    ...settings,
    DATABASE_URL: 'postgresql://runtime.invalid/db',
  });
  assert.equal(runtime.databaseUrl, 'postgresql://runtime.invalid/db');
  assert.equal(runtime.port, 9123);
});
test('invalid database settings never leak input', () => {
  for (const url of [
    'mysql://example.invalid/test',
    'postgres://localhost',
    'secret-fixture',
  ]) {
    assert.throws(() => postgresUrl(url, 'DATABASE_URL'), {
      message: 'Invalid DATABASE_URL',
    });
  }
});

test('only isolated test settings allow Auth Emulator', () => {
  const previous = process.env;
  try {
    process.env = {
      APP_ENV: 'test',
      NODE_ENV: 'test',
      DATABASE_URL: 'postgres://127.0.0.1:5432/auth_test',
      FIREBASE_PROJECT_ID: 'demo-pidental-test',
      FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
    };
    assert.equal(runtimeSettings().mode, 'test');
    const valid = process.env;
    for (const change of [
      { NODE_ENV: 'production' },
      { NODE_ENV: 'development' },
      { FIREBASE_PROJECT_ID: 'other' },
      { FIREBASE_AUTH_EMULATOR_HOST: '' },
      { FIREBASE_AUTH_EMULATOR_HOST: 'other:9099' },
      { DATABASE_URL: 'postgres://example.invalid:5432/auth_test' },
      { DATABASE_URL: 'postgres://127.0.0.1:5432/dev' },
      { GOOGLE_APPLICATION_CREDENTIALS: 'invalid' },
    ]) {
      process.env = { ...valid, ...change };
      assert.throws(() => runtimeSettings());
    }
  } finally {
    process.env = previous;
  }
});
