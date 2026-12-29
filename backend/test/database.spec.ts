import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Database } from '../src/database/database.js';
import { migrationUrl } from '../src/common/environment.js';

test('migration settings reject pooled URLs without revealing values', () => {
  const direct = 'postgresql://db.invalid/example';
  assert.equal(migrationUrl(direct), direct);
  for (const pooled of [
    'postgresql://db-pooler.invalid/example',
    direct + '?pgbouncer=true',
  ]) {
    assert.throws(() => migrationUrl(pooled), {
      message: 'MIGRATION_DATABASE_URL requires a direct connection',
    });
  }
});

test('an unconfigured client fails closed and can be shut down repeatedly', async () => {
  const db = new Database();
  await assert.rejects(db.check(), /Database unavailable/);
  await db.onApplicationShutdown();
  await db.onApplicationShutdown();
});

test('concurrent probes share a query, failures permit retry and closing stops new work', async () => {
  const db = new Database('postgresql://127.0.0.1:1/fixture');
  const pending = db.check();
  assert.equal(db.check(), pending);
  await assert.rejects(pending, { message: 'Database unavailable' });
  const retry = db.check();
  assert.notEqual(retry, pending);
  const shutdown = db.onApplicationShutdown();
  assert.equal(shutdown, db.onApplicationShutdown());
  await assert.rejects(retry, /Database unavailable/);
  await shutdown;
  await assert.rejects(db.check(), /Database unavailable/);
});
