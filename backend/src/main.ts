import { config } from 'dotenv';
import { createApp } from './app.js';
import { runtimeSettings } from './common/environment.js';

async function start() {
  const settings = runtimeSettings();
  if (settings.mode === 'test') throw new Error('Use the isolated test runner');
  if (settings.mode === 'development') {
    const local: NodeJS.ProcessEnv = {};
    config({ path: ['.env', '.env.link'], quiet: true, processEnv: local });
    for (const k of ['LINK_HMAC_KEY', 'LINK_CLINIC_CODE'])
      if (local[k]) process.env[k] ??= local[k];
  }
  const app = await createApp(settings);
  app.enableShutdownHooks(['SIGINT', 'SIGTERM'], { useProcessExit: true });
  await app.listen(settings.port, '0.0.0.0');
  console.log(JSON.stringify({ event: 'listening', port: settings.port }));
}

start().catch(() => {
  console.error(JSON.stringify({ event: 'startup_failed', severity: 'ERROR' }));
  process.exitCode = 1;
});
