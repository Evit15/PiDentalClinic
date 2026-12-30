import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waitSeconds } from '../src/modules/appointments/daily.js';
import {
  accepts,
  rules,
  type Operation,
} from '../src/modules/appointments/operations.js';
import { ArrivalStatus } from '../src/generated/prisma/client.js';
test('actual waiting duration clamps skew and stops at start', () => {
  const now = new Date(90000);
  assert.equal(waitSeconds(null, null, now), null);
  assert.equal(waitSeconds(new Date(91000), null, now), 0);
  assert.equal(waitSeconds(new Date(1000), new Date(61000), now), 60);
});
test('walk-in transition matrix', () => {
  for (const s of Object.values(ArrivalStatus)) {
    assert.deepEqual(
      (Object.keys(rules) as Operation[]).filter((op) => accepts(s, op)),
      s === 'WAITING'
        ? ['assign', 'void']
        : s === 'ASSIGNED'
          ? ['reassign', 'unassign', 'start', 'void']
          : s === 'IN_PROGRESS'
            ? ['complete']
            : [],
    );
  }
});
