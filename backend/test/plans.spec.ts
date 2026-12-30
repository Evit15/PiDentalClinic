import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  compatible,
  progress,
  transition,
} from '../src/modules/plans/rules.js';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreatePlan, validateDraft } from '../src/modules/plans/dto.js';
import { randomUUID } from 'node:crypto';
test('Only actionable completed items count. Retain partial cancelled work', () => {
  const item = (status: string, units: number) => ({
    quantity: 3,
    execution: { status, links: [{ units }, { units: 0 }] },
  });
  const cancelled = item('CANCELLED', 1);
  for (const rows of [[], [cancelled]]) {
    assert.equal(progress(rows).ratio, null);
    assert.equal(progress(rows).canComplete, false);
  }
  const p = progress([
    cancelled,
    item('DEFERRED', 1),
    item('COMPLETED', 3),
    item('IN_PROGRESS', 2),
    item('PLANNED', 0),
  ]);
  assert.equal(p.ratio, 0.25);
  assert.equal(p.completedQuantity, 7);
  assert.equal(p.plannedQuantity, 15);
  assert.equal(progress([cancelled, item('COMPLETED', 3)]).canComplete, true);
});
test('Terminal items stay closed and deferral requires resume', () => {
  for (const s of ['COMPLETED', 'CANCELLED', 'DEFERRED', 'PLANNED'])
    for (const a of ['COMPLETE_ITEM', 'LINK', 'UNLINK'])
      assert.throws(() => transition(s, a));
  assert.equal(
    transition(transition('IN_PROGRESS', 'DEFER'), 'RESUME'),
    'IN_PROGRESS',
  );
});
test('Procedure requires matching service and exact unordered scope', () => {
  const a = {
    serviceId: 'a',
    teeth: [
      { tooth: 55, surfaces: ['MESIAL', 'BUCCAL'] },
      { tooth: 11, surfaces: [] },
    ],
  };
  assert.ok(compatible(a, { ...a, teeth: [...a.teeth].reverse() }));
  for (const b of [
    { ...a, serviceId: 'b' },
    { ...a, teeth: [] },
    { ...a, teeth: a.teeth.slice(1) },
  ])
    assert.ok(!compatible(a, b));
});
test('Draft validation rejects overposting, duplicates and impossible FDI combinations', () => {
  const tooth = { tooth: 55, surfaces: ['OCCLUSAL'] };
  function check(fields: object) {
    const d = plainToInstance(CreatePlan, {
      requestId: randomUUID(),
      title: 'A',
      rationale: 'B',
      phases: [
        {
          name: 'C',
          items: [
            {
              serviceId: randomUUID(),
              quantity: 1,
              priority: 'NORMAL',
              rationale: 'D',
              teeth: [tooth, { tooth: 11, surfaces: ['INCISAL'] }],
              diagnoses: [],
              ...fields,
            },
          ],
        },
      ],
    });
    assert.equal(
      validateSync(d, { whitelist: true, forbidNonWhitelisted: true }).length,
      0,
    );
    validateDraft(d);
  }
  check({});
  for (const bad of [
    { quantity: 0 },
    { quantity: 1.5 },
    { doctorId: randomUUID() },
    { targetDate: '2026-02-30' },
    { teeth: [tooth, tooth] },
    { teeth: [{ ...tooth, tooth: 11 }] },
    { teeth: [{ ...tooth, tooth: 59 }] },
  ])
    assert.throws(() => check(bad));
});
