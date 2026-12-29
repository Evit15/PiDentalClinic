import { config } from 'dotenv';

export function runtimeSettings() {
  const local: NodeJS.ProcessEnv = {};
  if (process.env.NODE_ENV !== 'test')
    config({ quiet: true, processEnv: local });
  const runtime = readEnvironment({
    NODE_ENV: process.env.NODE_ENV ?? local.NODE_ENV,
    PORT: process.env.PORT ?? local.PORT,
    DATABASE_URL: process.env.DATABASE_URL ?? local.DATABASE_URL,
  });
  if (runtime.mode === 'test') {
    const url = new URL(runtime.databaseUrl ?? '');
    if (
      process.env.NODE_ENV !== 'test' ||
      url.hostname !== '127.0.0.1' ||
      url.pathname !== '/auth_test' ||
      url.search ||
      !url.port ||
      process.env.FIREBASE_PROJECT_ID !== 'demo-pidental-test' ||
      process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099' ||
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
  if (
    process.env.FIREBASE_AUTH_EMULATOR_HOST ||
    local.FIREBASE_AUTH_EMULATOR_HOST
  )
    throw new Error('Emulator restricted to tests');
  const auth = {
    production: runtime.mode === 'production',
    credentialsFile:
      process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      local.GOOGLE_APPLICATION_CREDENTIALS,
    projectId: process.env.FIREBASE_PROJECT_ID || local.FIREBASE_PROJECT_ID,
  };
  return { ...runtime, auth };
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
