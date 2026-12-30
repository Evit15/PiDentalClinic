import { runtimeSettings } from '../src/common/environment.js';
import { Database } from '../src/database/database.js';
import { bootstrap } from '../src/modules/roles/bootstrap.js';
const settings = runtimeSettings();
if (settings.mode !== 'test') throw new Error();
const db = new Database(settings.databaseUrl);
try {
  await bootstrap(db.client!, process.argv[2], 'Clinic B', 'secondary');
} finally {
  await db.onApplicationShutdown();
}
