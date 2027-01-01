import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { randomBytes } from 'node:crypto';
import { hiddenInput, confirmedPassword } from './neon-input.mjs';
import { assess, reconcile, confirmCommit } from './neon-roles.mjs';
import { isolatedDatabase, fixture } from './neon-fixture.mjs';

const value = randomBytes(30).toString('base64url');
for (const [name, end] of [
  ['LF', '\n'],
  ['CR', '\r'],
  ['CRLF', '\r\n'],
]) {
  test('hidden exact confirmation ' + name, async () => {
    const stream = new PassThrough();
    let output = '';
    const input = hiddenInput(stream, (s) => {
      output += s;
      if (s !== '\n') setImmediate(() => stream.write(value + end));
    });
    try {
      assert.equal(
        (await confirmedPassword(input.ask, 'test')) === value,
        true,
      );
      assert.ok(!output.includes(value));
    } finally {
      input.close();
    }
  });
}
test('extra complete or partial pasted lines fail closed', async () => {
  for (const extra of ['second\n', 'extra', '\n']) {
    const stream = new PassThrough();
    const input = hiddenInput(stream, () => {});
    try {
      const p = input.ask('hidden');
      stream.write(value + '\n' + extra);
      await assert.rejects(p);
    } finally {
      input.close();
    }
  }
});
test('length, alphabet and confirmation reject without normalization', async () => {
  for (const values of [
    [value.slice(1)],
    [value + 'x'],
    [' ' + value.slice(1)],
    [value, value + ' '],
    [value, value + '\r'],
  ]) {
    await assert.rejects(confirmedPassword(async () => values.shift(), 'test'));
  }
});
test('commit response classifications never repeat or disclose an error', async () => {
  for (const [result, pattern] of [
    [{ command: 'ROLLBACK' }, /^ROLLBACK response$/],
    [{}, /^unexpected acknowledgement$/],
    [{ code: '40001' }, /^query failed, SQLSTATE 40001$/],
    [{ code: 'ECONNRESET' }, /^transport error$/],
    [{ code: 'unknown' }, /SQLSTATE unavailable$/],
    [
      {
        code: 'XX000',
        message: 'Received HTTP code 409 from control plane: ' + value,
      },
      /^control plane response, SQLSTATE XX000$/,
    ],
    [
      { code: 'XX000', message: 'Failed to perform curl request: ' + value },
      /^outbound request failure, SQLSTATE XX000$/,
    ],
    [
      { code: 'XX000', message: 'Failed to get encrypted password: ' + value },
      /^provider password lookup failure, SQLSTATE XX000$/,
    ],
    [{ message: 'Query read timeout' }, /^client timeout$/],
  ]) {
    let calls = 0;
    await assert.rejects(
      confirmCommit({
        async query(sql) {
          calls++;
          assert.equal(sql, 'COMMIT');
          if (result.code || result.message)
            throw { message: value, ...result };
          return result;
        },
      }),
      (e) => pattern.test(e.message) && !e.message.includes(value),
    );
    assert.equal(calls, 1);
  }
  await confirmCommit({ query: async () => ({ command: 'COMMIT' }) });
});

const names = ['pidental_runtime', 'pidental_inspect', 'pidental_migrate'];
function snapshot(n) {
  return {
    owner_matches: true,
    owner: {
      present: n,
      server_version_num: 180007,
      can_manage: true,
      empty: true,
    },
    default_acl: 2,
    default_policy: [
      { exact_shape: true, provider_only: true, no_application_path: true },
    ],
    public_database: [
      { privilege_type: 'CONNECT' },
      { privilege_type: 'TEMPORARY' },
    ],
    schemas: [
      {
        schemas: 1,
        is_public: true,
        database_owner_role: true,
        public_usage: true,
        public_create: false,
      },
    ],
    relations: [],
    security_definer: 0,
    extra_login: n,
    extra: {
      no_history: true,
      no_objects: true,
      provider_roles_match: true,
      safe_edges: true,
      safe_settings: true,
      no_grants: true,
    },
    roles: names.map((role, i) => ({
      role,
      present: i < n,
      inherit: false,
      superuser: false,
      createdb: false,
      createrole: false,
      replication: false,
      bypassrls: false,
      db_owner: false,
      db_create: false,
      public_create: false,
      login: true,
      connect: true,
      temp: true,
      public_usage: true,
      owned: 0,
      writable_schemas: 0,
      accessible_relations: 0,
      executable_definers: 0,
      readonly_default: i === 1,
    })),
    logins: names.map((category) => ({
      category,
      direct: 0,
      memberships: 0,
      inherited: 0,
      neon_member: false,
      neon_inherited: false,
      neon_set: false,
    })),
  };
}
test('known baseline and drift checks', () => {
  for (const n of [0, 3])
    assert.ok(Object.values(assess(snapshot(n), snapshot(n))).every(Boolean));
  for (const change of [
    (x) => (x.roles[0].superuser = true),
    (x) => (x.logins[1].inherited = 1),
    (x) => (x.default_policy[0].provider_only = false),
    (x) => (x.extra.no_history = false),
    (x) => (x.extra.provider_roles_match = false),
    (x) => (x.extra.safe_edges = false),
    (x) => (x.relations = [{}]),
    (x) => (x.schemas = { query_error: 'unknown' }),
    (x) => (x.owner.server_version_num = 180006),
  ]) {
    const r = snapshot(3);
    change(r);
    assert.ok(Object.values(assess(r, snapshot(3))).includes(false));
  }
});
test('PG18 read-only catalog SQL and absent roles never prompt for application secrets', async () => {
  const db = await isolatedDatabase();
  const hosts = [];
  try {
    class Local extends db.Local {
      constructor(o) {
        super({ ...o, database: 'postgres' });
        hosts.push(o.host);
      }
      async query(sql, args) {
        assert.match(
          sql.trim(),
          /^(BEGIN .* READ ONLY|SET LOCAL|SELECT|WITH|SAVEPOINT|RELEASE SAVEPOINT|ROLLBACK)/,
        );
        if (sql.includes('neon.project_id'))
          return { rows: [{ matches: true }] };
        return super.query(sql, args);
      }
    }
    const answers = ['postgres', db.password],
      output = [];
    assert.equal(
      await reconcile(
        async () => answers.shift(),
        Local,
        (s) => output.push(s),
      ),
      false,
    );
    assert.deepEqual(hosts, [fixture.host, fixture.pool]);
    const summary = JSON.parse(output[0]);
    assert.equal(summary.present, 0);
    assert.equal(summary.checks.catalog_complete, true);
    assert.equal(summary.checks.public_access, true);
    assert.equal(summary.checks.empty, true);
    assert.equal(summary.checks.provider_acl, false);
    assert.ok(!output.join('').includes(db.password));
  } finally {
    await db.close();
  }
});

for (const scenario of [
  'absent',
  'partial',
  'unsafe',
  'complete',
  'authentication failure',
]) {
  test('read-only routing and input gate ' + scenario, async () => {
    const n = scenario === 'absent' ? 0 : scenario === 'partial' ? 2 : 3;
    const r = snapshot(n);
    if (scenario === 'unsafe') r.extra.safe_edges = false;
    const catalog = [
      [{ matches: 2 }],
      [{ matches: 0 }],
      [{ matches: n }],
      r.default_policy,
      r.roles,
      r.logins,
      [],
      [],
      [],
      r.schemas,
      [],
      r.public_database,
    ];
    const hosts = [],
      out = [];
    const codes = names.map(() => randomBytes(30).toString('base64url'));
    class Fake {
      constructor(o) {
        this.o = o;
        hosts.push(o.host);
        assert.equal(o.ssl.rejectUnauthorized, true);
      }
      async connect() {
        const i = names.indexOf(this.o.user);
        if (i >= 0) {
          assert.ok(this.o.password === codes[i]);
          if (scenario === 'authentication failure') throw Error('mock');
        }
      }
      async query(sql) {
        const q = sql.trim();
        if (q.startsWith('BEGIN')) assert.match(q, /READ ONLY$/);
        else if (q.includes('neon.project_id'))
          return { rows: [{ matches: true }] };
        else if (q.startsWith('WITH ns AS'))
          return {
            rows: [
              {
                ...r.owner,
                server_version_num: 180007,
                db_owner: this.o.user === 'owner',
                restricted: true,
                no_unsafe_memberships: true,
                no_direct_grants: true,
                owns_nothing: true,
                connects: true,
                db_create: false,
                schema_create: false,
                other_usage: false,
                temp: true,
                public_usage: true,
                readonly_default: this.o.user === names[1],
              },
            ],
          };
        else if (q.startsWith('WITH candidates AS'))
          return { rows: providerRows() };
        else if (q.startsWith('WITH app AS')) return { rows: [r.extra] };
        else if (/^(WITH|SELECT)/.test(q)) return { rows: catalog.shift() };
        else
          assert.match(q, /^(SET LOCAL|SAVEPOINT|RELEASE SAVEPOINT|ROLLBACK)/);
      }
      async end() {}
    }
    const answers = ['owner', value, ...codes.flatMap((x) => [x, x])];
    const run = () =>
      reconcile(
        async () => answers.shift(),
        Fake,
        (s) => out.push(s),
      );
    if (scenario === 'authentication failure')
      await assert.rejects(run(), /mock/);
    else assert.equal(await run(), scenario === 'complete');
    assert.ok([value, ...codes].every((x) => !out.join('').includes(x)));
    const { host, pool } = fixture;
    assert.deepEqual(
      hosts,
      scenario === 'complete'
        ? [host, pool, pool, host, host]
        : scenario === 'authentication failure'
          ? [host, pool, pool]
          : [host, pool],
    );
    if (hosts.length === 2) assert.equal(answers.length, 6);
  });
}

import { roleReview, matchesProviderRoles } from './neon-catalog.mjs';
import { diagnose } from './neon-roles.mjs';
test('owner-only PG18 role review redacts arbitrary names and classifies reserved names without changing roles', async () => {
  const db = await isolatedDatabase();
  try {
    class Local extends db.Local {
      constructor(o) {
        super({ ...o, database: 'postgres' });
        assert.equal(o.host, fixture.host);
      }
      async query(sql, args) {
        assert.match(
          sql.trim(),
          /^(BEGIN .* READ ONLY|SET LOCAL|SELECT|WITH|ROLLBACK)/,
        );
        if (sql.includes('neon.project_id'))
          return { rows: [{ matches: true }] };
        return super.query(sql, args);
      }
    }
    const result = await diagnose(
      'postgres',
      db.password,
      Local,
      fixture,
      false,
      'review',
    );
    assert.equal(result.extra_logins, 0);
    assert.equal(result.extra_nonlogins, 0);
    assert.deepEqual(result.candidates, []);
    const fake = {
      query: (sql, args) =>
        db.query(
          sql.replace(
            /SELECT a\.\* FROM pg_roles a WHERE[^]*?<>ALL\(\$1::name\[\]\)/,
            "SELECT a.oid,v.label::name AS rolname,v.login AS rolcanlogin,a.rolinherit,a.rolsuper,a.rolcreaterole,a.rolcreatedb,a.rolreplication,a.rolbypassrls,a.rolconfig FROM pg_roles a CROSS JOIN (VALUES ('private_fixture',true),('token_roles',false)) v(label,login) WHERE a.rolname=current_user",
          ),
          args,
        ),
    };
    const review = await roleReview(fake, names);
    assert.equal(review.extra_logins, 1);
    assert.equal(review.extra_nonlogins, 1);
    assert.deepEqual(
      review.candidates.map((x) => x.category),
      ['token_roles', 'unclassified'],
    );
    assert.ok(!JSON.stringify(review).includes('private_fixture'));
  } finally {
    await db.close();
  }
});

function providerRows() {
  const base = {
    login: false,
    inherit: true,
    superuser: false,
    manage: false,
    createdb: false,
    replication: false,
    bypassrls: false,
    settings: false,
    db_owner: false,
    connect: true,
    db_create: false,
    public_create: false,
    owned: 0,
    acl_dependencies: 0,
    admin_path: false,
    memberships: 0,
    inherited: 0,
  };
  return [
    {
      ...base,
      category: 'neon_extension_manager',
      edges: [
        {
          direction: 'member',
          peer: 'excluded_name',
          peer_class: 'neon_superuser',
          peer_superuser: false,
          peer_login: false,
          grantor: 'excluded_name',
          admin: true,
          inherit: true,
          set: true,
        },
      ],
    },
    { ...base, category: 'token_roles', edges: [] },
  ];
}
test('provider roles require the exact reviewed attributes and directed membership', () => {
  assert.ok(matchesProviderRoles(providerRows().reverse()));
  for (const change of [
    (r) => r.pop(),
    (r) => r.push(r[0]),
    (r) => (r[1].category = 'unclassified'),
    (r) => (r[1].login = true),
    (r) => (r[0].admin_path = true),
    (r) => r[1].owned++,
    (r) => (r[1].edges = r[0].edges),
    (r) => (r[0].edges[0].direction = 'parent'),
    (r) => (r[0].edges[0].peer_class = 'other'),
    (r) => (r[0].edges[0].set = false),
    (r) => (r[0].edges[0].grantor = 'application'),
    (r) => delete r[1].settings,
  ]) {
    const rows = providerRows();
    change(rows);
    assert.equal(matchesProviderRoles(rows), false);
  }
});

test('binding settings probe uses only pinned direct read-only owner metadata', async () => {
  const db = await isolatedDatabase();
  try {
    class Local extends db.Local {
      constructor(o) {
        super({ ...o, database: 'postgres' });
        assert.equal(o.host, fixture.host);
      }
      async query(sql, args) {
        assert.match(
          sql.trim(),
          /^(BEGIN .* READ ONLY|SET LOCAL|SELECT|WITH|ROLLBACK)/,
        );
        if (sql.includes('neon.project_id'))
          return { rows: [{ matches: true }] };
        return super.query(sql, args);
      }
    }
    const result = await diagnose(
      'postgres',
      db.password,
      Local,
      fixture,
      false,
      'settings',
    );
    assert.equal(result.settings.scram_storage, true);
    assert.equal(Object.keys(result.settings).length, 12);
    assert.ok(
      Object.values(result.settings).every(
        (x) => x === null || typeof x === 'boolean',
      ),
    );
    assert.ok(!JSON.stringify(result).includes(db.password));
  } finally {
    await db.close();
  }
});
