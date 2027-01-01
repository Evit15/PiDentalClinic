import { createApp } from './app.js';
import { verifiedSettings } from './common/environment.js';

async function start() {
  const settings = await verifiedSettings();
  if (settings.mode === 'test') throw new Error('Use the isolated test runner');
  const app = await createApp(settings);
  app.enableShutdownHooks(['SIGINT', 'SIGTERM'], { useProcessExit: true });
  await app.listen(settings.port, '0.0.0.0');
  console.log(JSON.stringify({ event: 'listening', port: settings.port }));
}

start().catch(() => {
  console.error(JSON.stringify({ event: 'startup_failed', severity: 'ERROR' }));
  process.exitCode = 1;
});
