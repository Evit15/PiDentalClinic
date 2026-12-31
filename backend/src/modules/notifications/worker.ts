import { randomUUID } from 'node:crypto';
import { getMessaging } from 'firebase-admin/messaging';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { content } from './content.js';

export type Outcome = 'accepted' | 'temporary' | 'invalid' | 'permanent';
export interface Delivery {
  send(token: string, id: string, kind: string): Promise<Outcome>;
}

export function classify(error: unknown): Outcome {
  const code =
    error && typeof error === 'object' && 'code' in error ? error.code : null;
  switch (code) {
    case 'messaging/registration-token-not-registered':
    case 'messaging/invalid-registration-token':
      return 'invalid';
    case 'messaging/invalid-argument':
    case 'messaging/mismatched-credential':
    case 'messaging/authentication-error':
    case 'messaging/invalid-payload':
      return 'permanent';
    default:
      return 'temporary';
  }
}

// Data only. Android resolves the opaque ID against the current account before presentation.
export function payload(id: string, kind: string) {
  content(kind);
  return { version: '1', id, kind };
}
export class FirebaseDelivery implements Delivery {
  async send(token: string, id: string, kind: string): Promise<Outcome> {
    try {
      await getMessaging().send({
        token,
        data: payload(id, kind),
        android: { priority: 'high', ttl: 60000 },
      });
      return 'accepted';
    } catch (error) {
      return classify(error);
    }
  }
}
export function retrySeconds(attempt: number) {
  return attempt >= 5 ? null : 30 * 2 ** (attempt - 1);
}

type Job = { notification_id: string; device_id: string; attempts: number };
export async function processBatch(
  db: PrismaClient,
  now: () => Date,
  provider?: Delivery,
) {
  const [row] = await db.$queryRaw<
    { created: number }[]
  >`SELECT notice_remind(${now()}::timestamptz,100) created`;
  const result = {
    created: row.created,
    accepted: 0,
    suppressed: 0,
    failed: 0,
    pending: 0,
    invalid: 0,
  };
  if (!provider) return result;
  // A crash during the final provider call must not grant a sixth attempt.
  result.failed = await db.$executeRaw`
    WITH expired AS (
      SELECT notification_id,device_id FROM push_deliveries
      WHERE state='leased' AND attempts=5 AND due<=${now()}
      ORDER BY due LIMIT 100 FOR UPDATE SKIP LOCKED
    )
    UPDATE push_deliveries d SET state='failed',lease=NULL FROM expired e
    WHERE (d.notification_id,d.device_id)=(e.notification_id,e.device_id)`;
  for (let i = 0; i < 20; i++) {
    const lease = randomUUID(),
      time = now();
    const [job] = await db.$queryRaw<Job[]>`
 WITH next AS (
 SELECT notification_id,device_id FROM push_deliveries
 WHERE state IN ('pending','leased') AND attempts<5 AND due<=${time}
 ORDER BY due,notification_id,device_id LIMIT 1 FOR UPDATE SKIP LOCKED)
 UPDATE push_deliveries d SET state='leased',lease=${lease}::uuid,
 due=${new Date(+time + 90000)}, attempts=least(5,d.attempts+1)
 FROM next WHERE (d.notification_id,d.device_id)=(next.notification_id,next.device_id)
 RETURNING d.notification_id,d.device_id,d.attempts`;
    if (!job) break;
    const { notification_id: id, device_id: deviceId, attempts } = job;
    const [target] = await db.$queryRaw<{ token: string; kind: string }[]>`
 SELECT d.token,n.kind FROM notifications n JOIN push_devices d ON d.user_id=n.user_id
 LEFT JOIN appointments a ON n.appointment_id=a.id
 LEFT JOIN walk_in_arrivals w ON n.arrival_id=w.id
 LEFT JOIN link_requests l ON n.request_id=l.id
 WHERE n.id=${id}::uuid AND d.id=${deviceId}::uuid
 AND EXISTS(SELECT FROM notice_audience(n.clinic_id,n.kind,coalesce(n.appointment_id,n.arrival_id,n.request_id)) b WHERE b.recipient=n.user_id)
 AND NOT EXISTS(SELECT FROM push_preferences p WHERE p.user_id=n.user_id AND NOT p.enabled AND p.category=
 CASE WHEN n.kind='reminder' THEN 'reminders' WHEN n.kind IN ('checkin','assigned') THEN 'queue'
 WHEN n.request_id IS NOT NULL THEN 'access' ELSE 'appointments' END)
 AND CASE n.kind
 WHEN 'reminder' THEN EXISTS(SELECT FROM notice_schedule s WHERE s.event_key=n.event_key AND s.recipient=n.user_id AND s.start>${time} AND s.due<=${time}
 AND NOT EXISTS(SELECT FROM notice_schedule newer WHERE newer.recipient=s.recipient AND newer.appointment_id=s.appointment_id AND newer.due>s.due AND newer.due<=${time}))
 WHEN 'booking' THEN a.status='PENDING'
 WHEN 'review' THEN l.status='PENDING'
 WHEN 'assigned' THEN w.status='ASSIGNED' AND n.event_key=concat_ws('/',n.kind,w.id,w.version)
 WHEN 'checkin' THEN a.status='CHECKED_IN'
 WHEN 'moved' THEN a.status IN ('PENDING','CONFIRMED') AND n.event_key=concat_ws('/',n.kind,a.id,a.version)
 WHEN 'confirmed' THEN a.status='CONFIRMED' AND n.event_key=concat_ws('/',n.kind,a.id,a.version)
 ELSE true END`;
    let outcome: Outcome | 'suppressed' = 'suppressed';
    if (target) {
      let timer: NodeJS.Timeout | undefined;
      try {
        outcome = await Promise.race([
          provider.send(target.token, id, target.kind),
          new Promise<Outcome>((resolve) => {
            timer = setTimeout(() => resolve('temporary'), 15000);
          }),
        ]);
      } catch (error) {
        outcome = classify(error);
      } finally {
        clearTimeout(timer);
      }
    }
    const delay = retrySeconds(attempts);
    const state =
      outcome === 'temporary' && delay
        ? 'pending'
        : outcome === 'accepted' || outcome === 'suppressed'
          ? outcome
          : 'failed';
    if (outcome === 'invalid') {
      await db.pushDevice.deleteMany({
        where: {
          id: deviceId,
          deliveries: { some: { notificationId: id, lease } },
        },
      });
      result.invalid++;
    } else {
      const changed = await db.pushDelivery.updateMany({
        where: { notificationId: id, deviceId, lease },
        data: {
          state,
          lease: null,
          due: new Date(+now() + (delay ?? 0) * 1000),
        },
      });
      result[state] += changed.count;
    }
  }
  return result;
}
