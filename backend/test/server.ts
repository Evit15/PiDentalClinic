// Not included in the production build or Docker image.
import { createApp } from '../src/app.js';
import { runtimeSettings } from '../src/common/environment.js';

const settings = runtimeSettings();
if (settings.mode !== 'test') throw new Error('Expected test configuration');
const app = await createApp(settings);
app.enableShutdownHooks(['SIGINT', 'SIGTERM'], { useProcessExit: true });
await app.listen(settings.port, '127.0.0.1');
