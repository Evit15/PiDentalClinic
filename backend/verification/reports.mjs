// Historical replay in a disposable schema. Source types come from actual migrations.
// Only callers owning a fresh synthetic container may invoke this fixture.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import {
  activity,
  windows,
  doctors,
  trends,
} from '../dist/modules/reports/activity.js';
import { finance, services, debt } from '../dist/modules/reports/finance.js';

export async function verify(url, sql) {
  assert.equal(new URL(url).hostname, '127.0.0.1');
  await sql('CREATE SCHEMA reporting');
  for (const name of [
    'invoices',
    'invoice_items',
    'financial_entries',
    'appointments',
    'appointment_events',
    'encounters',
    'walk_in_arrivals',
    'patients',
    'users',
    'clinic_memberships',
    'dental_procedures',
  ]) {
    await sql('CREATE TABLE reporting.' + name + ' (LIKE public.' + name + ')');
    const columns = await sql(
      "SELECT attname FROM pg_attribute WHERE attrelid='reporting." +
        name +
        "'::regclass AND attnotnull AND attnum>0",
    );
    for (const { attname } of columns)
      await sql(
        'ALTER TABLE reporting.' +
          name +
          ' ALTER COLUMN "' +
          attname +
          '" DROP NOT NULL',
      );
  }
  await sql('SET search_path=reporting,public');
  for (const [table, name] of Object.entries({
    appointments: 'AppointmentStatus',
    encounters: 'ClinicalStatus',
    walk_in_arrivals: 'ArrivalStatus',
    dental_procedures: 'ProcedureStatus',
  })) {
    const [{ labels }] = await sql(
      `SELECT string_agg(quote_literal(x::text),',') labels FROM unnest(enum_range(null::public."${name}")) x`,
    );
    await sql(
      `CREATE TYPE reporting."${name}" AS ENUM (${labels}); ALTER TABLE reporting.${table} ALTER COLUMN status TYPE reporting."${name}" USING status::text::reporting."${name}"`,
    );
  }
  const tx = new PrismaClient({
    adapter: new PrismaPg(
      { connectionString: url, options: '-c search_path=reporting,public' },
      { schema: 'reporting' },
    ),
  });
  const [c, p, d, u, a, b, w, s, r, i, j, k] = Array.from({ length: 12 }, () =>
    randomUUID(),
  );
  const day = (n) => '2024-02-' + String(n).padStart(2, '0');
  const f = (n, m = n) => ({
    clinic: c,
    day: windows(day(n), day(m)).day,
    page: 1,
    weekly: false,
  });
  const read = (n, m) => finance(tx, c, f(n, m).day);
  try {
    await sql(`INSERT INTO patients(id,clinic_id,patient_code,created_at) VALUES('${p}','${c}','P1','2024-02-01 00:00+07');
 INSERT INTO invoices(id,clinic_id,patient_id,total,status,issued_at,cancelled_at)
 SELECT gen_random_uuid(),'${c}','${p}',v,st,dt::timestamptz,ct::timestamptz FROM (VALUES
 (2000000,'ISSUED','2024-02-01',null),(1500000,'ISSUED','2024-02-01',null),
 (800000,'CANCELLED','2024-01-01','2024-02-01'),(500000,'DRAFT',null,null),
 (500000,'ISSUED','2024-02-04',null),(1000000,'CANCELLED','2024-01-01','2024-02-04')) x(v,st,dt,ct)`);
    const A = await read(1);
    assert.deepEqual(
      [
        A.issued,
        A.cancelled,
        A.netInvoiced,
        A.invoiceCount,
        A.cancellationCount,
      ],
      ['3500000', '800000', '2700000', 2, 1],
    );
    assert.equal((await read(4)).netInvoiced, '-500000');
    await sql(`TRUNCATE invoices;
 INSERT INTO invoices(id,clinic_id,patient_id,total,status,issued_at) VALUES
 ('${i}','${c}','${p}',1000000,'ISSUED','2024-02-02'),
 ('${j}','${c}','${p}',500000,'ISSUED','2024-02-02'),
 ('${k}','${c}','${p}',2000000,'ISSUED','2024-02-02'),
 (gen_random_uuid(),'${c}','${p}',3000000,'DRAFT',null),
 (gen_random_uuid(),'${c}','${p}',4000000,'CANCELLED','2024-01-01');
 INSERT INTO financial_entries(id,clinic_id,patient_id,invoice_id,kind,amount,posted_at,method) VALUES
 (gen_random_uuid(),'${c}','${p}','${k}','PAYMENT',2000000,'2024-02-03','CARD'),
 (gen_random_uuid(),'${c}','${p}',null,'DEPOSIT',400000,'2024-02-03','CASH')`);
    const D = await read(1);
    assert.deepEqual(
      [D.outstanding, D.debtInvoices, D.debtPatients, D.available, D.empty],
      ['1500000', 2, 1, '400000', true],
    );
    assert.equal((await debt(tx, c, 1)).items[0].amount, '1500000');
    assert.equal((await read(3)).methods.length, 2);
    await sql(`INSERT INTO users(id,display_name) VALUES('${u}','Staff');
 INSERT INTO clinic_memberships(id,clinic_id,user_id) VALUES('${d}','${c}','${u}');
 INSERT INTO appointments(id,clinic_id,doctor_id,patient_id,status,start)
 SELECT gen_random_uuid(),'${c}','${d}','${p}',st::"AppointmentStatus",'2024-02-01 00:00+07' FROM unnest(ARRAY['PENDING','CANCELLED','NO_SHOW','COMPLETED','COMPLETED']) st;
 UPDATE appointments SET id='${a}' WHERE id=(SELECT id FROM appointments WHERE status='COMPLETED' LIMIT 1);
 INSERT INTO appointment_events(appointment_id,clinic_id,action,occurred_at)
 SELECT id,clinic_id,'APPOINTMENT_'||status::text,'2024-02-02' FROM appointments WHERE status in ('COMPLETED','CANCELLED');
 INSERT INTO walk_in_arrivals(id,clinic_id,doctor_id,patient_id,status,arrived_at,completed_at) VALUES
 ('${w}','${c}','${d}','${p}','COMPLETED','2024-02-01','2024-02-02 03:00Z');
 INSERT INTO encounters(id,clinic_id,patient_id,doctor_id,author_id,status,signed_at,appointment_id,arrival_id)
 SELECT gen_random_uuid(),clinic_id,patient_id,doctor_id,'${u}','SIGNED','2024-02-01',id,null FROM appointments WHERE status='COMPLETED';
 INSERT INTO encounters(id,clinic_id,patient_id,doctor_id,author_id,status,signed_at,arrival_id)
 VALUES('${b}','${c}','${p}','${d}','${u}','SIGNED','2024-02-01','${w}');
 INSERT INTO dental_procedures(id,clinic_id,encounter_id,service_id,author_id,status,completed_at,service_code_snapshot,service_name_snapshot)
 SELECT x,'${c}','${b}','${s}','${u}','COMPLETED','2024-02-01','OLD','Historic' FROM unnest(ARRAY['${r}'::uuid,gen_random_uuid()]) x;
 INSERT INTO invoice_items(clinic_id,invoice_id,service_id,procedure_id,service_code,service_name,source,quantity,gross,net) VALUES
 ('${c}','${k}','${s}','${r}','OLD','Historic','PROCEDURE',1,2100000,2000000),
 ('${c}','${j}','${s}',null,'OLD','Historic','MANUAL_SERVICE',2,500000,500000)`);
    const one = await activity(tx, c, day(1)),
      two = await activity(tx, c, day(2));
    assert.deepEqual(
      [
        one.appointments.scheduled,
        one.appointments.operational,
        one.arrivalCount,
        one.newPatients,
        one.signedAppointments,
        one.signedWalkIns,
        one.completedEvents,
      ],
      [5, 3, 1, 1, 2, 1, 0],
    );
    assert.deepEqual(
      [
        two.completedEvents,
        two.cancelledEvents,
        two.completedAppointments,
        two.completedWalkIns,
        two.uniquePatients,
        two.returningPatients,
      ],
      [2, 1, 2, 1, 1, 1],
    );
    assert.equal((await activity(tx, randomUUID(), day(1))).empty, true);
    const doc = (await doctors(tx, f(1, 2))).items[0];
    assert.deepEqual(
      [doc.visits, doc.procedures, doc.assigned, doc.served],
      [3, 2, 5, 1],
    );
    assert.equal(
      (await trends(tx, f(1, 2), 'clinic')).find((x) => x.metric === 'visits')
        .count,
      3,
    );
    const G = await read(1, 2),
      third = await read(3);
    assert.deepEqual(
      [
        (await read(1)).unbilled,
        G.gross,
        G.unbilled,
        third.PAYMENT,
        third.issued,
        third.gross,
      ],
      [2, '2100000', 1, '2000000', '0', '0'],
    );
    const item = (await services(tx, f(1, 2))).items[0];
    assert.deepEqual(
      [item.name, item.quantity, item.manual, item.lineNet, item.gross],
      ['Historic', '3', '2', '2500000', '2100000'],
    );
    await sql(`INSERT INTO financial_entries(id,clinic_id,patient_id,invoice_id,kind,amount,posted_at,original_id)
 SELECT gen_random_uuid(),clinic_id,patient_id,invoice_id,'PAYMENT_REVERSAL',amount,'2024-02-04',id FROM financial_entries WHERE invoice_id='${k}' AND kind='PAYMENT';
 UPDATE invoices SET status='CANCELLED',cancelled_at='2024-02-04' WHERE id='${k}';
 INSERT INTO invoice_items(clinic_id,invoice_id,service_id,procedure_id,service_code,service_name,source,quantity,gross,net)
 VALUES ('${c}','${i}','${s}','${r}','OLD','Historic','PROCEDURE',1,1000000,1000000);
 UPDATE invoices SET replacement_for='${k}',issued_at='2024-02-05' WHERE id='${i}'`);
    assert.equal((await read(1, 3)).gross, '2100000');
    assert.equal((await read(1, 4)).gross, '0');
    assert.equal((await read(1, 5)).gross, '1000000');
    const other = randomUUID(),
      actor = randomUUID();
    await sql(`INSERT INTO users(id,display_name) VALUES('${actor}','Second');
    INSERT INTO clinic_memberships(id,clinic_id,user_id) VALUES('${other}','${c}','${actor}');
    UPDATE appointments SET doctor_id='${other}' WHERE id='${a}'`);
    const assigned = (await doctors(tx, { ...f(1, 2), doctor: other }))
      .items[0];
    assert.deepEqual(
      [assigned.assigned, assigned.procedures, assigned.visits],
      [1, 0, 0],
    );
    assert.equal((await activity(tx, c, day(1), day(2), d)).procedures, 2);
    assert.equal((await activity(tx, c, day(1), day(2), other)).procedures, 0);
    await sql(`INSERT INTO patients(id,clinic_id,patient_code) SELECT gen_random_uuid(),'${c}','Z'||lpad(n::text,3,'0') FROM generate_series(1,26)n;
    INSERT INTO invoices(id,patient_id,clinic_id,status,total,issued_at) SELECT gen_random_uuid(),id,clinic_id,'ISSUED',10,'2024-02-01' FROM patients WHERE patient_code LIKE 'Z%'`);
    const page1 = await debt(tx, c, 1),
      page2 = await debt(tx, c, 2);
    assert.equal(page1.more, true);
    assert.equal(page2.more, false);
    assert.equal(
      new Set([...page1.items, ...page2.items].map((row) => row.code)).size,
      27,
    );
    await sql(`INSERT INTO appointments(id,clinic_id,doctor_id,patient_id,status,start)
 SELECT gen_random_uuid(),'${c}','${d}','${p}','CONFIRMED','2024-03-01'::date+n*interval '1 hour' FROM generate_series(1,10000)n;
 CREATE INDEX ON appointments(clinic_id,start,id); ANALYZE appointments`);
    const trendPlan = (
      await sql(
        `EXPLAIN (ANALYZE,FORMAT JSON) SELECT date_trunc('week',start AT TIME ZONE 'Asia/Ho_Chi_Minh'),count(*) FROM appointments WHERE clinic_id='${c}' AND start>='2024-03-01' AND start<'2024-09-01' GROUP BY 1 ORDER BY 1`,
      )
    )[0]['QUERY PLAN'][0];
    console.log(
      'Weekly trend ms',
      trendPlan['Execution Time'],
      JSON.stringify(trendPlan.Plan).match(/"Node Type":"[^"]+"/g),
    );
    const plan = (
      await sql(
        `EXPLAIN (ANALYZE,FORMAT JSON) SELECT status,count(*) FROM appointments WHERE clinic_id='${c}' AND start>='2024-04-01' AND start<'2024-04-02' GROUP BY status`,
      )
    )[0]['QUERY PLAN'][0];
    console.log(
      'PASS report fixtures A/D/E/F/G, operational attribution. Plan 10005 rows ms',
      plan['Execution Time'],
      JSON.stringify(plan.Plan).match(/"Node Type":"[^"]+"/g),
    );
  } finally {
    await tx.$disconnect();
    await sql('RESET search_path');
  }
}
