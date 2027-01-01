import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { retryGate, serverBindingGate } from './neon-retry.mjs';
import { provision } from './neon-roles.mjs';
test('one local authorization across competing operators and restarts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'b07-'));
  try {
    const first = retryGate(dir),
      second = retryGate(dir);
    assert.equal(first.available(), false);
    assert.equal(first.claim(), false);
    writeFileSync(join(dir, 'b07-pg18-retry-once.ready'), '', {
      flag: 'wx',
      mode: 0o600,
    });
    assert.ok(first.available() && second.available());
    assert.ok(first.claim());
    assert.equal(second.claim(), false);
    assert.equal(retryGate(dir).available(), false);
    assert.equal(retryGate(dir).claim(), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test('default production driver refuses missing or counterfeit permit before connecting', async () => {
  for (const permit of [
    undefined,
    Symbol('B07 PG18 server binding'),
    'strict-fixture',
  ])
    await assert.rejects(
      provision('', '', [], undefined, undefined, '', permit),
      /B07 blocked/,
    );
});

test('server binding is independent of the consumed retry and can be claimed only once', () => {
  const dir = mkdtempSync(join(tmpdir(), 'b07-binding-'));
  try {
    const marker = (name) =>
      writeFileSync(join(dir, name + '.ready'), '', {
        flag: 'wx',
        mode: 0o600,
      });
    marker('b07-pg18-retry-once');
    assert.ok(retryGate(dir).claim());
    assert.equal(serverBindingGate(dir).available(), false);
    marker('b07-pg18-server-binding-once');
    const competing = serverBindingGate(dir);
    assert.ok(competing.available());
    assert.ok(serverBindingGate(dir).claim());
    assert.equal(competing.claim(), false);
    assert.equal(serverBindingGate(dir).available(), false);
    assert.equal(retryGate(dir).available(), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
