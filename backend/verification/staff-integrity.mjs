import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
export async function staffIntegrity(sql) {
  const names =
    "'staff_credentials','web_sessions','recovery_codes','auth_throttle','security_events','local_policies'";
  const checks = await sql(
    `select contype,count(*) n from pg_constraint c join pg_class r on r.oid=c.conrelid where relname in (${names}) and convalidated and contype in ('p','f','c') group by contype order by contype`,
  );
  assert.deepEqual(checks, [
    { contype: 'c', n: '5' },
    { contype: 'f', n: '9' },
    { contype: 'p', n: '6' },
  ]);
  const [indexes] = await sql(
    `select count(*) n,count(*) filter(where indisunique) u from pg_index i join pg_class r on r.oid=i.indrelid where relname in (${names}) and indisvalid and indisready`,
  );
  assert.deepEqual(indexes, { n: '15', u: '9' });
  const [guard] = await sql(
    "select prosrc from pg_trigger t join pg_proc p on t.tgfoid=p.oid where tgname='security_events_immutable' and tgenabled='O' and tgtype=58",
  );
  const source = readFileSync(
    'prisma/migrations/20261231193000_staff_identity/migration.sql',
    'utf8',
  );
  assert(guard && source.includes('$$' + guard.prosrc + '$$'));
  const [empty] = await sql(
    'select ' +
      names
        .replaceAll("'", '')
        .split(',')
        .map((name) => '(select count(*) from ' + name + ')')
        .join('+') +
      ' n',
  );
  assert(empty.n === '0');
  console.log(
    'PASS 6 empty tables, 20 validated constraints, 15 indexes and immutable audit trigger',
  );
}
