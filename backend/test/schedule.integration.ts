import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Database } from '../src/database/database.js';
import { Scheduling } from '../src/modules/scheduling/service.js';
test('failed event rolls back weekly schedule and version', async (t) => {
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
  const { clinicId, actorId, doctorId, version } =
    await tx.scheduleEvent.findFirstOrThrow({
      where: { action: 'DOCTOR_WEEKLY_SCHEDULE_UPDATED' },
      orderBy: { version: 'desc' },
    });
  const schedule = new Scheduling(db);
  const ctx = { clinicId, actorId };
  const read = () =>
    schedule.read(ctx, doctorId!, { date: '2099-01-05', days: 1 });
  const before = await read();
  await tx.$executeRaw`ALTER TABLE schedule_events ADD CONSTRAINT synthetic_failure CHECK(false) NOT VALID`;
  try {
    await assert.rejects(
      schedule.save(ctx, doctorId!, version, {
        week: {
          version,
          intervals: [{ weekday: 1, startMinute: 1, endMinute: 2 }],
        },
      }),
      /synthetic_failure/,
    );
    assert.deepEqual(await read(), before);
  } finally {
    await tx.$executeRaw`ALTER TABLE schedule_events DROP CONSTRAINT synthetic_failure`;
  }
});
