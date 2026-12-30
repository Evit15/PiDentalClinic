import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AppointmentStatus } from '../src/generated/prisma/client.js';
import { actions, violation } from '../src/modules/appointments/lifecycle.js';
const start = new Date('2027-01-01T02:00:00Z'),
  end = new Date(+start + 1800000);
test('complete transition matrix including terminal states', () => {
  const valid: Record<string, string[]> = {
    PENDING: ['CONFIRM', 'REJECT', 'CANCEL', 'RESCHEDULE'],
    CONFIRMED: ['CANCEL', 'RESCHEDULE', 'CHECK_IN', 'MARK_NO_SHOW'],
    CHECKED_IN: ['START'],
    IN_PROGRESS: ['COMPLETE'],
  };
  for (const status of Object.values(AppointmentStatus)) {
    for (const action of actions) {
      assert.equal(
        !violation(
          { status, start, end },
          action,
          action === 'MARK_NO_SHOW' ? end : start,
          false,
        ),
        valid[status]?.includes(action) ?? false,
        status + ' ' + action,
      );
    }
  }
});
test('inclusive cutoff, Vietnam midnight, expiry and absence boundaries', () => {
  const a = { status: AppointmentStatus.CONFIRMED, start, end };
  for (const action of ['CANCEL', 'RESCHEDULE'] as const) {
    assert.equal(violation(a, action, new Date(+start - 7200000), true), null);
    assert.ok(violation(a, action, new Date(+start - 7199999), true));
    assert.equal(violation(a, action, end, false), null);
  }
  assert.ok(violation(a, 'MARK_NO_SHOW', new Date(+end - 1), false));
  assert.equal(
    violation(a, 'CHECK_IN', new Date('2026-12-31T17:00Z'), false),
    null,
  );
  assert.ok(violation(a, 'CHECK_IN', new Date('2026-12-31T16:59:59Z'), false));
  assert.ok(violation({ ...a, status: 'PENDING' }, 'CONFIRM', end, false));
});
