import { defineConfig } from 'prisma/config';
import { assertDisposableMigration } from './src/common/environment.js';

// Ordinary CLI commands never receive persistent credentials.
const raw = process.env.MIGRATION_DATABASE_URL;
let url: string | undefined;
if (raw && !process.argv.some((a) => ['generate', 'validate'].includes(a))) {
  assertDisposableMigration(raw, process.env, process.argv);
  url = raw;
}
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  ...(url ? { datasource: { url } } : {}),
});
