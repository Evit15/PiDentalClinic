// Executed after the synthetic user and clinic fixtures on disposable PostgreSQL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Database } from '../src/database/database.js';
import { PatientAccessService } from '../src/modules/patient-access/service.js';

test('a database grant failure rolls back request, PII clearing and events', async (t) => {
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
  const api = new PatientAccessService(db);
  const active = await tx.patientAccess.findFirstOrThrow({
    where: { status: 'ACTIVE' },
  });
  await api.requirePatientAccess(
    active.userId,
    active.clinicId,
    active.patientId,
    'READ_PROFILE',
  );
  await assert.rejects(
    api.requirePatientAccess(
      active.userId,
      active.clinicId,
      active.patientId,
      'BOOK',
    ),
    { status: 403 },
  );
  const user = await tx.user.findFirstOrThrow({
    where: { email: 'doctor@example.test' },
  });
  const reviewer = await tx.user.findFirstOrThrow({
    where: { email: 'admin@example.test' },
  });
  const patient = await tx.patient.findFirstOrThrow({
    where: { fullName: 'Synthetic Link' },
  });
  const r = await api.submit(user.id, {
    clinicCode: 'primary',
    fullName: patient.fullName,
    birthDate: '2000-01-01',
    phone: '0900000001',
    relationship: 'SELF',
    acknowledged: true,
  });
  // Only this synthetic request can violate the injected constraint.
  assert.match(r.id, /^[a-f0-9-]{36}$/);
  await tx.$executeRawUnsafe(
    "ALTER TABLE patient_grants ADD CONSTRAINT synthetic_failure CHECK (request_id <> '" +
      r.id +
      "'::uuid)",
  );
  await assert.rejects(
    api.decide(
      reviewer.id,
      r.id,
      {
        patientId: patient.id,
        relationship: 'SELF',
        identity: 'VERIFIED',
        method: 'IN_PERSON',
        basis: 'IDENTITY',
        relationshipCheck: 'VERIFIED',
        patientMatch: 'VERIFIED',
        consent: 'NOT_APPLICABLE',
        authority: 'NOT_APPLICABLE',
      },
      patient.clinicId,
    ),
    /synthetic_failure/,
  );
  const saved = await tx.patientLinkRequest.findUniqueOrThrow({
    where: { id: r.id },
    include: { access: true, events: true },
  });
  assert.equal(saved.status, 'PENDING');
  assert.equal(saved.fullName, patient.fullName);
  assert.equal(saved.access, null);
  assert.deepEqual(
    saved.events.map((e) => e.action),
    ['PATIENT_LINK_REQUEST_CREATED'],
  );
  await api.decide(user.id, r.id, 'cancel');
});
