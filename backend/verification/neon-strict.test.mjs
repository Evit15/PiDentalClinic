// Local PG18 only. Replicate observed catalog metadata, not the hosted service.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { isolatedDatabase, fixture } from './neon-fixture.mjs';
import { provision, diagnose, assess, probe } from './neon-roles.mjs';
import { attemptOnce } from './neon-outcome.mjs';

test('strict local PG18 provider model reconciles aborted and lost-acknowledgement transactions', async () => {
  const db = await isolatedDatabase({ bindingProfile: true });
  const values = Array.from({ length: 3 }, () =>
    randomBytes(30).toString('base64url'),
  );
  const roles = ['pidental_runtime', 'pidental_inspect', 'pidental_migrate'];
  const owner = 'fixture_owner';
  const consent =
    'CREATE B07 ' +
    fixture.project +
    '/' +
    fixture.branch +
    '/' +
    fixture.database;
  let abort = true,
    commits = 0;
  class Local extends db.Local {
    constructor(options) {
      super(
        options.user === owner
          ? { user: 'postgres', password: db.password, database: 'neondb' }
          : options,
      );
      this.owner = options.user === owner;
    }
    async connect() {
      await super.connect();
      if (this.owner)
        await super.query('SET SESSION AUTHORIZATION fixture_owner');
    }
    async query(sql, args) {
      if (sql === 'COMMIT') {
        commits++;
        await super.query(abort ? 'ROLLBACK' : 'COMMIT');
        if (abort)
          throw Object.assign(
            Error('Received HTTP code 400 from control plane: synthetic'),
            { code: 'XX000' },
          );
        throw Object.assign(Error('simulated lost acknowledgement'), {
          code: 'ECONNRESET',
        });
      }
      return super.query(sql, args);
    }
  }
  try {
    await db.exec('CREATE ROLE fixture_owner LOGIN CREATEROLE');
    await db.exec('CREATE DATABASE neondb OWNER fixture_owner');
    await db.exec(`ALTER DATABASE neondb SET neon.project_id='${fixture.project}';
ALTER DATABASE neondb SET neon.branch_id='${fixture.branch}'`);
    const admin = new db.Local({
      user: 'postgres',
      password: db.password,
      database: 'neondb',
    });
    try {
      await admin.connect();
      await admin.query(`CREATE ROLE cloud_admin SUPERUSER NOLOGIN;
CREATE ROLE neon_superuser NOLOGIN;
CREATE ROLE neon_extension_manager NOLOGIN;
CREATE ROLE token_roles NOLOGIN;
GRANT neon_extension_manager TO neon_superuser WITH ADMIN OPTION;
ALTER DEFAULT PRIVILEGES FOR ROLE cloud_admin IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN ON TABLES TO neon_superuser WITH GRANT OPTION;
ALTER DEFAULT PRIVILEGES FOR ROLE cloud_admin IN SCHEMA public GRANT SELECT,UPDATE,USAGE ON SEQUENCES TO neon_superuser WITH GRANT OPTION;`);
    } finally {
      await admin.end();
    }
    const inspect = async (xid) => {
      const d = await diagnose(
        owner,
        db.password,
        Local,
        fixture,
        false,
        true,
        { xid },
      );
      const p = await diagnose(owner, db.password, Local, fixture, true);
      const checks = assess(d, p);
      assert.ok(Object.values(checks).every(Boolean), JSON.stringify(checks));
      return {
        transaction: d.transaction,
        present: d.owner.present,
        clean: true,
      };
    };
    assert.equal((await inspect()).present, 0);
    for (const rollback of [true, false]) {
      abort = rollback;
      let logins = 0;
      const output = [];
      const ok = await attemptOnce(
        (receipt) =>
          provision(
            owner,
            db.password,
            values,
            Local,
            fixture,
            consent,
            'strict-fixture',
            receipt,
          ),
        inspect,
        async () => {
          for (const [i, name] of roles.entries()) {
            const result = await probe(name, name, values[i], Local, fixture);
            assert.ok(result.baseline);
            logins++;
          }
          return true;
        },
        (s) => output.push(JSON.parse(s)),
      );
      assert.ok(!values.some((v) => JSON.stringify(output).includes(v)));
      assert.equal(
        output[0].transaction?.status,
        abort ? 'aborted' : 'committed',
        JSON.stringify(output),
      );
      assert.equal(output[0].present, abort ? 0 : 3);
      assert.equal(output[0].response, abort ? 'server error' : 'unknown');
      assert.equal(logins, abort ? 0 : 3);
      assert.equal(ok, !abort);
    }
    assert.equal(commits, 2);
  } finally {
    await db.close();
  }
});
