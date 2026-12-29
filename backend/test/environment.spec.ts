import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readEnvironment, postgresUrl } from '../src/common/environment.js';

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
