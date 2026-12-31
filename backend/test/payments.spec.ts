import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { validateSync } from 'class-validator';
import { Posting, validatePosting } from '../src/modules/billing/payments.js';
import { localYear } from '../src/modules/billing/money.js';
const base = { requestId: randomUUID(), amount: '1', method: 'CASH' };
test('posting requires bounded canonical positive decimal VND', () => {
  const errors = (b: object) =>
    validateSync(Object.assign(new Posting(), b), {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
  for (const amount of [
    0,
    -1,
    1,
    NaN,
    Infinity,
    '0',
    '-2',
    '01',
    '1.2',
    '1e4',
    '1000000000000000000',
    ' 1',
    '1\n',
  ]) {
    assert(errors({ ...base, amount }).length);
  }
  assert(errors({ ...base, method: 'WIRE' }).length);
  assert(errors({ ...base, postedAt: '2026' }).length);
  assert.equal(errors({ ...base, amount: '999999999999999999' }).length, 0);
});
test('operation-specific fields, manual references and reasons', () => {
  for (const method of ['CARD', 'BANK_TRANSFER']) {
    assert.throws(() => validatePosting('DEPOSIT', { ...base, method }));
    validatePosting('DEPOSIT', { ...base, method, reference: 'REF-1' });
    assert.throws(() =>
      validatePosting('DEPOSIT', {
        ...base,
        method,
        reference: '4111111111111111',
      }),
    );
  }
  assert.throws(() =>
    validatePosting('DEPOSIT', { ...base, invoiceId: randomUUID() }),
  );
  assert.throws(() => validatePosting('PAYMENT', base));
  for (const kind of [
    'PAYMENT_REFUND',
    'DEPOSIT_REFUND',
    'PAYMENT_REVERSAL',
    'DEPOSIT_REVERSAL',
    'ALLOCATION_REVERSAL',
  ] as const) {
    assert.throws(() =>
      validatePosting(kind, { ...base, originalId: randomUUID(), reason: ' ' }),
    );
  }
});
test('Vietnam numbering year', () => {
  assert.equal(localYear(new Date('2026-12-31T16:59:59Z')), 2026);
  assert.equal(localYear(new Date('2026-12-31T17:00:00Z')), 2027);
});
