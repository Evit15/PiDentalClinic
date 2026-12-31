import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activity,
  bookings,
  windows,
} from '../src/modules/reports/activity.js';
import type { Prisma } from '../src/generated/prisma/client.js';

test('ICT midnight and operational statuses preserve exceptions', () => {
  const { day, tomorrow } = windows('2026-12-31');
  assert.equal(day.gte.toISOString(), '2026-12-30T17:00:00.000Z');
  assert.equal(+day.lt, +tomorrow.gte);
  assert.equal(tomorrow.lt.toISOString(), '2027-01-01T17:00:00.000Z');
  assert.throws(() => windows('2026-02-29'));
  const result = bookings(
    [
      'PENDING',
      'CONFIRMED',
      'CHECKED_IN',
      'IN_PROGRESS',
      'COMPLETED',
      'NO_SHOW',
      'CANCELLED',
      'REJECTED',
    ].map((status) => ({ status, _count: 1 })),
  );
  assert.equal(result.operational, 5);
  assert.equal(result.statuses.CANCELLED, 1);
  assert.equal(result.statuses.NO_SHOW, 1);
  assert.equal(bookings([]).statuses.REJECTED, 0);
});

test('one signed encounter with two procedures does not create completed visits or change tomorrow', async () => {
  const date = '2026-12-31',
    { day } = windows(date);
  const tx = {
    $queryRaw: () => [{ completedAppointments: 0, completedWalkIns: 0 }],
    appointment: {
      groupBy: ({ where }: { where: { start: typeof day } }) =>
        +where.start.gte === +day.lt
          ? [{ status: 'CONFIRMED', _count: 1 }]
          : [],
    },
    appointmentEvent: { groupBy: () => [] },
    walkInArrival: { groupBy: () => [], count: () => 0 },
    encounter: {
      count: ({ where }: { where: { appointmentId?: unknown } }) =>
        where.appointmentId ? 1 : 0,
    },
    dentalProcedure: {
      count: ({ where }: { where: unknown }) => {
        assert.deepEqual(where, {
          clinicId: 'a',
          encounter: {
            author: { memberships: { some: { clinicId: 'a', id: 'doc' } } },
          },
          status: 'COMPLETED',
          completedAt: day,
        });
        return 2;
      },
    },
  } as unknown as Prisma.TransactionClient;
  const data = await activity(tx, 'a', date, date, 'doc');
  assert.equal(data.signedAppointments, 1);
  assert.equal(
    data.signedWalkIns + data.completedAppointments + data.completedWalkIns,
    0,
  );
  assert.equal(data.procedures, 2);
  assert.equal(data.tomorrow.operational, 1);
  assert.equal(data.appointments.operational, 0);
});

import { range } from '../src/modules/reports/controller.js';
import { movements } from '../src/modules/reports/finance.js';
test('calendar defaults and bounded inclusive ranges', () => {
  const now = new Date('2026-12-31T17:00:00Z');
  assert.equal(range({ view: 'operations' }, now).from, '2027-01-01');
  assert.equal(range({ view: 'finance' }, now).to, '2027-01-31');
  assert.equal(
    range({ view: 'finance', period: 'previous' }, now).from,
    '2026-12-01',
  );
  assert.equal(
    range({ view: 'personal', period: 'seven' }, now).from,
    '2026-12-26',
  );
  assert.equal(
    range({ view: 'services', period: 'yesterday' }, now).to,
    '2026-12-31',
  );
  for (const to of ['2025-01-01', '2027-01-02', '2026-02-30'])
    assert.throws(() =>
      range(
        { view: 'operations', period: 'custom', from: '2026-01-01', to },
        now,
      ),
    );
});
test('gross inflows exclude allocations and separate refunds and corrections without rounding', () => {
  const v = movements(
    Object.entries({
      PAYMENT: 9007199254740993n,
      DEPOSIT: 100n,
      ALLOCATION: 70n,
      ALLOCATION_REVERSAL: 15n,
      DEPOSIT_REFUND: 5n,
      PAYMENT_REFUND: 10n,
      PAYMENT_REVERSAL: 20n,
    }).map(([kind, amount]) => ({ kind, _sum: { amount } })),
  );
  assert.equal(v.receipts, '9007199254741093');
  assert.equal(v.refunds, '15');
  assert.equal(v.corrections, '20');
  assert.equal(v.netReceipts, '9007199254741058');
});

import { finance } from '../src/modules/reports/finance.js';
test('today payment on an older invoice increases receipts without new work or issuance', async () => {
  const { day } = windows('2026-12-31');
  const priorIssue = new Date(+day.gte - 1);
  const postedAt = new Date(+day.gte);
  const tx = {
    invoice: {
      aggregate: ({ where }: { where: { issuedAt?: typeof day } }) => {
        const issued = where.issuedAt?.gte && priorIssue >= where.issuedAt.gte;
        return {
          _sum: { total: issued ? 100n : null },
          _count: issued ? 1 : 0,
        };
      },
    },
    financialEntry: {
      groupBy: ({
        where,
      }: {
        where: { postedAt: typeof day; method?: unknown };
      }) => {
        if (where.method) return [];
        assert.deepEqual(where.postedAt, day);
        return postedAt >= where.postedAt.gte && postedAt < where.postedAt.lt
          ? [{ kind: 'PAYMENT', _sum: { amount: 50n } }]
          : [];
      },
    },
    $queryRaw: (query: TemplateStringsArray) =>
      query.join('').includes('payment_settled')
        ? [{ outstanding: '50', available: '20', calculatedAt: postedAt }]
        : [{ gross: '0', unbilled: 1, procedures: 1 }],
  } as unknown as Prisma.TransactionClient;
  const result = await finance(tx, 'test', day);
  assert.equal(result.receipts, '50');
  assert.equal(result.issued, '0');
  assert.equal(result.gross, '0');
  assert.equal(result.unbilled, 1);
  assert.equal(result.outstanding, '50');
  assert.equal(result.available, '20');
});

test('leap month and maximum inclusive window', () => {
  const now = new Date('2024-02-29T00:00:00Z');
  assert.equal(range({ view: 'finance' }, now).to, '2024-02-29');
  assert.equal(
    range(
      {
        view: 'operations',
        period: 'custom',
        from: '2024-01-01',
        to: '2024-12-31',
      },
      now,
    ).day.lt.toISOString(),
    '2024-12-31T17:00:00.000Z',
  );
  assert.throws(() =>
    range(
      {
        view: 'operations',
        period: 'custom',
        from: '2024-01-01',
        to: '2025-01-01',
      },
      now,
    ),
  );
});
