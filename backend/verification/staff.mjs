// Always create a disposable instance. No external connection settings accepted.
import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { randomUUID as uuid } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { Database } from '../dist/database/database.js';
let started = performance.now();
function metric(name) {
  const now = performance.now();
  console.log('METRIC', name, Math.round(now - started));
  started = now;
}
assert([undefined,'test'].includes(process.env.APP_ENV));
process.env.APP_ENV='test';
const password = uuid();
const docker = (...args) =>
  execFileSync('docker', args, {
    encoding: 'utf8',
    env: { ...process.env, POSTGRES_PASSWORD: password },
  }).trim();
const cid = docker(
  'run',
  '--rm',
  ...(process.env.WEB_RUN
    ? ['--label', 'pidental.web=' + process.env.WEB_RUN]
    : []),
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
  assert.equal(files.at(-1), '20261231193000_staff_identity');
  for (const name of files.slice(0, -1)) {
    if (name.endsWith('_notifications'))
      await sql(readFileSync('../scripts/notifications/fixture.sql', 'utf8'));
    await sql(migration(name));
  }
  db = new Database(url);
  const t = db.client;
  const uid = uuid(),
    projectId = 'demo-pidental-test',
    email = uuid() + '@example.test';
  const grant = await t.patientAccess.findFirstOrThrow();
  const patient = await t.user.findUniqueOrThrow({
    where: { id: grant.userId },
  });
  await t.firebaseIdentity.create({
    data: { uid, projectId, userId: patient.id },
  });
  await t.pushDevice.create({
    data: { userId: patient.id, installation: uuid(), token: uuid() },
  });
  await sql("select notice_remind('2035-01-02 00:00Z',20)");
  const history = async () => [
    await t.patientAccess.findMany(),
    await t.pushDevice.findMany(),
    await t.notification.findMany(),
    await t.patientLinkRequest.findMany(),
    await t.appointment.findMany(),
  ];
  const original = await history();
  assert(original.every((group) => group.length > 0));
  await sql(migration(files.at(-1)));
  await (await import('./staff-integrity.mjs')).staffIntegrity(sql);
  execFileSync(
    'node_modules/.bin/prisma',
    [
      'migrate',
      'diff',
      '--from-config-datasource',
      '--to-schema',
      'prisma/schema.prisma',
      '--exit-code',
    ],
    { env: { ...process.env, APP_ENV:'test', NODE_ENV:'test', MIGRATION_DATABASE_URL: url }, stdio: 'pipe' },
  );
  assert.deepEqual(await history(), original);
  const [integrity] = await sql(
    `select (select count(*) from pg_constraint where not convalidated and connamespace='public'::regnamespace) invalid, (select count(*) from pg_index where not indisvalid) broken,(select count(*) from pg_trigger where tgname='security_events_immutable' and tgenabled='O') audit`,
  );
  assert.deepEqual(integrity, { invalid: '0', broken: '0', audit: '1' });
  assert.deepEqual(
    await t.user.findUnique({ where: { id: patient.id } }),
    patient,
  );
  assert.equal(
    (await t.firebaseIdentity.findUnique({ where: { userId: patient.id } }))
      .uid,
    uid,
  );
  const { firstAdmin } = await import('../dist/modules/staff/invite.js');
  const { hashPassword, opaque, factor } =
    await import('../dist/modules/staff/security.js');
  const { Secret } = await import('otpauth');
  const { Test } = await import('@nestjs/testing');
  const { AppModule } = await import('../dist/app.module.js');
  const { FirebaseVerifier } = await import('../dist/modules/auth/firebase.js');
  const { configureHttp } = await import('../dist/common/http.js');
  const initial = opaque(),
    hash = await hashPassword(initial),
    admin = uuid(),
    doctor = uuid();
  const bootstrap = () =>
    t.$transaction((tx) =>
      firstAdmin(tx, 'primary', 'Test', 'operator', 'Test', hash),
    );
  assert.equal(
    (await Promise.allSettled([bootstrap(), bootstrap()])).filter(
      (x) => x.status === 'fulfilled',
    ).length,
    1,
  );
  await assert.rejects(bootstrap());
  process.env.NODE_ENV = 'test';
  process.env.STAFF_ORIGIN = 'http://127.0.0.1:5173';
  process.env.STAFF_TOTP_KEY =
    uuid().replaceAll('-', '') + uuid().replaceAll('-', '');
  // Only this disposable loopback server holds the synthetic login.
  await sql(`DO $$ DECLARE secret text := gen_random_uuid()::text;
    BEGIN
      EXECUTE format('CREATE ROLE pidental_runtime LOGIN NOINHERIT PASSWORD %L', secret);
      PERFORM set_config('fixture.runtime', secret, false);
    END $$`);
  const runtime = new URL(url);
  runtime.username = 'pidental_runtime';
  runtime.password = (await sql("SELECT current_setting('fixture.runtime') AS value"))[0].value;
  await sql('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC');
  await sql(readFileSync('verification/runtime-grants.sql', 'utf8'));
  const mod = await Test.createTestingModule({
    imports: [AppModule.configure(runtime.href)],
  })
    .overrideProvider(FirebaseVerifier)
    .useValue({
      verify: async (proof) => {
        assert.ok([uid, admin, doctor].includes(proof));
        return {
          uid: proof,
          projectId,
          email,
          displayName: null,
          avatarUrl: null,
        };
      },
    })
    .compile();
  const app = mod.createNestApplication({ logger: false });
  configureHttp(app,'test');
  await app.listen(0, '127.0.0.1');
  try {
    const base = (await app.getUrl()) + '/api/v1/';
    if (process.argv.includes('--browser')) {
      const { checkBrowser } =
        await import('../../admin-web/tests/browser.mjs');
      const submission = await fetch(base + 'patient-link-requests', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + uid,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          clinicCode: 'primary',
          fullName: 'Hồ sơ kiểm thử',
          birthDate: '2000-01-01',
          phone: '0912345678',
          relationship: 'SPOUSE',
          acknowledged: true,
        }),
      });
      assert.equal(submission.status, 201);
      metric('fixtures');
      await checkBrowser({
        metric,
        base,
        initial,
        uid,
        admin,
        doctor,
        totp: (key) => factor(Secret.fromBase32(key), 'test').generate(),
      });
    } else {
      const browser = () => {
        let cookie = '';
        return async (
          action,
          payload = {},
          expected = 200,
          origin = process.env.STAFF_ORIGIN,
        ) => {
          const workspace = action.startsWith('/');
          const response = await fetch(
            base + 'staff' + (workspace ? '/workspace' + action : ''),
            {
              method: 'POST',
              headers: {
                cookie,
                origin,
                'x-pidental': 'admin',
                'content-type': 'application/json',
              },
              body: JSON.stringify(
                workspace ? payload : { action, ...payload },
              ),
            },
          );
          assert.equal(
            response.status,
            expected,
            action + ' HTTP ' + response.status,
          );
          const header = response.headers.get('set-cookie');
          if (header) {
            assert.ok(
              header.includes('HttpOnly') && header.includes('SameSite=Strict'),
            );
            if (action !== 'logout') assert.ok(header.split(';')[0] !== cookie);
            cookie = header.split(';')[0];
          }
          return response.json();
        };
      };
      const a = browser(),
        b = browser(),
        pass = opaque();
      await a('status', {}, 403, 'https://invalid.example');
      await a('register', {}, 401);
      async function onboard(call, username, password, proof) {
        await call('login', { username, password });
        await call('/patients/list', {}, 403);
        await call('list', {}, 403);
        await call('password', { password: pass });
        const { nonce } = await call('begin');
        const links = await Promise.allSettled([
          call('link', { code: nonce, proof }),
          call('link', { code: nonce, proof }),
        ]);
        assert.equal(links.filter((r) => r.status === 'fulfilled').length, 1);
        await call('link', { code: nonce, proof }, 403);
        await call('list', {}, 403);
        await call('activate');
      }
      await onboard(a, 'OPERATOR', initial, admin);
      assert.equal((await a('status')).force, false);
      const settings = await a('/schedule/settings', {}, 201);
      assert.equal(settings.timeZone, 'Asia/Ho_Chi_Minh');
      await a('/schedule/doctors', { clinicId: uuid() }, 400);
      await a('/appointments/list', { actorId: uuid() }, 400);
      await a('/appointments/list', {}, 403, 'https://invalid.example');
      await a('/appointments/audit', {}, 201);
      await a('/clinical/open', { source: 'WALK_IN', sourceId: uuid() }, 403);
      await a(
        '/clinical/open',
        { source: 'WALK_IN', sourceId: uuid(), actorId: uuid() },
        400,
      );
      await a('force', {}, 403);
      await a('/patients/list', {}, 403, 'https://invalid.example');
      await a('/patients/list', { clinicId: uuid() }, 400);
      await a('/patients/list', { actorId: uuid() }, 400);
      const profile = await a(
        '/patients/create',
        { fullName: 'Test Patient', administrativeNotes: 'Synthetic' },
        201,
      );
      await a(
        '/patients/' + profile.id + '/edit',
        { version: profile.version, fullName: 'Test Patient Updated' },
        201,
      );
      await a(
        '/patients/' + profile.id + '/edit',
        { version: profile.version, fullName: 'Stale' },
        409,
      );
      await a('/patients/' + grant.patientId + '/detail', {}, 404);

      const patientOnly = browser();
      await patientOnly('login', { username: 'guardian', password: pass }, 401);
      await patientOnly(
        'invite',
        { username: 'staff', role: 'DOCTOR', name: 'Staff' },
        401,
      );
      const outsideId = await t.$transaction((tx) =>
        firstAdmin(tx, 'OUTSIDE', 'Other', 'outside', 'External', hash),
      );
      await a('grant', { target: outsideId, role: 'DOCTOR' }, 403);
      assert(!(await a('list')).items.some((x) => x.id === outsideId));
      const duplicate = await a('invite', {
        username: 'duplicate',
        role: 'ASSISTANT',
        name: 'Different',
      });
      const d = browser();
      await d('login', {
        username: 'duplicate',
        password: duplicate.temporary,
      });
      await d('password', { password: opaque() });
      await d('link', { code: (await d('begin')).nonce, proof: admin }, 409);
      assert.equal((await d('status')).stage, 'link');
      await a(
        'invite',
        { username: 'DUPLICATE', role: 'DOCTOR', name: 'Different' },
        409,
      );

      const { temporary } = await a('invite', {
        username: 'staff',
        name: 'Staff',
        role: 'DOCTOR',
      });
      await onboard(b, 'staff', temporary, uid);
      assert.equal(
        (await t.staffCredential.findUnique({ where: { username: 'staff' } }))
          .userId,
        patient.id,
      );
      await b('list', {}, 403);
      const brief = await b('/patients/' + profile.id + '/detail', {}, 201);
      assert.equal(brief.fullName, 'Test Patient Updated');
      assert(!('administrativeNotes' in brief));
      await b('/patients/create', { fullName: 'Denied' }, 403);
      const doctors = await b('/schedule/doctors', {}, 201);
      const own = doctors.items.find((d) => d.own);
      assert.ok(own);
      await b('/schedule/audit', {}, 403);
      await b(
        '/schedule/settings/save',
        { version: settings.version, slotIntervalMinutes: 15 },
        403,
      );
      await b('/appointments/audit', {}, 403);
      await b('/billing/list', {}, 403);
      await b('/reports', { view: 'management' }, 403);
      await b('/reports', { view: 'personal' }, 201);
      await a('/inbox/list', { clinicId: uuid() }, 400);
      await a('/inbox/list', { before: uuid() }, 404);
      await b('/inbox/' + uuid() + '/destination', {}, 404);
      await b('/inbox/' + uuid() + '/read', {}, 404);
      await a('/inbox/unread', {}, 201);
      const finance = '/billing/' + profile.id + '/finance/';
      await b(finance + 'summary', {}, 403);
      await b(
        finance + 'deposit',
        { amount: '1', method: 'CASH', requestId: uuid() },
        403,
      );
      await a(finance + 'summary', { clinicId: uuid() }, 400);
      await a(finance + 'summary', {}, 403, 'https://invalid.example');
      assert.equal((await a(finance + 'summary', {}, 201)).deposit, '0');
      await a('/billing/' + uuid() + '/detail', {}, 404);
      const schedule = await b(
        '/schedule/' + own.id + '/read',
        { date: '2035-01-01' },
        201,
      );
      assert.equal(schedule.days.length, 7);
      const weekly = {
        version: schedule.version,
        intervals: [{ weekday: 1, startMinute: 480, endMinute: 720 }],
      };
      await b('/schedule/' + own.id + '/week', weekly, 201);
      await b('/schedule/' + own.id + '/week', weekly, 409);
      const preview = await a(
        '/schedule/' + own.id + '/preview',
        { date: '2035-01-01', durationMinutes: 30 },
        201,
      );
      assert.ok(preview.slots.length);
      await b(
        '/schedule/' + own.id + '/2035-01-01/exception',
        { kind: 'FULL_DAY_OFF', intervals: [], version: preview.version },
        201,
      );
      const off = await a(
        '/schedule/' + own.id + '/preview',
        { date: '2035-01-01', durationMinutes: 30 },
        201,
      );
      assert.equal(off.slots.length, 0);
      await b(
        '/schedule/' + own.id + '/2035-01-01/remove',
        { version: off.version },
        201,
      );
      await b('/members/list', {}, 403);
      await b('/access/list', {}, 403);
      await b('/patients/' + profile.id + '/history', {}, 403);

      await b(
        'invite',
        { name: 'Test', username: 'outside', role: 'ADMIN' },
        403,
      );
      await b('force', {}, 403);
      await b('audit', {}, 403);
      assert.deepEqual(await history(), original);
      const mobile = async () => {
        const r = await fetch(base + 'auth/me', {
          headers: { authorization: 'Bearer ' + uid },
        });
        return r.json();
      };
      assert.equal((await mobile()).id, patient.id);
      assert.deepEqual((await mobile()).memberships[0].roles, ['DOCTOR']);
      const { manual } = await a('enroll');
      const code = factor(Secret.fromBase32(manual), 'test').generate();
      const { codes } = await a('confirm', { code });
      await a('force');
      assert.equal((await b('status')).stage, 'enroll');
      await b('/patients/list', {}, 403);
      await b('revoke', {}, 403);
      const enroll = await b('enroll');
      await b('confirm', {
        code: factor(Secret.fromBase32(enroll.manual), 'staff').generate(),
      });
      const target = (await a('list')).items.find(
        (x) => x.username === 'staff',
      ).id;
      await a('clear', { target }, 403);
      await a('clear', { target, code: 'VERIFIED_LOSS' });
      await b('status', {}, 401);
      await b('login', { username: 'staff', password: pass });
      assert.equal((await b('status')).stage, 'enroll');
      await a('relax');
      await a('grant', { target, role: 'RECEPTIONIST' });
      await b('/patients/list', {}, 401);
      await b('login', { username: 'staff', password: pass });
      await b(
        '/patients/duplicates',
        { fullName: 'Test Patient Updated' },
        201,
      );
      await a('pause', { target });
      await b('/patients/list', {}, 401);
      assert.deepEqual((await mobile()).memberships[0].roles, []);
      assert.deepEqual(await history(), original);
      await a('resume', { target });
      assert.equal((await mobile()).memberships[0].roles.length, 2);
      const resetPassword = await a('reset', { target, code: 'VERIFIED_LOSS' });
      await b('login', { username: 'staff', password: pass }, 401);
      await b('login', {
        username: 'staff',
        password: resetPassword.temporary,
      });
      await b('password', { password: opaque() });
      assert.equal((await b('status')).stage, 'link');
      await b('link', { code: (await b('begin')).nonce, proof: admin }, 403);
      await b('link', { code: (await b('begin')).nonce, proof: uid });
      assert.equal((await b('status')).stage, 'active');
      const submission = await fetch(base + 'patient-link-requests', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + uid,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          clinicCode: 'primary',
          fullName: 'Hồ sơ kiểm thử',
          birthDate: '2000-01-01',
          phone: '0912345678',
          relationship: 'SPOUSE',
          acknowledged: true,
        }),
      });
      assert.equal(submission.status, 201);

      const review = (await a('/inbox/list', {}, 201)).items.find(
        (x) => x.kind === 'review',
      );
      assert.ok(review);
      const reviewTarget = await a(
        '/inbox/' + review.id + '/destination',
        {},
        201,
      );
      await a(
        '/access/' + reviewTarget.resourceId + '/reject',
        { reason: 'NO_AUTHORITY' },
        201,
      );
      const personal = await t.notification.findFirstOrThrow({
        where: {
          userId: patient.id,
          requestId: reviewTarget.resourceId,
          kind: 'rejected',
        },
      });
      assert.equal((await b('/inbox/list', {}, 201)).items.length, 0);
      for (const action of ['read', 'destination'])
        await b('/inbox/' + personal.id + '/' + action, {}, 404);
      await b('/inbox/read-all', {}, 201);
      assert.equal(
        (await t.notification.findUniqueOrThrow({ where: { id: personal.id } }))
          .readAt,
        null,
      );

      const otherClinic = await t.clinic.findUniqueOrThrow({
        where: { code: 'OUTSIDE' },
      });
      const otherMember = await t.membership.create({
        data: { clinicId: otherClinic.id, userId: patient.id },
      });
      await t.assignment.create({
        data: {
          clinicId: otherClinic.id,
          memberId: otherMember.id,
          role: 'ASSISTANT',
          grantedBy: patient.id,
        },
      });
      await t.localPolicy.create({
        data: { clinicId: otherClinic.id, forceLocalMfa: true },
      });
      assert.equal((await b('status')).stage, 'enroll');
      await a('reset', { target, code: 'VERIFIED_LOSS' }, 403);
      await a('clear', { target, code: 'VERIFIED_LOSS' }, 403);
      await t.webSession.updateMany({
        where: { credentialId: target },
        data: { started: new Date(Date.now() - 28801000) },
      });
      await b('status', {}, 401);
      await a('logout');
      await a('/patients/list', {}, 401);
      await a('login', { username: 'operator', password: pass });
      assert.equal((await a('status')).stage, 'challenge');
      await a('/patients/list', {}, 403);
      await a('challenge', { code }, 401);
      await a('challenge', { code: codes[0] });
      await a('logout');
      await a('/patients/list', {}, 401);
      await a('login', { username: 'operator', password: pass });
      await a('challenge', { code: codes[0] }, 401);
      await a('challenge', { code: codes[1] });
      assert.ok((await a('audit')).items.length);
      await assert.rejects(sql('DELETE FROM security_events'));
      const { recoverAdmin } = await import('../dist/modules/staff/recover.js');
      const operator = (await a('list')).items.find((x) => x.self).id;
      await a('pause', { target: operator }, 403);
      await a('force');
      const reset = opaque(),
        newHash = await hashPassword(reset);
      await assert.rejects(
        t.$transaction((tx) => recoverAdmin(tx, 'primary', target, newHash)),
      );
      await t.$transaction((tx) =>
        recoverAdmin(tx, 'primary', operator, newHash),
      );
      await a('status', {}, 401);
      await a('login', { username: 'operator', password: reset });
      await a('password', { password: opaque() });
      await a('link', { code: (await a('begin')).nonce, proof: uid }, 403);
      await a('link', { code: (await a('begin')).nonce, proof: admin });
      assert.equal((await a('status')).stage, 'enroll');
      await a('list', {}, 403);
      const recovered = await a('enroll');
      const first = await a('confirm', {
        code: factor(Secret.fromBase32(recovered.manual), 'test').generate(),
      });
      await a('codes');
      const { digest } = await import('../dist/modules/staff/security.js');
      assert.equal(
        await t.recoveryCode.count({
          where: { digest: digest(first.codes[0]) },
        }),
        0,
      );
      await t.webSession.updateMany({
        where: { credentialId: operator },
        data: { seen: new Date(Date.now() - 901000) },
      });
      await a('status', {}, 401);
      for (let i = 0; i < 11; i++)
        await a(
          'login',
          { username: 'unknown', password: opaque() },
          i === 10 ? 429 : 401,
        );

      console.log(
        'PASS isolated identity upgrade, bootstrap concurrency, Web and bearer authorization, MFA and audit',
      );
    }
  } finally {
    await app.close();
  }
} finally {
  await db?.onApplicationShutdown();
  await client?.end();
  docker('stop', cid);
  if (process.argv.includes('--browser')) metric('cleanup');
}
