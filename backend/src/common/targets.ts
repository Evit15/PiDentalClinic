import { checkCredentialSource } from './keyless.js';
import { Client } from 'pg';
export type Target = {
  project: string;
  branch: string;
  database: string;
  host: string;
  firebase: string;
  origin: string;
};
export const development: Target = {
  project: 'gentle-band-38891252',
  branch: 'br-quiet-recipe-br6bc6e1',
  database: 'neondb',
  host: 'ep-polished-sky-brzuw8ps.c-6.ap-southeast-1.aws.neon.tech',
  firebase: 'examplegcm123',
  origin: 'http://localhost:5173',
};
// Approved identity only. Keep the runtime disabled until the remaining pins are verified.
export const productionDatabase = Object.freeze({
  project: 'old-boat-02048738',
  branch: 'br-broad-field-brbm4cjm',
  database: 'neondb',
  host: 'ep-sweet-cell-br696yem.c-6.ap-southeast-1.aws.neon.tech',
});
export const productionFirebase = 'first-scarab-454506-e4';
export const production: Target | undefined = undefined;
export function targets(env: NodeJS.ProcessEnv, approved = production) {
  const prod = env.APP_ENV === 'production';
  const t = prod ? approved : development;
  if (
    !t ||
    (!prod && env.APP_ENV !== 'development') ||
    env.NODE_ENV === 'test' ||
    (prod &&
      (Object.entries(productionDatabase).some(
        ([key, value]) => t[key as keyof Target] !== value,
      ) ||
        t.firebase !== productionFirebase ||
        env.NODE_ENV !== 'production' ||
        !/^https:\/\/[a-z0-9.-]+$/.test(t.origin) ||
        ['project', 'branch', 'firebase', 'host'].some(
          (k) => t[k as keyof Target] === development[k as keyof Target],
        )))
  )
    throw Error('Unapproved product environment');
  if (
    env.FIREBASE_PROJECT_ID !== t.firebase ||
    env.STAFF_ORIGIN !== t.origin ||
    env.FIREBASE_AUTH_EMULATOR_HOST ||
    env.TEST_DATABASE_URL ||
    env.TEST_BOOKING_CLOCK ||
    env.FIREBASE_CONFIG ||
    (env.NOTIFICATION_PUSH && env.NOTIFICATION_PUSH !== 'fcm')
  )
    throw Error('Invalid service configuration');
  checkCredentialSource(env, t.firebase);
  for (const key of ['STAFF_TOTP_KEY', 'LINK_HMAC_KEY']) {
    const value = env[key];
    if (
      (prod || value !== undefined) &&
      (!value || !/^[a-f0-9]{64}$/i.test(value) || /^(.{2})\1+$/i.test(value))
    )
      throw Error('Invalid ' + key);
  }
  if (
    prod &&
    env.STAFF_TOTP_KEY?.toLowerCase() === env.LINK_HMAC_KEY?.toLowerCase()
  )
    throw Error('Separate keys required');
  const urls = [env.DATABASE_URL, env.MIGRATION_DATABASE_URL].map((raw, i) => {
    if (!raw || !URL.canParse(raw)) throw Error('Missing database target');
    const u = new URL(raw);
    const host = i ? t.host : t.host.replace('.', '-pooler.');
    if (
      !['postgres:', 'postgresql:'].includes(u.protocol) ||
      u.hostname !== host ||
      u.pathname !== '/' + t.database ||
      !u.username ||
      (prod && u.username !== (i ? 'pidental_inspect' : 'pidental_runtime')) ||
      !u.password ||
      u.hash ||
      (u.port && u.port !== '5432') ||
      !['require', 'verify-full'].includes(
        u.searchParams.get('sslmode') ?? '',
      ) ||
      [...u.searchParams.keys()].some(
        (k) =>
          !['sslmode', 'channel_binding'].includes(k) ||
          u.searchParams.getAll(k).length !== 1,
      ) ||
      (u.searchParams.has('channel_binding') &&
        u.searchParams.get('channel_binding') !== 'require')
    )
      throw Error('Unexpected database target');
    u.searchParams.set('sslmode', 'verify-full');
    return u.href;
  });
  if (
    prod &&
    decodeURIComponent(new URL(urls[0]).password) ===
      decodeURIComponent(new URL(urls[1]).password)
  )
    throw Error('Separate database passwords required');
  return { t, urls };
}
export async function verifyTargets({ t, urls }: ReturnType<typeof targets>) {
  for (const connectionString of urls) {
    const client = new Client({
      connectionString,
      enableChannelBinding: true,
      connectionTimeoutMillis: 8000,
      query_timeout: 5000,
    });
    try {
      await client.connect();
      const {
        rows: [r],
      } = await client.query(
        "SELECT current_setting('neon.project_id',true) project,current_setting('neon.branch_id',true) branch,current_database() db, current_setting('server_version_num')::int / 10000 AS major, current_user as effective_role, session_user as login_role",
      );
      if (
        r.major !== 18 ||
        r.project !== t.project ||
        r.branch !== t.branch ||
        r.db !== t.database ||
        (t !== development &&
          (r.login_role !== new URL(connectionString).username ||
            r.effective_role !== r.login_role))
      )
        throw Error();
    } catch {
      throw Error('Database identity verification failed');
    } finally {
      await client.end();
    }
  }
}
