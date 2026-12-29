import { config } from 'dotenv';
import { readEnvironment } from '../common/environment.js';
import { Database } from './database.js';

async function check() {
  config({ quiet: true });
  const db = new Database(readEnvironment(process.env).databaseUrl);
  try {
    await db.check();
    console.log('Database check passed');
  } finally {
    await db.onApplicationShutdown();
  }
}
check().catch(() => {
  console.error('Database check failed. Check DATABASE_URL and connectivity.');
  process.exitCode = 1;
});
