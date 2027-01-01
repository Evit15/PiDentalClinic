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
  assert.equal(process.env.APP_ENV, 'test');
  assert.ok(url.port && !url.search && !url.hash);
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
        start: { gt: new Date(Date.now() + 15 * 86400000) },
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
  const pending = await tx.appointment.findFirstOrThrow({
    where: { clinicId, status: 'PENDING', start: { gt: new Date() } },
  });
  const cancel = () =>
    api.change({ actorId, clinicId }, pending.id, 'CANCEL', {
      version: pending.version,
      submissionId: randomUUID(),
      reason: 'OTHER',
    });
  const receipts = await tx.appointmentReceipt.count();
  await assert.rejects(
    tx.appointmentEvent.updateMany({
      where: { appointmentId: pending.id },
      data: { action: 'INVALID' },
    }),
    /Immutable operational history/,
  );
  await assert.rejects(
    tx.appointmentEvent.deleteMany({ where: { appointmentId: pending.id } }),
    /Immutable operational history/,
  );
  await tx.$executeRaw`ALTER TABLE appointment_events ADD CONSTRAINT synthetic_failure CHECK(false) NOT VALID`;
  try {
    await assert.rejects(cancel(), /synthetic_failure/);
    assert.equal(await tx.appointmentReceipt.count(), receipts);
    assert.deepEqual(
      await tx.appointment.findUnique({ where: { id: pending.id } }),
      pending,
    );
    await assert.rejects(submit(), /synthetic_failure/);
    assert.deepEqual(await state(), before);
  } finally {
    await tx.$executeRaw`ALTER TABLE appointment_events DROP CONSTRAINT synthetic_failure`;
  }
  assert.deepEqual(await submit(), await submit());
  // Use a known walk-in fixture. The booking fixture may redirect to check-in.
  const guest = await tx.patient.findFirstOrThrow({
    where: { clinicId, fullName: 'Role race' },
  });
  const arrival = await api.arrival(
    { actorId, clinicId },
    { patientId: guest.id, submissionId: randomUUID() },
  );
  assert.ok('id' in arrival && arrival.id);
  const id = arrival.id;
  const assignment = { version: 1, doctorId, submissionId: randomUUID() };
  const assign = () =>
    api.operate({ actorId, clinicId }, id, 'assign', assignment);
  await tx.$executeRaw`ALTER TABLE walk_in_events ADD CONSTRAINT synthetic_failure CHECK(false) NOT VALID`;
  try {
    await assert.rejects(assign(), /synthetic_failure/);
    assert.equal(await tx.walkInEvent.count({ where: { arrivalId: id } }), 0);
    assert.equal(
      (await tx.walkInArrival.findUniqueOrThrow({ where: { id } })).version,
      1,
    );
  } finally {
    await tx.$executeRaw`ALTER TABLE walk_in_events DROP CONSTRAINT synthetic_failure`;
  }
  assert.deepEqual(await assign(), await assign());
  await assert.rejects(
    tx.walkInEvent.deleteMany({ where: { arrivalId: id } }),
    /Immutable operational history/,
  );
  await api.arrival(
    { actorId, clinicId },
    { submissionId: randomUUID(), reason: 'OTHER', version: 2 },
    id,
  );
});

test('clinical audit failure rolls back addition and direct nested edits fail', async (t) => {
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
  const e = await tx.encounter.findFirstOrThrow({
    where: { addenda: { some: {} } },
  });
  const where = { id: e.id };
  await assert.rejects(
    tx.encounter.update({ where, data: { findings: { deleteMany: {} } } }),
    /Protected/,
  );
  const { ClinicalService } =
    await import('../src/modules/clinical/service.js');
  const { Append } = await import('../src/modules/clinical/dto.js');
  const service = new ClinicalService(db);
  const context = { actorId: e.authorId, clinicId: e.clinicId };
  const membership = { id: e.doctorId };
  const role = await tx.assignment.findFirstOrThrow({
    where: { memberId: e.doctorId, role: 'DOCTOR', status: 'ACTIVE' },
  });
  try {
    for (const status of ['SUSPENDED', 'REVOKED'] as const) {
      await tx.membership.update({ where: membership, data: { status } });
      await assert.rejects(service.visit(context, e.id), { status: 403 });
    }
  } finally {
    await tx.membership.update({
      where: membership,
      data: { status: 'ACTIVE' },
    });
  }
  try {
    await tx.assignment.update({
      where: { id: role.id },
      data: { status: 'REVOKED', revokedAt: new Date(), revokedBy: e.authorId },
    });
    await assert.rejects(service.visit(context, e.id), { status: 403 });
  } finally {
    await tx.assignment.update({
      where: { id: role.id },
      data: { status: 'ACTIVE', revokedAt: null, revokedBy: null },
    });
  }
  await assert.rejects(
    tx.diagnosis.create({
      data: {
        encounterId: e.id,
        position: 10,
        description: 'Test',
        uncertain: false,
      },
    }),
    /Protected/,
  );
  await tx.$executeRaw`ALTER TABLE clinical_events ADD CONSTRAINT synthetic_clinical_failure CHECK(false) NOT VALID`;
  try {
    await assert.rejects(
      service.visit(
        context,
        e.id,
        Object.assign(new Append(), {
          version: e.version,
          confirm: true,
          sequence: 2,
          reason: 'Test',
          content: 'Test',
        }),
      ),
      /synthetic_clinical_failure/,
    );
    assert.equal(await tx.addendum.count({ where: { encounterId: e.id } }), 1);
  } finally {
    await tx.$executeRaw`ALTER TABLE clinical_events DROP CONSTRAINT synthetic_clinical_failure`;
  }
});
