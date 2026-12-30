import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from 'class-validator';
import { randomUUID } from 'node:crypto';
import {
  NewService,
  ServiceEdit,
  CategoryEdit,
} from '../src/modules/services/dto.js';

test('catalog accepts only canonical, bounded whole VND and explicit fields', async () => {
  const base = { name: 'Trám răng', categoryId: randomUUID() };
  for (const value of [
    '0',
    '100',
    '999999999999',
    '1000000000000',
    '1.5',
    '01',
    '1e3',
    '-1',
    0,
    null,
    undefined,
  ]) {
    const errors = await validate(
      Object.assign(new NewService(), base, { currentPrice: value }),
    );
    assert.equal(
      errors.length === 0,
      ['0', '100', '999999999999'].includes(String(value)) &&
        typeof value === 'string',
    );
  }
});
test('partial edits cannot clear required data or inject privileged fields', async () => {
  for (const input of [
    { currentPrice: null },
    { categoryId: null },
    { name: null },
    { currency: 'USD' },
    { createdBy: randomUUID() },
    { estimatedDurationMinutes: 1441 },
  ]) {
    assert.ok(
      (
        await validate(
          Object.assign(new ServiceEdit(), { version: 1 }, input),
          { whitelist: true, forbidNonWhitelisted: true },
        )
      ).length,
    );
  }
  assert.ok(
    (
      await validate(
        Object.assign(new CategoryEdit(), { name: '  ', version: 1 }),
      )
    ).length,
  );
});
