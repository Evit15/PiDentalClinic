import { runtimeCredential } from './keyless.js';
import { targets, verifyTargets } from './targets.js';
import { config } from 'dotenv';

export function runtimeSettings() {
  const local: NodeJS.ProcessEnv = {};
  if (
    process.env.APP_ENV === undefined &&
    process.env.NODE_ENV !== 'test' &&
    process.env.NODE_ENV !== 'production'
  )
    config({ path: ['.env', '.env.link'], quiet: true, processEnv: local });
  const env = { ...local, ...process.env };
  const runtime = readEnvironment({
    NODE_ENV: process.env.NODE_ENV ?? local.NODE_ENV,
    PORT: process.env.PORT ?? local.PORT,
    DATABASE_URL: process.env.DATABASE_URL ?? local.DATABASE_URL,
  });
  if (runtime.mode === 'test') {
    const url = new URL(runtime.databaseUrl ?? '');
    if (
      env.APP_ENV !== 'test' ||
      process.env.NODE_ENV !== 'test' ||
      url.hostname !== '127.0.0.1' ||
      url.pathname !== '/auth_test' ||
      url.search ||
      url.hash ||
      (env.MIGRATION_DATABASE_URL &&
        env.MIGRATION_DATABASE_URL !== runtime.databaseUrl) ||
      !url.port ||
      process.env.FIREBASE_PROJECT_ID !== 'demo-pidental-test' ||
      process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099' ||
      process.env.FIREBASE_RUNTIME_ACCOUNT ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS
    )
      throw new Error('Unsafe automated test settings');
    return {
      ...runtime,
      auth: {
        production: false,
        emulated: true,
        projectId: process.env.FIREBASE_PROJECT_ID,
      },
    };
  }
  const pair = targets(env);
  for (const k of [
    'FIREBASE_RUNTIME_ACCOUNT',
    'STAFF_ORIGIN',
    'STAFF_TOTP_KEY',
    'LINK_HMAC_KEY',
    'LINK_CLINIC_CODE',
  ])
    if (env[k]) process.env[k] = env[k];
  process.env.APP_ENV = env.APP_ENV;
  return {
    ...runtime,
    mode: env.APP_ENV!,
    databaseUrl: pair.urls[0],
    pair,
    auth: {
      production: env.APP_ENV === 'production',
      projectId: pair.t.firebase,
      credentialsFile: env.GOOGLE_APPLICATION_CREDENTIALS,
    },
  };
}

export async function verifiedSettings() {
  const settings = runtimeSettings();
  if ('pair' in settings && settings.pair) {
    await verifyTargets(settings.pair);
    const account = process.env.FIREBASE_RUNTIME_ACCOUNT;
    if (account)
      return {
        ...settings,
        auth: {
          ...settings.auth,
          credential: await runtimeCredential(
            settings.pair.t.firebase,
            account,
          ),
        },
      };
  }
  return settings;
}

export function migrationUrl(value: string) {
  const url = new URL(postgresUrl(value, 'MIGRATION_DATABASE_URL'));
  if (
    url.hostname.split('.')[0].endsWith('-pooler') ||
    url.searchParams.get('pgbouncer') === 'true'
  ) {
    throw new Error('MIGRATION_DATABASE_URL requires a direct connection');
  }
  return value;
}

export function postgresUrl(value: string, name: string): string {
  if (URL.canParse(value)) {
    const parsed = new URL(value);
    if (
      ['postgresql:', 'postgres:'].includes(parsed.protocol) &&
      parsed.hostname &&
      parsed.pathname.length > 1 &&
      !parsed.hash
    )
      return value;
  }
  throw new Error('Invalid ' + name);
}

export function readEnvironment(env: NodeJS.ProcessEnv) {
  const mode = env.NODE_ENV ?? 'development';
  if (!['development', 'production', 'test'].includes(mode))
    throw new Error('Invalid NODE_ENV');
  const port = env.PORT ?? '8080';
  if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535)
    throw new Error('Invalid PORT');
  if (mode === 'production' && !env.DATABASE_URL)
    throw new Error('Missing DATABASE_URL');
  return {
    mode,
    port: Number(port),
    databaseUrl: env.DATABASE_URL
      ? postgresUrl(env.DATABASE_URL, 'DATABASE_URL')
      : undefined,
  };
}

export function assertDisposableMigration(
  raw: string,
  env: NodeJS.ProcessEnv,
  args: string[],
) {
  const u = new URL(migrationUrl(raw));
  if (
    env.APP_ENV !== 'test' ||
    env.NODE_ENV !== 'test' ||
    u.hostname !== '127.0.0.1' ||
    !u.port ||
    u.search ||
    !['/auth_test', '/postgres'].includes(u.pathname) ||
    args.some((a) => ['reset', 'push', 'dev'].includes(a))
  )
    throw Error('Only disposable test databases allowed');
}
