import { isUUID } from 'class-validator';
import { Database } from './database/database.js';
import { runtimeSettings } from './common/environment.js';
import { bootstrap } from './modules/roles/bootstrap.js';

async function run() {
  if (runtimeSettings().mode !== 'test') throw new Error();
  const [id, name, confirm, ...rest] = process.argv.slice(2);
  if (
    !isUUID(id) ||
    !name?.trim() ||
    name.length > 120 ||
    confirm !== '--confirm-initial-admin' ||
    rest.length
  )
    throw new Error();
  const db = new Database(runtimeSettings().databaseUrl);
  try {
    if (!db.client) throw new Error();
    await bootstrap(db.client, id, name.trim());
    console.log('Initial setup recorded. Existing grants were not changed.');
  } finally {
    await db.onApplicationShutdown();
  }
}
run().catch(() => {
  console.error(
    'Bootstrap refused. Check target, existing authenticated UUID and original setup parameters.',
  );
  process.exitCode = 1;
});
