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
