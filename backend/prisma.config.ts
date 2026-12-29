import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';
import { postgresUrl } from './src/common/environment.js';

config({ quiet: true });
const url = process.env.MIGRATION_DATABASE_URL;
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Never fall back to the runtime connection for migration commands.
  ...(url
    ? { datasource: { url: postgresUrl(url, 'MIGRATION_DATABASE_URL') } }
    : {}),
});
