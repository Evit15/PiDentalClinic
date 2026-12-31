import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  calculate,
  amount,
  maxPrice,
  maxTotal,
  serialize,
  localYear,
} from '../src/modules/billing/money.js';
const none = { discountKind: 'NONE', discountValue: 0n };
const line = { ...none, procedureId: null, quantity: 1, unitPrice: 1500000n };
const percent = (discountValue: bigint) => ({
  discountKind: 'BPS',
  discountValue,
});
test('VND line then invoice', () => {
  const { lines, totals } = calculate(
    [
      {
        ...line,
        quantity: 2,
        unitPrice: 500000n,
        discountKind: 'FIXED',
        discountValue: 100000n,
      },
      line,
    ],
    percent(1000n),
  );
  assert.equal(lines[0].net, 900000n);
  assert.deepEqual(totals, {
    subtotal: 2500000n,
    lineDiscount: 100000n,
    invoiceDiscount: 240000n,
    totalDiscount: 340000n,
    total: 2160000n,
  });
});
test('half up at both levels and free services', () => {
  for (const [p, want] of [
    [0n, 0n],
    [1n, 0n],
    [3n, 0n],
    [5n, 1n],
  ])
    assert.equal(
      calculate([{ ...line, unitPrice: p, ...percent(5000n) }], percent(5000n))
        .totals.total,
      want,
    );
  assert.equal(calculate([line], percent(10000n)).totals.total, 0n);
});
test('bounds and wire accuracy', () => {
  assert.equal(serialize(amount(String(maxTotal))), '"999999999999999999"');
  for (const v of [1, '01', '-1', '1.0', '1e2', '', String(maxTotal + 1n)])
    assert.throws(() => amount(v));
  for (const quantity of [0, 1.1, -1, 1000000])
    assert.throws(() => calculate([{ ...line, quantity }], none));
  for (const unitPrice of [-1n, maxPrice + 1n])
    assert.throws(() => calculate([{ ...line, unitPrice }], none));
  const large = { ...line, quantity: 999999, unitPrice: maxPrice };
  assert.throws(() => calculate([large, large], none));
  assert.throws(() =>
    calculate([{ ...line, procedureId: 'p', quantity: 2 }], none),
  );
  for (const d of [
    percent(-1n),
    percent(10001n),
    { discountKind: 'FIXED', discountValue: 1500001n },
  ])
    assert.throws(() => calculate([line], d));
});
test('local year boundary', () => {
  assert.equal(localYear(new Date('2026-12-31T16:59:59Z')), 2026);
  assert.equal(localYear(new Date('2026-12-31T17:00:00Z')), 2027);
});
