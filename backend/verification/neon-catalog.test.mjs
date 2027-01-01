import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isolatedDatabase, fixture } from './neon-fixture.mjs';
import { diagnose } from './neon-roles.mjs';
import { requireCleanCatalog } from './neon-catalog.mjs';

test('B07 diagnostics isolate the original predicates and never run role DDL', async () => {
  const sql = await isolatedDatabase();
  let matches = false,
    closed = 0,
    rolledBack = 0;
  let simulateQueryError = false;
  const owner = 'postgres';
  const connection = {
    async query(text, params) {
      assert.match(
        text.trim(),
        /^(BEGIN .*READ ONLY|SET LOCAL|SELECT|WITH|SAVEPOINT|RELEASE SAVEPOINT|ROLLBACK)/,
      );
      if (text === 'ROLLBACK') rolledBack++;
      if (simulateQueryError && text.includes('matches FROM pg_default_acl')) {
        return sql.query('SELECT 1/0');
      }
      const result = await sql.query(text, params);
      if (text.includes('neon.project_id')) {
        assert.notEqual(result.rows[0].matches, true);
        return { rows: [{ matches }] };
      }
      return result;
    },
  };
  class Isolated {
    async connect() {}
    query(...args) {
      return connection.query(...args);
    }
    async end() {
      closed++;
    }
  }
  const read = () => diagnose(owner, 'synthetic', Isolated, fixture);
  const clean = async () => {
    const result = await read();
    assert.ok(
      !Object.values(result).some((r) => r?.query_error),
      JSON.stringify(result),
    );
    assert.deepEqual(
      [result.default_acl, result.security_definer, result.extra_login],
      [0, 0, 0],
    );
    await requireCleanCatalog(connection);
    return result;
  };
  try {
    await assert.rejects(read());
    assert.equal(rolledBack, 1);
    matches = true;
    const empty = await clean();
    simulateQueryError = true;
    const failed = await read();
    assert.deepEqual(failed.default_acl, { query_error: '22012' });
    assert.equal(failed.security_definer, 0);
    assert.equal(failed.extra_login, 0);
    assert.equal(failed.roles.length, 3);
    simulateQueryError = false;
    assert.equal(Math.floor(empty.owner.server_version_num / 10000), 18);
    assert.equal(empty.roles.length, 3);
    assert.ok(empty.roles.every((r) => !r.present));
    assert.equal(empty.relations.length, 0);
    await sql.exec(
      'ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC',
    );
    await assert.rejects(
      requireCleanCatalog(connection),
      /default_acl not empty/,
    );
    const acl = await read();
    assert.equal(acl.default_acl, 1);
    assert.equal(acl.security_definer, 0);
    assert.equal(acl.extra_login, 0);
    await sql.exec(
      'ALTER DEFAULT PRIVILEGES GRANT EXECUTE ON FUNCTIONS TO PUBLIC',
    );
    await clean();
    await sql.exec(
      "CREATE FUNCTION public.private_fixture() RETURNS int LANGUAGE sql SECURITY DEFINER AS 'SELECT 1'",
    );
    await assert.rejects(
      requireCleanCatalog(connection),
      /security_definer not empty/,
    );
    const fn = await read();
    assert.equal(fn.security_definer, 1);
    assert.equal(fn.definers[0].public_execute, true);
    await sql.exec(
      'REVOKE EXECUTE ON FUNCTION public.private_fixture() FROM PUBLIC',
    );
    const denied = await read();
    assert.equal(denied.security_definer, 1);
    assert.equal(denied.definers[0].public_execute, false);
    await sql.exec('DROP FUNCTION public.private_fixture()');
    await clean();
    await sql.exec(
      'CREATE ROLE neon_superuser NOLOGIN; CREATE ROLE private_fixture LOGIN; GRANT neon_superuser TO private_fixture',
    );
    await assert.rejects(
      requireCleanCatalog(connection),
      /extra_login not empty/,
    );
    const extra = await read();
    assert.equal(extra.extra_login, 1);
    assert.equal(
      extra.logins.find((r) => r.category === 'extra_login').neon_inherited,
      true,
    );
    await sql.exec(
      'CREATE ROLE pidental_inspect NOINHERIT; GRANT neon_superuser TO pidental_inspect WITH INHERIT FALSE; CREATE TABLE public.private_fixture (n int); GRANT SELECT ON public.private_fixture TO pidental_inspect',
    );
    const partial = await read();
    assert.equal(partial.owner.present, 1);
    assert.equal(
      partial.roles.find((r) => r.role === 'pidental_inspect')
        .accessible_relations,
      1,
    );
    const login = partial.logins.find((r) => r.category === 'pidental_inspect');
    assert.equal(login.neon_member, true);
    assert.equal(login.neon_inherited, false);
    assert.equal(partial.relations.length, 1);
    assert.doesNotMatch(
      JSON.stringify([partial, extra, fn]),
      /private_fixture|synthetic/,
    );
    assert.equal(closed, rolledBack);
  } finally {
    await sql.close();
  }
});

test('B07 reports only predicate and SQLSTATE on a catalog query error', async () => {
  const db = {
    async query() {
      throw Object.assign(Error('sensitive fixture'), { code: '42501' });
    },
  };
  await assert.rejects(requireCleanCatalog(db), {
    message: 'default_acl query failed 42501',
  });
});

test('PG18 provider defaults must match scope, grants, identities and effective access', async () => {
  const db = await isolatedDatabase();
  try {
    await db.exec(`CREATE ROLE cloud_admin SUPERUSER NOLOGIN;
    CREATE ROLE neon_superuser NOLOGIN;
    ALTER DEFAULT PRIVILEGES FOR ROLE cloud_admin IN SCHEMA public
      GRANT SELECT,INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN ON TABLES TO neon_superuser WITH GRANT OPTION;
    ALTER DEFAULT PRIVILEGES FOR ROLE cloud_admin IN SCHEMA public
      GRANT SELECT,UPDATE,USAGE ON SEQUENCES TO neon_superuser WITH GRANT OPTION;
    CREATE ROLE pidental_runtime NOINHERIT NOLOGIN;
    SET ROLE cloud_admin;
    CREATE TABLE public.provider_fixture(id integer);
    CREATE SEQUENCE public.provider_seq;
    RESET ROLE;`);
    await requireCleanCatalog(db);
    const {
      rows: [r],
    } =
      await db.query(`SELECT has_table_privilege('pidental_runtime','provider_fixture','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN') AS access,
    has_sequence_privilege('pidental_runtime','provider_seq','SELECT,UPDATE,USAGE') AS sequence_access`);
    assert.deepEqual(r, { access: false, sequence_access: false });
    for (const change of [
      'GRANT neon_superuser TO pidental_runtime WITH INHERIT FALSE',
      'CREATE ROLE intermediary; GRANT neon_superuser TO intermediary; GRANT intermediary TO pidental_runtime',
      'ALTER DEFAULT PRIVILEGES FOR ROLE cloud_admin IN SCHEMA public GRANT SELECT ON TABLES TO PUBLIC',
      'ALTER DEFAULT PRIVILEGES FOR ROLE cloud_admin IN SCHEMA public GRANT REFERENCES ON TABLES TO neon_superuser WITH GRANT OPTION',
      'ALTER ROLE neon_superuser LOGIN',
      'ALTER ROLE cloud_admin RENAME TO unrelated',
      'ALTER DEFAULT PRIVILEGES FOR ROLE cloud_admin IN SCHEMA public GRANT SELECT ON TABLES TO pidental_runtime',
    ]) {
      await db.exec('BEGIN');
      try {
        await db.exec(change);
        await assert.rejects(requireCleanCatalog(db), /default_acl/);
      } finally {
        await db.exec('ROLLBACK');
      }
    }
  } finally {
    await db.close();
  }
});
