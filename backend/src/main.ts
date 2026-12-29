import { config } from 'dotenv';
import { createApp } from './app.js';
import { readEnvironment } from './common/environment.js';

async function start() {
  config({ quiet: true });
  const settings = readEnvironment(process.env);
  const app = await createApp(settings);
  app.enableShutdownHooks(['SIGINT', 'SIGTERM']);
  await app.listen(settings.port, '0.0.0.0');
  console.log(JSON.stringify({ event: 'listening', port: settings.port }));
}

start().catch(() => {
  console.error(JSON.stringify({ event: 'startup_failed', severity: 'ERROR' }));
  process.exitCode = 1;
});
