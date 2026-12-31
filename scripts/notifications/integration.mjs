import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Database } from "../../backend/dist/database/database.js";
import { NotificationController } from "../../backend/dist/modules/notifications/controller.js";
import { processBatch } from "../../backend/dist/modules/notifications/worker.js";

const { POSTGRES_PASSWORD: password, NOTICE_PORT: port } = process.env;
assert.match(port, /^\d+$/);
assert.match(password, /^[a-f0-9]{48}$/);
const db = new Database(
  `postgresql://postgres:${password}@127.0.0.1:${port}/notice_test`,
);
const client = db.client;
const api = new NotificationController(db);
try {
  const { userId, clinicId } = await client.patientAccess.findFirstOrThrow();
  const doctor = {
    user: { id: (await client.membership.findFirstOrThrow()).userId },
  };
  const patient = { user: { id: userId } };
  const device = { installation: randomUUID(), token: randomUUID() };
  await Promise.all([
    api.register(patient, device),
    api.register(doctor, device),
  ]);
  assert.equal(await client.pushDevice.count(), 1);
  await api.register(patient, device);
  await api.remove(doctor, device);
  assert.equal((await client.pushDevice.findFirstOrThrow()).userId, userId);
  await api.update(patient, {
    category: "reminders",
    offsets: [],
    enabled: true,
  });
  let time = Date.parse("2035-01-02T00:00:00Z");
  const clock = () => new Date(time);
  const sent = [];
  const provider = {
    async send(token, id, kind) {
      assert.equal(token, device.token);
      assert.equal(kind, "reminder");
      sent.push(id);
      return sent.length === 1 ? "temporary" : "accepted";
    },
  };
  const batch = () => processBatch(client, clock, provider);
  await Promise.all([batch(), batch()]);
  assert.equal(sent.length, 1);
  assert.equal((await api.unread(patient, { clinicId })).unread, 1);
  assert.equal(
    (await api.unread(patient, { clinicId: randomUUID() })).unread,
    0,
  );
  await assert.rejects(api.read(doctor, sent[0], {}));
  await assert.rejects(api.destination(doctor, sent[0], {}));
  assert.equal(
    (await api.destination(patient, sent[0], {})).audience,
    "personal",
  );
  await Promise.all([
    api.read(patient, sent[0], {}),
    api.read(patient, sent[0], {}),
  ]);
  assert.equal((await api.list(patient, {})).unread, 0);
  await client.pushDelivery.updateMany({
    data: { state: "leased", lease: randomUUID() },
  });
  time += 31000;
  await Promise.all([batch(), batch()]);
  assert.deepEqual(sent, [sent[0], sent[0]]);
  assert.equal(
    (await client.pushDelivery.findFirstOrThrow()).state,
    "accepted",
  );
  await client.pushDelivery.updateMany({
    data: { state: "leased", attempts: 5, lease: randomUUID(), due: clock() },
  });
  assert.equal((await batch()).failed, 1);
  assert.equal(sent.length, 2);
  await api.update(patient, {
    category: "reminders",
    offsets: [120],
    enabled: true,
  });
  time = Date.parse("2035-01-02T22:00:00Z");
  await processBatch(client, clock, {
    async send() {
      return "invalid";
    },
  });
  assert.equal(await client.pushDevice.count(), 0);
  assert.equal((await api.all(patient, {})).count, 1);
  await api.register(patient, device);
  const refreshed = { ...device, token: randomUUID() };
  await api.register(patient, refreshed);
  assert.equal(
    (await client.pushDevice.findFirstOrThrow()).token,
    refreshed.token,
  );
  assert.equal(await client.pushDevice.count(), 1);
  await api.update(patient, {
    category: "reminders",
    offsets: [60],
    enabled: false,
  });
  time += 3600000;
  assert.equal((await batch()).created, 1);
  assert.equal(await client.pushDelivery.count(), 0);
  assert.equal(sent.length, 2);
  assert.equal((await api.unread(patient, {})).unread, 1);
  const appointment = await client.appointment.findFirstOrThrow();
  await client.notification.createMany({
    data: Array.from({ length: 21 }, () => ({
      userId,
      clinicId,
      appointmentId: appointment.id,
      kind: "confirmed",
      eventKey: randomUUID(),
      createdAt: clock(),
    })),
  });
  // Only a current version is deliverable. The other 20 rows are stale.
  const current = await client.notification.findFirstOrThrow({
    where: { kind: "confirmed" },
  });
  await client.notification.update({
    where: { id: current.id },
    data: { eventKey: `confirmed/${appointment.id}/${appointment.version}` },
  });
  let calls = 0;
  const stalled = {
    send() {
      calls++;
      return new Promise(() => {});
    },
  };
  const outcomes = await Promise.all([
    processBatch(client, clock, stalled),
    processBatch(client, clock, stalled),
  ]);
  assert.equal(calls, 1);
  assert.equal(outcomes[0].pending + outcomes[1].pending, 1);
  assert.equal(outcomes[0].suppressed + outcomes[1].suppressed, 20);
  const first = await api.list(patient, {});
  const second = await api.list(patient, { before: first.next });
  assert.equal(first.items.length, 20);
  assert.equal(second.next, null);
  assert.equal(
    new Set([...first.items, ...second.items].map((n) => n.id)).size,
    24,
  );
  await assert.rejects(api.list(doctor, { before: first.next }));
  await assert.rejects(
    api.list(patient, { before: first.next, clinicId: randomUUID() }),
  );
  await client.patientAccess.updateMany({
    where: { userId },
    data: {
      status: "REVOKED",
      revokedAt: clock(),
      revokedBy: doctor.user.id,
      reason: "test",
    },
  });
  await assert.rejects(api.destination(patient, sent[0], {}));
  time += 31000;
  assert.equal((await processBatch(client, clock, stalled)).suppressed, 1);
  assert.equal(calls, 1);
  assert.equal((await api.all(patient, {})).count, 22);
  await api.remove(patient, refreshed);
  assert.equal(await client.pushDevice.count(), 0);
  console.log(
    "PASS synthetic registration, audience, ownership, read state, concurrent reminders, delivery retry and invalidation",
  );
} finally {
  await db.onApplicationShutdown();
}
