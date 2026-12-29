import { runtimeSettings } from '../common/environment.js';
import { Database } from './database.js';

async function check() {
  const db = new Database(runtimeSettings().databaseUrl);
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
