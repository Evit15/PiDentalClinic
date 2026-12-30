import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fold,
  phoneDigits,
  day,
  validate,
} from '../src/modules/patients/dto.js';
test('Vietnamese search folds marks and whitespace without changing display input', () => {
  assert.equal(fold('  Đặng  Thị Ánh '), 'dang thi anh');
  assert.equal(phoneDigits('+84 912-345-678'), '0912345678');
  assert.doesNotThrow(() => validate({ fullName: 'Bé An' }));
  for (const phoneNumber of ['12', 'phone', '1234567+'])
    assert.throws(() => validate({ phoneNumber }));
});
test('date-only birth dates reject invalid days and times', () => {
  assert.equal(day('2024-02-29')?.toISOString(), '2024-02-29T00:00:00.000Z');
  for (const date of [
    '',
    '2023-02-29',
    '2030-13-01',
    '2999-01-01',
    '2000-01-01T00:00:00Z',
  ])
    assert.throws(() => day(date));
});
