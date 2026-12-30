import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  blocking,
  localDay,
  horizon,
  overlaps,
} from '../src/modules/appointments/policy.js';
test('clinic calendar flips at 17 UTC with inclusive day 30', () => {
  const now = new Date('2026-12-31T17:00:00Z');
  assert.equal(localDay(now), '2027-01-01');
  assert.ok(horizon('2027-01-31', now));
  assert.ok(!horizon('2027-02-01', now));
  assert.ok(!horizon('2026-12-31', now));
});
test('half open reservations and blocking policy', () => {
  const span = (a: number, b: number) => ({
    start: new Date(a),
    end: new Date(b),
  });
  assert.ok(!overlaps(span(0, 30), span(30, 60)));
  assert.ok(overlaps(span(15, 45), span(0, 30)));
  assert.ok(overlaps(span(10, 20), span(0, 90)));
  assert.deepEqual(blocking, [
    'PENDING',
    'CONFIRMED',
    'CHECKED_IN',
    'IN_PROGRESS',
    'COMPLETED',
  ]);
});
