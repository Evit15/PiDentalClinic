import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calendar,
  midnight,
  effective,
  candidates,
  ordered,
  absolute,
} from '../src/modules/scheduling/engine.js';
const span = (startMinute: number, endMinute: number) => ({
  startMinute,
  endMinute,
});
const base = midnight('2026-01-05');
test('clinic Monday, leap day, end of local day and invalid dates', () => {
  assert.equal(calendar('2026-01-05').getUTCDay(), 1);
  assert.equal(new Date(base).toISOString(), '2026-01-04T17:00:00.000Z');
  assert.equal(
    absolute(base, span(0, 1440)).end.toISOString(),
    '2026-01-05T17:00:00.000Z',
  );
  calendar('2024-02-29');
  for (const date of ['2025-02-29', '2026-13-01', '2026-01-1'])
    assert.throws(() => calendar(date));
});
test('bounds, adjacency and overlapping leave', () => {
  for (const invalid of [
    span(-1, 10),
    span(5, 5),
    span(5, 1),
    span(1, 1441),
    span(0.1, 4),
  ])
    assert.throws(() => ordered([invalid]));
  assert.throws(() =>
    effective([], 'BLOCK_INTERVALS', [span(1, 4), span(3, 6)]),
  );
  assert.deepEqual(effective([span(5, 8), span(0, 5)]), [span(0, 8)]);
});
test('exceptions, breaks and exact aligned starts with injected instant', () => {
  const hours = [span(480, 720), span(780, 810)];
  assert.deepEqual(effective(hours, 'FULL_DAY_OFF'), []);
  assert.deepEqual(effective([], 'REPLACE_DAY_SCHEDULE', hours), hours);
  assert.deepEqual(
    effective(hours, 'BLOCK_INTERVALS', [span(499, 520), span(690, 790)]),
    [span(480, 499), span(520, 690), span(790, 810)],
  );
  const starts = candidates(base, hours, 45, 15, base + 479 * 60000).map(
    (s) => (+s.start - base) / 60000,
  );
  assert.deepEqual(
    starts,
    Array.from({ length: 14 }, (_, i) => 480 + i * 15),
  );
  assert.equal(
    candidates(base, hours, 45, 15, base + 675 * 60000 + 1).length,
    0,
  );
  assert.deepEqual(candidates(base, [span(5, 45)], 30, 15, base), [
    absolute(base, span(15, 45)),
  ]);
  for (const n of [0, 1441, 1.2])
    assert.throws(() => candidates(base, hours, n, 15, base));
});
