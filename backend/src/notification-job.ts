import 'reflect-metadata';
import { getApp } from 'firebase-admin/app';
import { verifiedSettings } from './common/environment.js';
import { Database } from './database/database.js';
import { FirebaseVerifier } from './modules/auth/firebase.js';
import {
  FirebaseDelivery,
  processBatch,
} from './modules/notifications/worker.js';

async function run() {
  const settings = await verifiedSettings();
  const db = new Database(settings.databaseUrl);
  let verifier: FirebaseVerifier | undefined;
  try {
    if (!db.client) throw new Error();
    let provider: FirebaseDelivery | undefined;
    if (process.env.NOTIFICATION_PUSH === 'fcm') {
      if (settings.mode === 'test') throw new Error();
      verifier = new FirebaseVerifier(settings.auth);
      const project = getApp().options.projectId;
      if (
        !project ||
        (settings.mode === 'development'
          ? project !== 'examplegcm123'
          : project === 'examplegcm123' || project !== settings.auth.projectId)
      )
        throw new Error();
      provider = new FirebaseDelivery();
    }
    console.log(await processBatch(db.client, () => new Date(), provider));
  } finally {
    await verifier?.onApplicationShutdown();
    await db.onApplicationShutdown();
  }
}
void run().catch(() => {
  console.error('Notification batch failed');
  process.exitCode = 1;
});
