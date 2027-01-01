import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probe, bindInputSQL } from './neon-roles.mjs';

for (const mode of [
  'owner',
  'pidental_runtime',
  'pidental_inspect',
  'pidental_migrate',
]) {
  test(
    mode + ' checks identity before privileges and closes on failure',
    async () => {
      const owner = mode === 'owner';
      const profile = {
        empty: true,
        db_owner: owner,
        can_manage: owner,
        present: owner ? 0 : 3,
        restricted: !owner,
        no_unsafe_memberships: true,
        no_direct_grants: true,
        owns_nothing: true,
        connects: true,
        db_create: false,
        schema_create: false,
        other_usage: false,
        readonly_default: mode === 'pidental_inspect',
      };
      let matches = false,
        closed = 0;
      class Fake {
        constructor(options) {
          assert.equal(
            options.host.includes('-pooler.'),
            mode === 'pidental_runtime',
          );
          assert.equal(options.ssl.rejectUnauthorized, true);
        }
        async connect() {}
        async query(sql) {
          if (sql.startsWith('SET LOCAL')) return;
          if (sql.startsWith('BEGIN')) {
            assert.match(sql, /READ ONLY$/);
            return;
          }
          if (sql.includes('neon.project_id')) return { rows: [{ matches }] };
          assert.ok(matches);
          if (sql === 'ROLLBACK') return;
          assert.match(sql, /pg_auth_members/);
          return { rows: [profile] };
        }
        async end() {
          closed++;
        }
      }
      const run = () => probe(mode, mode, 'fixture', Fake, fixture);
      await assert.rejects(run());
      matches = true;
      assert.equal((await run()).baseline, true);
      for (const field of owner
        ? ['empty', 'can_manage', 'db_owner']
        : [
            'empty',
            'restricted',
            'no_unsafe_memberships',
            'no_direct_grants',
            'owns_nothing',
            'connects',
            'db_create',
            'schema_create',
            'other_usage',
            ...(mode === 'pidental_inspect' ? ['readonly_default'] : []),
          ]) {
        profile[field] = !profile[field];
        assert.equal((await run()).baseline, false);
        profile[field] = !profile[field];
      }
      profile.present = 1;
      assert.equal((await run()).baseline, false);
      assert.equal(closed, owner ? 6 : mode === 'pidental_inspect' ? 13 : 12);
    },
  );
}

import { isolatedDatabase, fixture } from './neon-fixture.mjs';
import { randomBytes } from 'node:crypto';
import { provision } from './neon-roles.mjs';

const consent =
  'CREATE B07 ' +
  fixture.project +
  '/' +
  fixture.branch +
  '/' +
  fixture.database;
test('PG18 owner transaction rolls back unsafe grants and refuses replay', async () => {
  const sql = await isolatedDatabase({ bindingProfile: true });
  const codes = Array.from({ length: 3 }, () =>
    randomBytes(30).toString('base64url'),
  );
  const owner = 'fixture_owner';
  let target = false;
  let writes = 0;
  class Isolated {
    async connect() {}
    async query(text, args) {
      if (text.includes('neon.project_id')) {
        const { rows } = await sql.query(text, args);
        assert.notEqual(rows[0].matches, true);
        return { rows: [{ matches: target }] };
      }
      if (text.startsWith('CREATE ROLE')) writes++;
      assert.ok(!codes.some((p) => text.includes(p)));
      if (codes.some((p) => args?.includes(p)))
        assert.equal(text, bindInputSQL);
      if (text === 'COMMIT') {
        await sql.query(text, args);
        throw Error('simulated acknowledgement loss');
      }
      return sql.query(text, args);
    }
    async end() {}
  }
  const apply = (values = codes) =>
    provision(owner, 'local', values, Isolated, fixture, consent);
  try {
    await sql.exec(`CREATE ROLE fixture_owner LOGIN CREATEROLE;
      ALTER DATABASE postgres OWNER TO fixture_owner;
      SET SESSION AUTHORIZATION fixture_owner;`);
    await assert.rejects(apply());
    target = true;
    await assert.rejects(apply([codes[0], codes[0], codes[2]]));
    assert.equal(writes, 0);
    await sql.exec('GRANT CREATE ON SCHEMA public TO PUBLIC');
    await assert.rejects(apply());
    assert.equal(writes, 3);
    assert.equal(
      (await sql.query("SELECT FROM pg_roles WHERE rolname LIKE 'pidental_%'"))
        .rows.length,
      0,
    );
    await sql.exec('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
    await assert.rejects(apply(), /commit outcome unknown/);
    await assert.rejects(apply(), /target or owner inventory/);
    assert.equal(writes, 6);
    await sql.exec('SET SESSION AUTHORIZATION postgres');
    const { rows } = await sql.query(
      "SELECT count(*)::int AS n FROM pg_authid WHERE rolname LIKE 'pidental_%' AND rolpassword LIKE 'SCRAM-SHA-256$%'",
    );
    assert.equal(rows[0].n, 3);
    for (const role of [
      'pidental_inspect',
      'pidental_runtime',
      'pidental_migrate',
    ]) {
      await sql.exec('SET SESSION AUTHORIZATION ' + role);
      if (role === 'pidental_inspect')
        await sql.exec('SET default_transaction_read_only=on');
      const profile = await probe(role, role, 'fixture', Isolated, fixture);
      assert.equal(profile.baseline, true);
      await sql.exec(
        'RESET default_transaction_read_only; SET SESSION AUTHORIZATION postgres',
      );
    }
  } finally {
    await sql.close();
  }
});

import { incidentTarget, discoveryTarget } from './neon-targets.mjs';
import { diagnose } from './neon-roles.mjs';

test('PG18 discovery, transaction and independent SCRAM sessions stay on a disposable server', async () => {
  const db = await isolatedDatabase({ bindingProfile: true });
  const values = Array.from({ length: 3 }, () =>
    randomBytes(30).toString('base64url'),
  );
  const login = (pin, pool = false) =>
    diagnose('postgres', db.password, db.Local, pin, pool);
  try {
    await db.exec('CREATE EXTENSION pg_stat_statements');
    await db.exec('CREATE DATABASE neondb');
    await assert.rejects(login(fixture));
    await db.exec(`ALTER DATABASE neondb SET neon.project_id='${fixture.project}';
   ALTER DATABASE neondb SET neon.branch_id='${fixture.branch}'`);
    await assert.rejects(login({ ...fixture, branch: 'br-other-target' }));
    assert.equal((await login(fixture)).owner.present, 0);
    assert.equal((await login(fixture, true)).route, 'pooled');
    await assert.rejects(
      provision('postgres', db.password, values, db.Local, incidentTarget),
    );
    await assert.rejects(
      provision('postgres', db.password, values, db.Local, {
        ...fixture,
        major: 17,
      }),
    );
    await assert.rejects(
      provision('postgres', db.password, values, db.Local, fixture, 'CANCEL'),
      /Cancelled before connection/,
    );
    await db.exec('CREATE ROLE unrelated_login LOGIN');
    await assert.rejects(
      provision('postgres', db.password, values, db.Local, fixture, consent),
      /extra_login not empty \/ rollback acknowledged/,
    );
    assert.equal((await login(fixture)).owner.present, 0);
    await db.exec('DROP ROLE unrelated_login');
    let observed = 0;
    class Observed extends db.Local {
      async query(sql, args) {
        const result = await super.query(sql, args);
        if (sql === bindInputSQL || sql.startsWith('DO $body$')) {
          const {
            rows: [row],
          } = await db.query(
            'SELECT query FROM pg_stat_activity WHERE pid=$1',
            [this.processID],
          );
          assert.ok(
            row.query === sql && !values.some((v) => row.query.includes(v)),
          );
          observed++;
        }
        return result;
      }
    }
    assert.equal(
      (
        await provision(
          'postgres',
          db.password,
          values,
          Observed,
          fixture,
          consent,
        )
      ).commit,
      'acknowledged',
    );
    assert.equal(observed, 6);
    const {
      rows: [storage],
    } = await db.query(
      "SELECT count(*)::int AS total, bool_and(rolpassword LIKE 'SCRAM-SHA-256$%') AS scram FROM pg_authid WHERE rolname LIKE 'pidental_%'",
    );
    assert.deepEqual(storage, { total: 3, scram: true });
    const { rows: history } = await db.query(
      'SELECT query FROM pg_stat_statements',
    );
    assert.ok(history.some((r) => r.query?.includes('pidental.b07')));
    assert.ok(!history.some((r) => values.some((v) => r.query?.includes(v))));
    const named = ['pidental_runtime', 'pidental_inspect', 'pidental_migrate'];
    for (const [i, name] of named.entries()) {
      assert.equal(
        (await probe(name, name, values[i], db.Local, fixture)).baseline,
        true,
      );
      await assert.rejects(
        probe(name, name, values[(i + 1) % 3], db.Local, fixture),
        { code: '28P01' },
      );
    }
    assert.equal((await login(fixture)).owner.present, 3);
  } finally {
    await db.close();
  }
});

test('discovery denies cross-target endpoints, unknown hosts and partial pins', () => {
  for (const host of [
    incidentTarget.host,
    'ep-polished-sky-brzuw8ps.c-6.ap-southeast-1.aws.neon.tech',
    'ep-some-host.example.com',
    fixture.pool,
  ]) {
    assert.throws(() =>
      discoveryTarget(
        fixture.branch,
        fixture.database,
        host,
        host.replace('.', '-pooler.'),
      ),
    );
  }
  assert.throws(() =>
    discoveryTarget(
      incidentTarget.branch,
      fixture.database,
      fixture.host,
      fixture.pool,
    ),
  );
  assert.throws(() =>
    discoveryTarget(fixture.branch, fixture.database, fixture.host, ''),
  );
});
