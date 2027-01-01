import { recoverAdmin } from './modules/staff/recover.js';
import { isUUID } from 'class-validator';
import { Database } from './database/database.js';
import { verifiedSettings } from './common/environment.js';
import { firstAdmin } from './modules/staff/invite.js';
import { hashPassword, opaque } from './modules/staff/security.js';
async function run() {
  const [
    environment,
    project,
    branch,
    database,
    code,
    name,
    username,
    display,
    confirm,
    ...extra
  ] = process.argv.slice(2);
  const settings = await verifiedSettings();
  const recover =
    confirm === '--recover-verified-admin' &&
    name === 'VERIFIED_LOSS' &&
    isUUID(username) &&
    display === 'AUTHORIZED';
  if (
    !process.stdout.isTTY ||
    environment !== settings.mode ||
    !project ||
    !branch ||
    !database ||
    code !== 'primary' ||
    !name?.trim() ||
    name.length > 120 ||
    !display ||
    (!recover && confirm !== '--create-first-admin') ||
    extra.length
  )
    throw Error();
  const db = new Database(settings.databaseUrl);
  try {
    const password = opaque(),
      hash = await hashPassword(password);
    if (!db.client) throw Error();
    await db.client.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<
        { project: string; branch: string; db: string }[]
      >`SELECT current_setting('neon.project_id',true) project,current_setting('neon.branch_id',true) branch,current_database() db`;
      if (
        row.db !== database ||
        row.project !== project ||
        row.branch !== branch
      )
        throw Error();
      if (recover) return recoverAdmin(tx, code, username, hash);
      await firstAdmin(tx, code, name, username, display, hash);
    });
    process.stdout.write(
      (recover ? 'Recovery (1 hour): ' : 'One-time password (24 hours): ') +
        password +
        '\n',
    );
  } finally {
    await db.onApplicationShutdown();
  }
}
run().catch(() => {
  console.error('Initial setup refused. Verify target and eligibility.');
  process.exitCode = 1;
});
