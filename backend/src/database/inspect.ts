// Read-only preparation for a separate, exact migration approval.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { Client } from 'pg';
import { verifiedSettings } from '../common/environment.js';

async function inspect() {
  const settings = await verifiedSettings();
  if (!('pair' in settings) || process.argv.length !== 2) throw Error();
  const { urls, t } = settings.pair;
  const root = 'prisma/migrations';
  const files = readdirSync(root, { withFileTypes: true })
    .filter((f) => f.isDirectory())
    .map((f) => f.name)
    .sort();
  const manifest = files.map((id) => ({
    id,
    sha256: createHash('sha256')
      .update(readFileSync(root + '/' + id + '/migration.sql'))
      .digest('hex'),
  }));
  const counts = [];
  for (const connectionString of urls) {
    const client = new Client({
      connectionString,
      enableChannelBinding: true,
      connectionTimeoutMillis: 8000,
      query_timeout: 8000,
    });
    try {
      await client.connect();
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const {
        rows: [row],
      } = await client.query(
        "SELECT current_setting('neon.project_id',true) project,current_setting('neon.branch_id',true) branch,current_database() db,to_regclass('public._prisma_migrations') history",
      );
      if (
        row.project !== t.project ||
        row.branch !== t.branch ||
        row.db !== t.database
      )
        throw Error();
      if (!row.history) {
        const { rows } = await client.query(
          "SELECT 1 FROM pg_catalog.pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema') LIMIT 1",
        );
        if (rows.length || settings.mode !== 'production') throw Error();
        counts.push(0);
      } else {
        const { rows } = await client.query(
          'SELECT migration_name,checksum,finished_at,rolled_back_at FROM public._prisma_migrations ORDER BY migration_name',
        );
        if (
          rows.some(
            (r, i) =>
              !r.finished_at ||
              r.rolled_back_at ||
              r.migration_name !== manifest[i]?.id ||
              r.checksum !== manifest[i]?.sha256,
          )
        )
          throw Error();
        counts.push(rows.length);
      }
      await client.query('ROLLBACK');
    } finally {
      await client.end();
    }
  }
  if (counts[0] !== counts[1]) throw Error();
  console.log(
    JSON.stringify({
      environment: settings.mode,
      project: t.project,
      branch: t.branch,
      database: t.database,
      applied: counts[0],
      pending: manifest.slice(counts[0]),
    }),
  );
}
inspect().catch(() => {
  console.error('Target or migration history not verified');
  process.exitCode = 1;
});
