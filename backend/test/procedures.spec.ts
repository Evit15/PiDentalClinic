import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transition } from '../src/modules/clinical/procedures.js';
test('procedures have no reverse or implicit transitions', () => {
  for (const state of [
    'DRAFT',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED',
  ] as const) {
    for (const action of [
      'START',
      'EDIT',
      'COMPLETE',
      'CANCEL',
      'CREATE',
      'RECORD',
    ]) {
      const allowed = {
        DRAFT: ['START', 'EDIT', 'COMPLETE', 'CANCEL'],
        IN_PROGRESS: ['EDIT', 'COMPLETE', 'CANCEL'],
        COMPLETED: ['EDIT'],
        CANCELLED: [],
      };
      if ((allowed[state] as string[]).includes(action))
        assert.ok(transition(action, state));
      else assert.throws(() => transition(action, state));
    }
  }
  assert.equal(transition('RECORD'), 'COMPLETED');
  assert.equal(transition('CREATE'), 'DRAFT');
});
