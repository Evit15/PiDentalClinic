import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Database } from '../src/database/database.js';
import { CatalogService } from '../src/modules/services/service.js';

test('failed history and audit writes each roll back the entire price change', async (t) => {
  const url = new URL(process.env.TEST_DATABASE_URL!);
  assert.equal(process.env.APP_ENV, 'test');
  assert.ok(url.port && !url.search && !url.hash);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.pathname, '/auth_test');
  assert.equal(url.search, '');
  assert.equal(process.env.NODE_ENV, 'test');
  const db = new Database(url.href);
  t.after(() => db.onApplicationShutdown());
  const tx = db.client!;
  const row = await tx.service.findFirstOrThrow({
    where: { name: 'Trám răng' },
  });
  const ctx = { actorId: row.createdBy, clinicId: row.clinicId };
  const service = new CatalogService(db);
  const counts = () =>
    Promise.all([
      tx.service.findUnique({ where: { id: row.id } }),
      tx.servicePriceHistory.count(),
      tx.catalogEvent.count(),
    ]);
  const before = await counts();
  for (const table of ['service_price_history', 'catalog_events']) {
    await tx.$executeRawUnsafe(
      'ALTER TABLE ' +
        table +
        ' ADD CONSTRAINT synthetic_price_failure CHECK (new_price <> 987654321)',
    );
    try {
      await assert.rejects(
        service.saveService(
          ctx,
          { version: row.version, currentPrice: '987654321' },
          row.id,
        ),
        /synthetic_price_failure/,
      );
      assert.deepEqual(await counts(), before);
    } finally {
      await tx.$executeRawUnsafe(
        'ALTER TABLE ' + table + ' DROP CONSTRAINT synthetic_price_failure',
      );
    }
  }
});
