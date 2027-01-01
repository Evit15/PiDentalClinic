// Not included in the production build or Docker image.
import { readFileSync } from 'node:fs';
import { BookingClock } from '../src/modules/appointments/service.js';
import { createApp } from '../src/app.js';
import { runtimeSettings } from '../src/common/environment.js';

const settings = runtimeSettings();
if (settings.mode !== 'test') throw new Error('Expected test configuration');
const app = await createApp(settings);
// Only the isolated harness writes this clock. Never expose a network control.
const file = process.env.TEST_BOOKING_CLOCK;
if (file) {
  // Bearer and staff-session controllers register separate clock providers.
  for (const clock of app.get(BookingClock, { each: true })) {
    clock.now = () => new Date(readFileSync(file, 'utf8').trim());
  }
}
app.enableShutdownHooks(['SIGINT', 'SIGTERM'], { useProcessExit: true });
await app.listen(settings.port, '127.0.0.1');
