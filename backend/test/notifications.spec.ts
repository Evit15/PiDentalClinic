import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  classify,
  payload,
  retrySeconds,
} from '../src/modules/notifications/worker.js';
import { content } from '../src/modules/notifications/content.js';

test('notification content uses a closed vocabulary and opaque navigation only', () => {
  const id = randomUUID();
  for (const kind of [
    'booking',
    'confirmed',
    'cancelled',
    'moved',
    'checkin',
    'assigned',
    'review',
    'approved',
    'rejected',
    'reminder',
  ]) {
    assert.deepEqual(payload(id, kind), { version: '1', id, kind });
    assert.equal(content(kind).title, 'PiDental');
    assert.doesNotMatch(content(kind).body, /\d|https?:|@/);
  }
  for (const kind of ['constructor', '__proto__', '/admin', ''])
    assert.throws(() => payload(id, kind));
});
test('permanent rejection, invalid registration and temporary retry are distinct', () => {
  assert.equal(
    classify({ code: 'messaging/registration-token-not-registered' }),
    'invalid',
  );
  assert.equal(
    classify({ code: 'messaging/mismatched-credential' }),
    'permanent',
  );
  assert.equal(classify({ code: 'messaging/server-unavailable' }), 'temporary');
  assert.deepEqual([1, 2, 3, 4, 5].map(retrySeconds), [30, 60, 120, 240, null]);
});
