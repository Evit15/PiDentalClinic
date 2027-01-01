// Test-only fixture. Never accept a caller's connection string or use a volume.
import { Client } from 'pg';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
// Only the metadata is simulated. Local always forces a loopback socket.
export { verifiedProduction as fixture } from './neon-targets.mjs';

export async function isolatedDatabase({ bindingProfile = false } = {}) {
  const password = randomBytes(32).toString('hex');
  const docker = (...args) =>
    execFileSync('docker', args, {
      env: { ...process.env, POSTGRES_PASSWORD: password },
      timeout: 60000,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  const cid = docker(
    'run',
    '-d',
    '--rm',
    '--log-driver=none',
    '--tmpfs',
    '/var/lib/postgresql',
    '-e',
    'POSTGRES_PASSWORD',
    '-e',
    'POSTGRES_HOST_AUTH_METHOD=scram-sha-256',
    '-p',
    '127.0.0.1::5432',
    'postgres:18-alpine',
    ...(bindingProfile
      ? [
          '-c',
          'shared_preload_libraries=pg_stat_statements',
          '-c',
          'pg_stat_statements.track=top',
          '-c',
          'log_error_verbosity=terse',
          '-c',
          'log_min_error_statement=fatal',
          '-c',
          'password_encryption=scram-sha-256',
        ]
      : []),
  );
  let sql;
  async function close() {
    try {
      await sql?.end();
    } finally {
      docker('rm', '-f', cid);
    }
  }
  try {
    const port = Number(docker('port', cid, '5432/tcp').split(':').pop());
    if (!Number.isInteger(port) || port < 1) throw Error();
    class Local extends Client {
      constructor(options) {
        super({
          host: '127.0.0.1',
          port,
          ssl: false,
          user: options.user,
          password: options.password,
          database: options.database ?? 'postgres',
          connectionTimeoutMillis: 2500,
          query_timeout: 6000,
        });
      }
    }
    for (let i = 0; i < 60; i++) {
      sql = new Local({ user: 'postgres', password });
      try {
        await sql.connect();
        break;
      } catch {
        await sql.end().catch(() => {});
        sql = undefined;
        await delay(250);
      }
    }
    if (
      !sql ||
      (
        await sql.query(
          "SELECT current_setting('server_version_num')::int/10000 AS major",
        )
      ).rows[0].major !== 18
    )
      throw Error();
    return {
      query: sql.query.bind(sql),
      exec: sql.query.bind(sql),
      close,
      Local,
      password,
    };
  } catch {
    await close();
    throw Error('Disposable PostgreSQL 18 required');
  }
}
