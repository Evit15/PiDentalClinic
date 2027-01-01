// Always create a disposable instance. No external connection settings accepted.
import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { randomUUID as uuid } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { Database } from '../dist/database/database.js';
import { BillingService } from '../dist/modules/billing/service.js';
import { PaymentsController } from '../dist/modules/billing/payments.js';
const password = uuid();
const docker = (...args) =>
  execFileSync('docker', args, {
    encoding: 'utf8',
    env: { ...process.env, POSTGRES_PASSWORD: password },
  }).trim();
const cid = docker(
  'run',
  '--rm',
  '-d',
  '-e',
  'POSTGRES_PASSWORD',
  '-p',
  '127.0.0.1::5432',
  'postgres:18-alpine',
);
let db, client;
try {
  const port = docker('port', cid, '5432/tcp').split(':')[1];
  const url =
    'postgresql://postgres:' + password + '@127.0.0.1:' + port + '/postgres';
  for (let i = 0; i < 60; i++) {
    try {
      client = new pg.Client({ connectionString: url });
      await client.connect();
      break;
    } catch {
      if (i === 59) throw Error('Postgres startup');
      await delay(250);
    }
  }
  const sql = async (s) => (await client.query(s)).rows;
  assert.equal((await sql("SELECT current_setting('server_version_num')::int / 10000 AS major"))[0].major, 18);
  const folder = 'prisma/migrations/';
  const files = readdirSync(folder)
    .filter((x) => /^\d/.test(x))
    .sort();
  const migration = (name) =>
    readFileSync(folder + name + '/migration.sql', 'utf8');
  const last = files.indexOf('20261231110000_payments');
  assert.equal(files[last - 1], '20261231090000_internal_invoices');
  for (const name of files.slice(0, last)) await sql(migration(name));
  db = new Database(url);
  const t = db.client;
  const { id: clinicId } = await t.clinic.create({
    select: { id: true },
    data: { code: 'TEST', name: 'Test' },
  });
  async function account(role) {
    const { id: actorId } = await t.user.create({
      data: { email: uuid() + '@example.test' },
    });
    const { id: memberId } = await t.membership.create({
      data: { clinicId, userId: actorId },
    });
    await t.assignment.create({
      data: { clinicId, memberId, role, grantedBy: actorId },
    });
    return { clinic: { clinicId, actorId }, memberId };
  }
  const admin = await account('ADMIN'),
    desk = await account('RECEPTIONIST');
  const common = {
    clinicId,
    createdBy: admin.clinic.actorId,
    updatedBy: admin.clinic.actorId,
  };
  const patient = async (n) =>
    (
      await t.patient.create({
        data: {
          ...common,
          patientCode: 'BN00000' + n,
          fullName: 'Test',
          searchName: 'test',
        },
      })
    ).id;
  const p = await patient(1),
    other = await patient(2);
  const service = { ...common, name: 'Test', searchName: 'test' };
  const { id: categoryId } = await t.serviceCategory.create({ data: service });
  const { id: serviceId } = await t.service.create({
    data: {
      ...service,
      categoryId,
      serviceCode: 'DV000001',
      currentPrice: 2000000n,
    },
  });
  const billing = new BillingService(db),
    api = new PaymentsController(billing);
  const command = (kind, row, fields = {}) =>
    billing.command(admin.clinic, {
      kind,
      requestId: uuid(),
      ...(row ? { invoiceId: row.id, version: row.version } : { patientId: p }),
      ...fields,
    });
  const draft = () => command('CREATE');
  const issue = async (row, free = false) => {
    row = await command('MANUAL_SERVICE', row, {
      serviceId,
      quantity: 1,
      confirmed: true,
    });
    if (free)
      row = await command('DISCOUNT', row, {
        discountKind: 'BPS',
        value: '10000',
        reason: 'Test',
      });
    return command('ISSUE', row, { confirmed: true });
  };
  const invoice = async () => issue(await draft());
  const cancel = (row) =>
    command('CANCEL', row, { confirmed: true, reason: 'Test' });
  const a = await invoice(),
    b = await invoice(),
    zero = await issue(await draft(), true),
    pending = await draft();
  const closed = await cancel(await draft());
  const replacement = await issue(await command('REPLACE', closed));
  const snapshot = () =>
    t.invoice.findMany({
      orderBy: { id: 'asc' },
      include: { items: true, events: true },
    });
  const prior = await snapshot();
  await sql(migration(files[last]));
  assert.deepEqual(await snapshot(), prior);
  console.log('PASS populated upgrade and unchanged snapshots');
  const summary = (row, who = desk) =>
    api.summary(who, p, { invoiceId: row?.id });
  const post = (
    op,
    n,
    row,
    src,
    fields = {},
    who = op.includes('_') ? admin : desk,
    id = p,
  ) =>
    api[op](who, id, {
      requestId: uuid(),
      amount: String(n),
      ...(row ? { invoiceId: row.id } : {}),
      ...(src ? { originalId: src.id } : {}),
      ...(['payment', 'deposit'].includes(op) || op.endsWith('_refund')
        ? { method: 'CASH' }
        : {}),
      ...(op.includes('_') ? { reason: 'Test' } : {}),
      ...fields,
    });
  const pay = (row, n = 2000000) => post('payment', n, row);
  const deposit = (n) => post('deposit', n);
  const allocate = (row, src, n) => post('allocation', n, row, src);
  const adjust = (op, src, n) => post(op, n, null, src);
  const denied = (promise, status = 409) =>
    assert.rejects(promise, (e) => e.getStatus?.() === status);
  const verify = async (row, due, credit) => {
    const s = await summary(row);
    assert.equal(s.invoice.outstanding, String(due));
    assert.equal(
      s.invoice.status,
      !due
        ? 'PAID'
        : due === Number(s.invoice.total)
          ? 'UNPAID'
          : 'PARTIALLY_PAID',
    );
    if (credit !== undefined) assert.equal(s.deposit, String(credit));
  };
  await verify(zero, 0, 0);
  for (const row of [pending, closed]) {
    assert.equal((await summary(row)).invoice, null);
    await denied(pay(row));
  }
  for (const role of ['DOCTOR', 'PATIENT', 'ASSISTANT'])
    await denied(summary(a, await account(role)), 403);
  await denied(api.audit(desk, p, {}), 403);
  await verify(a, 2000000);
  const partial = await pay(a, 500000);
  await verify(a, 1500000);
  const rest = await pay(a, 1500000);
  await verify(a, 0);
  await denied(pay(a, 1));
  await denied(cancel(a));
  await denied(post('payment_refund', 1, null, rest, {}, desk), 403);
  await denied(post('payment_reversal', 1500000, null, rest, {}, desk), 403);
  await adjust('payment_refund', rest, 400000);
  await verify(a, 400000);
  await denied(adjust('payment_refund', rest, 1100001));
  await denied(adjust('payment_reversal', rest, 1500000));
  await adjust('payment_refund', rest, 1100000);
  await adjust('payment_reversal', partial, 500000);
  await cancel(a);
  const fresh = await issue(
    await command('REPLACE', await billing.detail(admin.clinic, a.id)),
  );
  await verify(fresh, 2000000);
  assert.equal((await api.history(desk, p, { invoiceId: a.id })).length, 5);
  const d = await deposit(800000);
  const template = await t.financialEntry.findUniqueOrThrow({
    where: { id: d.id },
  });
  const direct = (changes) =>
    t.financialEntry.create({
      data: { ...template, id: uuid(), requestId: uuid(), ...changes },
    });
  for (const changes of [
    { amount: 0n },
    { amount: -1n },
    { clinicId: uuid() },
    { patientId: other, invoiceId: b.id, kind: 'PAYMENT' },
    { invoiceId: b.id, kind: 'PAYMENT', amount: 2000001n },
    {
      kind: 'ALLOCATION',
      invoiceId: b.id,
      method: null,
      originalId: d.id,
      amount: 800001n,
    },
  ]) {
    await assert.rejects(direct(changes));
  }
  const rollbackKey = uuid();
  await assert.rejects(
    t.$transaction(async (tx) => {
      await tx.financialEntry.create({
        data: { ...template, id: uuid(), requestId: rollbackKey },
      });
      throw Error('rollback');
    }),
    /rollback/,
  );
  assert.equal(
    await t.financialEntry.count({ where: { requestId: rollbackKey } }),
    0,
  );
  const external = async () =>
    (
      await sql(
        "SELECT sum(CASE WHEN kind in ('PAYMENT','DEPOSIT') THEN amount WHEN kind in ('PAYMENT_REFUND','DEPOSIT_REFUND') THEN -amount ELSE 0 END)::text n FROM financial_entries",
      )
    )[0].n;
  const net = await external();

  await verify(b, 2000000, 800000);
  await denied(post('allocation', 1, b, d, {}, desk, other), 404);
  const alloc = await allocate(b, d, 300000);
  await verify(b, 1700000, 500000);
  assert.equal(await external(), net);
  await denied(cancel(b));
  await denied(adjust('deposit_reversal', d, 800000));
  await denied(adjust('payment_refund', alloc, 1));
  await adjust('allocation_reversal', alloc, 300000);
  await verify(b, 2000000, 800000);
  await allocate(b, d, 300000);
  await adjust('deposit_refund', d, 200000);
  await verify(b, 1700000, 300000);
  assert.equal(BigInt(await external()), BigInt(net) - 200000n);
  await pay(b, 500000);
  await verify(b, 1200000, 300000);
  await pay(b, 200000);
  await pay(fresh, 1500000);
  await cancel(replacement);
  await deposit(100000);
  const h = await summary(b);
  assert.deepEqual(
    [h.count, h.outstanding, h.deposit],
    [2, '1500000', '400000'],
  );
  const history = await api.history(desk, p, {});
  assert(
    !history.some(
      (e) =>
        'actorId' in e || 'snapshot' in e || 'reason' in e || 'patient' in e,
    ),
  );
  assert(
    (await api.audit(admin, p, {})).every(
      (e) => e.snapshot.before && e.snapshot.after,
    ),
  );
  console.log(
    'PASS financial fixtures, authorization, compensation and replacement',
  );
  const race = async (...jobs) => {
    const outcomes = await Promise.allSettled(jobs);
    assert.deepEqual(
      outcomes
        .map((x) => (x.status === 'fulfilled' ? 201 : x.reason.getStatus?.()))
        .sort(),
      [201, 409],
    );
    return outcomes.find((x) => x.status === 'fulfilled').value;
  };
  const mixed = await account('DOCTOR');
  await t.assignment.create({
    data: {
      clinicId,
      memberId: mixed.memberId,
      role: 'RECEPTIONIST',
      grantedBy: admin.clinic.actorId,
    },
  });
  assert.deepEqual(await summary(b, mixed), h);
  await denied(api.audit(mixed, p, {}), 403);
  await denied(
    api.summary({ clinic: { ...admin.clinic, clinicId: uuid() } }, p, {}),
    403,
  );
  const correction = await deposit(3);
  await adjust('deposit_reversal', correction, 3);
  await denied(adjust('deposit_reversal', correction, 3));
  const x = await invoice(),
    y = await invoice();
  const winner = await race(pay(x), pay(x));
  await verify(x, 0);
  await race(
    adjust('payment_refund', winner, 1500000),
    adjust('payment_refund', winner, 1500000),
  );
  await verify(x, 1500000);
  const credit = await deposit(2000000);
  await race(pay(y), allocate(y, credit, 2000000));
  await verify(y, 0);
  const z = await invoice(),
    source = await deposit(100);
  const used = await race(allocate(z, source, 100), allocate(x, source, 100));
  await race(
    adjust('allocation_reversal', used, 100),
    adjust('allocation_reversal', used, 100),
  );
  await verify(x, 1500000);
  await verify(z, 2000000);
  for (const kind of ['deposit_refund', 'deposit_reversal']) {
    const funds = await deposit(100);
    await race(allocate(z, funds, 100), adjust(kind, funds, 100));
  }
  const retry = { requestId: uuid() };
  const repeat = () => post('deposit', 50, null, null, retry);
  const pair = await Promise.all([repeat(), repeat()]);
  assert.deepEqual(pair[0], pair[1]);
  await denied(post('deposit', 51, null, null, retry));
  const key = { requestId: uuid() };
  await race(...[101, 102].map((n) => post('deposit', n, null, null, key)));
  const numbers = await Promise.all(
    Array.from({ length: 8 }, () => deposit(1)),
  );
  assert.equal(new Set(numbers.map((v) => v.number)).size, 8);
  for (const mode of ['payment', 'allocation']) {
    const row = await invoice(),
      funds = await deposit(1);
    await race(
      mode === 'payment' ? pay(row) : allocate(row, funds, 1),
      cancel(row),
    );
  }
  const w = await invoice(),
    cash = await pay(w);
  const results = await Promise.allSettled([
    adjust('payment_reversal', cash, 2000000),
    cancel(w),
  ]);
  assert.equal(results[0].status, 'fulfilled');
  if (results[1].status === 'rejected')
    assert.equal(results[1].reason.getStatus(), 409);
  assert.equal(
    (
      await sql(
        "SELECT count(*) n FROM invoices WHERE payment_settled(id) NOT BETWEEN 0 AND total OR (status<>'ISSUED' AND payment_settled(id)<>0)",
      )
    )[0].n,
    '0',
  );
  assert.equal(
    (
      await sql(
        "SELECT count(*) n FROM financial_entries WHERE payment_remaining(id)<0 OR audit->'after' IS NULL OR number !~ '^PAY-[0-9]{4}-[0-9]{6}$'",
      )
    )[0].n,
    '0',
  );
  assert.equal(
    await t.financialEntry.count({ where: { requestId: retry.requestId } }),
    1,
  );
  // Real v0.16 postings. Compare deltas against the populated ledger.
  const { finance } = await import('../dist/modules/reports/finance.js');
  const read = () =>
    finance(t, clinicId, {
      gte: new Date('2000-01-01Z'),
      lt: new Date('2100-01-01Z'),
    });
  const freshInvoice = await invoice();
  const start = await read();
  await pay(freshInvoice, 1000000);
  const advance = await deposit(800000);
  await allocate(freshInvoice, advance, 200000);
  const part = await allocate(freshInvoice, advance, 100000);
  await adjust('allocation_reversal', part, 100000);
  const mid = await read();
  const delta = (a, b, k) => BigInt(b[k]) - BigInt(a[k]);
  assert.equal(delta(start, mid, 'available'), 600000n);
  assert.equal(delta(start, mid, 'receipts'), 1800000n);
  assert.equal(delta(start, mid, 'refunds'), 0n);
  const nextInvoice = await invoice();
  const receipt = await pay(nextInvoice, 1200000);
  const wrong = await pay(nextInvoice, 300000);
  const unused = await deposit(500000);
  await adjust('payment_refund', receipt, 200000);
  await adjust('deposit_refund', unused, 100000);
  await adjust('payment_reversal', wrong, 300000);
  const after = await read();
  for (const [key, n] of Object.entries({
    receipts: 2000000,
    refunds: 300000,
    correctionEffect: -300000,
    netReceipts: 1400000,
  }))
    assert.equal(delta(mid, after, key), BigInt(n));
  await t.$transaction(
    async (tx) => {
      const snapshot = await finance(tx, clinicId, {
        gte: new Date('2000-01-01Z'),
        lt: new Date('2100-01-01Z'),
      });
      await deposit(17);
      const stable = await finance(tx, clinicId, {
        gte: new Date('2000-01-01Z'),
        lt: new Date('2100-01-01Z'),
      });
      assert.deepEqual(stable, snapshot);
    },
    { isolationLevel: 'RepeatableRead' },
  );
  console.log('PASS report B/C and concurrent snapshot');
  await (await import('./reports.mjs')).verify(url, sql);
  for (const status of ['SUSPENDED', 'REVOKED']) {
    await t.membership.update({
      where: { id: desk.memberId },
      data: { status },
    });
    await denied(repeat(), 403);
  }
  for (const statement of [
    'DELETE FROM financial_entries',
    'UPDATE financial_entries SET amount=10',
    "UPDATE financial_entries SET audit='{}'",
  ])
    await assert.rejects(sql(statement), /IMMUTABLE_ENTRY/);
  await sql(migration('20261231150000_notifications'));
  const oldTables = await sql(
    "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
  );
  const digestTables = async () => {
    const result = [];
    for (const { tablename } of oldTables)
      result.push(
        await sql(
          `SELECT count(*),md5(string_agg(h,'' order by h)) FROM (SELECT md5(to_jsonb(r)::text) h FROM "${tablename}" r) z`,
        ),
      );
    return result;
  };
  const before = await digestTables();
  await sql(migration('20261231193000_staff_identity'));
  assert.deepEqual(await digestTables(), before);
  console.log(
    'PASS identity migration preserves populated financial and report fixtures',
  );
  console.log(
    'PASS concurrent commands, replay after revocation, SQL immutability and balances',
  );
} finally {
  await db?.onApplicationShutdown();
  await client?.end();
  docker('stop', cid);
}
