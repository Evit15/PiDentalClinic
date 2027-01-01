import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { isolatedDatabase } from './neon-fixture.mjs';
import {
  validRoleInput,
  bindInputSQL,
  bindingBlock,
  bindingSettings,
  checkBindingSettings,
  confirmCommit,
} from './neon-roles.mjs';

const observed = {
  scram_storage: true,
  statement_logging_off: true,
  error_parameters_off: true,
  statement_parameters_off: false,
  duration_logging_off: true,
  duration_sampling_off: true,
  transaction_sampling_off: true,
  nested_tracking_off: true,
  no_audit_logging_detected: true,
  no_auto_explain_detected: true,
  terse_errors: true,
  error_statements_restricted: true,
};
test('Neon contract rejects client-generated verifiers and non-approved inputs', () => {
  assert.equal(validRoleInput(randomBytes(30).toString('base64url')), true);
  for (const v of [
    'SCRAM-SHA-256$4096:' + randomBytes(20).toString('base64'),
    'md5' + randomBytes(16).toString('hex'),
    randomBytes(30).toString('base64url') + '\n',
    null,
  ])
    assert.equal(validRoleInput(v), false);
  assert.throws(() => bindingBlock('non_application_role'));
  const root = new URL('./', import.meta.url);
  for (const name of readdirSync(root).filter(
    (n) => /^neon-.*\.mjs$/.test(n) && !n.endsWith('.test.mjs'),
  )) {
    const source = readFileSync(new URL(name, root), 'utf8');
    assert.ok(
      !/pbkdf2|SCRAM-SHA-256\$|Client Key|Server Key|encryptPassword/i.test(
        source,
      ),
      name + ' contains client credential derivation',
    );
    if (name !== 'neon-roles.mjs')
      assert.ok(
        !/(CREATE|ALTER)\s+ROLE\s/i.test(source),
        name + ' bypasses the single provisioning utility',
      );
  }
});
test('Neon settings contract rejects missing values and every active logging trigger', () => {
  checkBindingSettings(observed);
  checkBindingSettings({ ...observed, statement_parameters_off: true });
  for (const key of Object.keys(observed)) {
    assert.throws(() => checkBindingSettings({ ...observed, [key]: null }));
    if (key !== 'statement_parameters_off')
      assert.throws(() => checkBindingSettings({ ...observed, [key]: false }));
  }
});
test('simulated Neon rejection identifies verifier incompatibility without provider details', async () => {
  const db = {
    async query() {
      throw Object.assign(
        Error(
          'Received HTTP code 400 from control plane: Neon only supports being given plaintext passwords private-detail',
        ),
        { code: 'XX000' },
      );
    },
  };
  await assert.rejects(
    confirmCommit(db),
    (e) =>
      e.code === 'XX000' &&
      e.message === 'provider rejects password verifier, SQLSTATE XX000',
  );
});
test('local PG18 storage and synthetic binding visibility without issuing role DDL', async () => {
  const db = await isolatedDatabase({ bindingProfile: true });
  const other = new db.Local({ user: 'postgres', password: db.password });
  const secret = randomBytes(30).toString('base64url');
  try {
    await other.connect();
    // Only the isolated bootstrap account. Never return a verifier to the client.
    assert.equal(
      (
        await db.query(
          "SELECT rolpassword LIKE 'SCRAM-SHA-256$%' AS scram FROM pg_authid WHERE rolname=current_user",
        )
      ).rows[0].scram,
      true,
    );
    await db.query('CREATE EXTENSION pg_stat_statements');
    checkBindingSettings(await bindingSettings(db));
    const pid = (await db.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    const visible = async () => {
      const { rows } = await other.query(
        'SELECT query FROM pg_stat_activity WHERE pid=$1',
        [pid],
      );
      assert.ok(rows.length === 1 && !rows[0].query.includes(secret));
    };
    // Only evaluate the quoting and lifetime of a synthetic value. Never apply the DDL.
    const block = bindingBlock('pidental_runtime').replace(
      'ALTER ROLE pidental_runtime PASSWORD %L',
      'SELECT length(%L)',
    );
    assert.ok(!/ALTER ROLE/.test(block));
    for (const finish of ['COMMIT', 'ROLLBACK']) {
      await db.query('BEGIN');
      await db.query('SET LOCAL search_path=pg_catalog');
      await db.query(bindInputSQL, [secret]);
      await visible();
      assert.equal(
        (
          await db.query(
            "SELECT current_setting('pidental.b07')=$1 AS matched",
            [secret],
          )
        ).rows[0].matched,
        true,
      );
      await db.query(block);
      await visible();
      assert.equal(
        (await db.query("SELECT current_setting('pidental.b07')='' AS cleared"))
          .rows[0].cleared,
        true,
      );
      await db.query(finish);
    }
    await db.query('BEGIN');
    await db.query(bindInputSQL, [secret]);
    await db.query('ROLLBACK');
    assert.equal(
      (
        await db.query(
          "SELECT coalesce(current_setting('pidental.b07',true),'')='' AS cleared",
        )
      ).rows[0].cleared,
      true,
    );
    const { rows } = await other.query(
      'SELECT query FROM public.pg_stat_statements',
    );
    assert.ok(rows.some((x) => x.query?.includes('pidental.b07')));
    assert.ok(!rows.some((x) => x.query?.includes(secret)));
  } catch (error) {
    throw Error(
      'Isolated binding check failed: ' +
        (error.code === 'ERR_ASSERTION'
          ? 'assertion'
          : /^[A-Z0-9]{5}$/.test(error.code)
            ? error.code
            : 'settings'),
    );
  } finally {
    await other.end();
    await db.close();
  }
});

import { provision } from './neon-roles.mjs';
import { fixture } from './neon-fixture.mjs';

test('simulated Neon contract receives original values only as parameters and blocks logging drift before binding', async () => {
  const codes = Array.from({ length: 3 }, () =>
    randomBytes(30).toString('base64url'),
  );
  const confirmation =
    'CREATE B07 ' +
    fixture.project +
    '/' +
    fixture.branch +
    '/' +
    fixture.database;
  for (const scenario of ['success', 'drift', 'rejection']) {
    let count = 0,
      settings = 0,
      commits = 0,
      rollbacks = 0;
    const receipt = {};
    class Simulation {
      async connect() {}
      async end() {}
      async query(sql, args) {
        assert.ok(!codes.some((c) => sql.includes(c)));
        if (sql === bindInputSQL) {
          assert.ok(args.length === 1 && args[0] === codes[count]);
          count++;
          return {};
        }
        assert.ok(!codes.some((c) => args?.includes(c)));
        if (sql.includes('neon.project_id'))
          return { rows: [{ matches: true }] };
        if (sql.includes('AS scram_storage')) {
          settings++;
          return {
            rows: [
              {
                ...observed,
                statement_logging_off: scenario !== 'drift' || settings === 1,
              },
            ],
          };
        }
        if (sql.includes('WITH ns AS'))
          return {
            rows: [
              {
                empty: true,
                db_owner: true,
                can_manage: true,
                connects: true,
                present: 0,
                other_usage: false,
                public_usage: true,
                schema_create: true,
                readonly_default: false,
              },
            ],
          };
        if (sql.includes('AS matches')) return { rows: [{ matches: 0 }] };
        if (sql.includes('AS safe')) return { rows: [{ safe: true }] };
        if (sql.includes('AS checked')) return { rows: [{ checked: 3 }] };
        if (sql.includes('AS n FROM pg_default_acl'))
          return { rows: [{ n: 0 }] };
        if (sql === 'COMMIT') {
          commits++;
          if (scenario === 'rejection')
            throw Object.assign(
              Error('Received HTTP code 400 from control plane: ' + codes[0]),
              { code: 'XX000' },
            );
        }
        if (sql === 'ROLLBACK') rollbacks++;
        return { command: sql };
      }
    }
    const run = () =>
      provision(
        'synthetic',
        'local',
        codes,
        Simulation,
        fixture,
        confirmation,
        undefined,
        receipt,
      );
    if (scenario === 'success')
      assert.equal((await run()).commit, 'acknowledged');
    else
      await assert.rejects(
        run(),
        (e) => !codes.some((c) => e.message.includes(c)),
      );
    assert.equal(count, scenario === 'drift' ? 0 : 3);
    assert.equal(commits, scenario === 'drift' ? 0 : 1);
    assert.equal(rollbacks, scenario === 'drift' ? 1 : 0);
    assert.equal(
      receipt.response,
      scenario === 'drift'
        ? 'rollback acknowledged'
        : scenario === 'success'
          ? 'acknowledged'
          : 'server error',
    );
    assert.ok(!codes.some((c) => JSON.stringify(receipt).includes(c)));
  }
});
