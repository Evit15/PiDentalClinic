import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  HistoryQuery,
  validateHistory,
} from '../src/modules/clinical/history.js';

function valid(input: Record<string, string>) {
  const q = plainToInstance(HistoryQuery, input);
  assert.equal(
    validateSync(q, { whitelist: true, forbidNonWhitelisted: true }).length,
    0,
  );
  return validateHistory(q);
}
test('History rejects ambiguous filters, invalid FDI combinations, dates and cursors', () => {
  for (const [k, v] of Object.entries({
    from: '2026-02-29',
    through: '2026-13-01',
    limit: '51',
    tooth: '56',
    surface: 'BAD',
    cursor: 'x',
    kind: 'SAVE',
    doctor: 'proxy',
    plan: 'SIGNED',
    procedure: 'ACCEPTED',
    encounter: 'PENDING',
    search: ' ',
    service: 'abc',
  }))
    assert.throws(() => valid({ [k]: v }));
  assert.throws(() => valid({ from: '2026-01-02', through: '2026-01-01' }));
  assert.throws(() => valid({ tooth: '11', surface: 'OCCLUSAL' }));
  assert.throws(() => valid({ tooth: '55', surface: 'INCISAL' }));
});
test('History accepts both dentitions, combined dates and bounded pages', () => {
  valid({
    tooth: '55',
    surface: 'MESIAL',
    from: '2024-02-29',
    through: '2024-02-29',
    limit: '50',
  });
  valid({
    tooth: '36',
    procedure: 'COMPLETED',
    search: 'Test',
    kind: 'PROCEDURE',
  });
});
