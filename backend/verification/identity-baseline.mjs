// Development only. Never emit connection options, row contents or identifiers.
import pg from 'pg';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const sha = (v) => createHash('sha256').update(v).digest('hex');
const migration = '20261231193000_staff_identity';
const after = process.argv[2] === 'after';
async function verify(key) {
  const c = new pg.Client({
    connectionString: process.env[key],
    connectionTimeoutMillis: 10000,
    statement_timeout: 15000,
  });
  await c.connect();
  try {
    const sql = async (q) => (await c.query(q)).rows;
    await sql('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const [t] = await sql(
      "select current_setting('neon.project_id') project,current_setting('neon.branch_id') branch,current_database() db,now() moment",
    );
    assert(
      t.project === 'gentle-band-38891252' &&
        t.branch === 'br-quiet-recipe-br6bc6e1' &&
        t.db === 'neondb',
    );
    if (process.argv.includes('--approved-window')) {
      const point = Date.parse('2026-12-31T12:17:10Z');
      assert(
        t.moment.getTime() >= Date.parse('2026-12-31T12:18:00Z') &&
          t.moment.getTime() - point < 6 * 3600000,
      );
      assert(
        sha(
          readFileSync('prisma/migrations/' + migration + '/migration.sql'),
        ) ===
          'b419a5a503deca0f1e9cb319798907e03891309d59876e35c6aea08aa9a1df3c',
      );
    }
    const history = await sql(
      'select migration_name,checksum,finished_at,rolled_back_at from _prisma_migrations order by migration_name',
    );
    const files = readdirSync('prisma/migrations')
      .filter((n) => /^\d/.test(n) && (after || n !== migration))
      .sort();
    assert(files.length === history.length);
    for (const [i, name] of files.entries()) {
      const r = history[i];
      assert(
        r.migration_name === name &&
          r.finished_at &&
          !r.rolled_back_at &&
          r.checksum ===
            sha(readFileSync('prisma/migrations/' + name + '/migration.sql')),
      );
    }
    const tables = await sql(
      "select tablename from pg_tables where schemaname='public' and tablename<>'_prisma_migrations' order by tablename",
    );
    const newTables = [
      'local_policies',
      'staff_credentials',
      'web_sessions',
      'auth_throttle',
      'security_events',
      'recovery_codes',
    ];
    const prior = tables
      .map((x) => x.tablename)
      .filter((n) => !newTables.includes(n));
    assert(prior.length === 54 && tables.length === 54 + (after ? 6 : 0));
    const statements = prior.map((n) => {
      assert(/^[a-z_0-9]+$/.test(n));
      return `select '${n}' as name,count(*) as total,md5(string_agg(h,'' order by h)) as digest from (select md5((to_jsonb(r)-'force_local_mfa')::text) h from "${n}" r) z`;
    });
    const data = await sql(statements.join(' UNION ALL ') + ' ORDER BY name');
    const counts = Object.fromEntries(
      data.filter((r) => r.total !== '0').map((r) => [r.name, r.total]),
    );
    const [check] = await sql(
      `select count(*) filter(where i.user_id is null or i.firebase_project_id<>'examplegcm123' or trim(i.firebase_uid)='') invalid,count(*)-count(distinct (i.firebase_project_id,i.firebase_uid)) duplicate from users u left join firebase_identities i on u.id=i.user_id`,
    );
    assert(check.invalid === '0' && check.duplicate === '0');
    const [bad] = await sql(
      "select (select count(*) from pg_constraint where connamespace='public'::regnamespace and not convalidated)+(select count(*) from pg_index where not indisvalid) n",
    );
    assert(bad.n === '0');
    if (after)
      await (await import('./staff-integrity.mjs')).staffIntegrity(sql);
    const hash = sha(JSON.stringify(data));
    if (process.argv.includes('--approved-window')) {
      assert(history.length === (after ? 18 : 17));
      assert(
        hash ===
          '378e9e1d3e7507ccbb439dc70cc7a77398c51adeb1350bd7d6b5c8ffc71c3642',
      );
      const triggers = await sql(
        "select pg_get_triggerdef(t.oid) definition,t.tgenabled,pg_get_functiondef(t.tgfoid) body from pg_trigger t join pg_class r on r.oid=t.tgrelid where r.relnamespace='public'::regnamespace and not t.tgisinternal and tgname<>'security_events_immutable' order by relname,tgname",
      );
      const fingerprint = sha(JSON.stringify(triggers));
      console.log('Existing triggers', triggers.length, fingerprint);
      if (process.env.PRIOR_GUARDS)
        assert(process.env.PRIOR_GUARDS === fingerprint);
      if (after) console.log('Applied UTC', history.at(-1).finished_at);
    }
    console.log(
      key,
      t.moment,
      history.length,
      'checksums verified',
      counts,
      hash,
    );
    return hash;
  } finally {
    await c.end();
  }
}
try {
  assert(
    (await verify('DATABASE_URL')) === (await verify('MIGRATION_DATABASE_URL')),
  );
} catch (e) {
  console.error('Integrity verification stopped', e.code ?? 'mismatch');
  process.exitCode = 1;
}
