import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Database } from '../src/database/database.js';
import {
  Appointments,
  BookingClock,
} from '../src/modules/appointments/service.js';
import { PatientAccessService } from '../src/modules/patient-access/service.js';
test('appointment audit failure rolls back code, replay and reservation', async (t) => {
  const url = new URL(process.env.TEST_DATABASE_URL!);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.pathname, '/auth_test');
  assert.equal(url.search, '');
  assert.equal(process.env.NODE_ENV, 'test');
  const db = new Database(url.href);
  t.after(() => db.onApplicationShutdown());
  const tx = db.client!;
  const { clinicId, actorId, doctorId, patientId, start } =
    await tx.appointment.findFirstOrThrow({
      where: {
        source: 'STAFF_ASSISTED',
        doctor: { user: { displayName: 'doctor' } },
      },
      orderBy: { start: 'asc' },
    });
  const service = await tx.service.findFirstOrThrow({
    where: { clinicId, name: 'Mobile Booking' },
  });
  const api = new Appointments(
    db,
    new PatientAccessService(db),
    new BookingClock(),
  );
  const body = {
    patientId,
    doctorId,
    serviceId: service.id,
    serviceVersion: service.version,
    submissionId: randomUUID(),
    start: new Date(+start + 6 * 60 * 60 * 1000).toISOString(),
  };
  const submit = () => api.reserve({ actorId, clinicId }, body);
  const state = async () => [
    await tx.appointment.count(),
    await tx.appointmentEvent.count(),
    (await tx.clinic.findUniqueOrThrow({ where: { id: clinicId } }))
      .appointmentSequence,
  ];
  const before = await state();
  await tx.$executeRaw`ALTER TABLE appointment_events ADD CONSTRAINT synthetic_failure CHECK(false) NOT VALID`;
  try {
    await assert.rejects(submit(), /synthetic_failure/);
    assert.deepEqual(await state(), before);
  } finally {
    await tx.$executeRaw`ALTER TABLE appointment_events DROP CONSTRAINT synthetic_failure`;
  }
  assert.deepEqual(await submit(), await submit());
});
