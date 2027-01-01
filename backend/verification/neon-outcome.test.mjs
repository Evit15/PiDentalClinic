import test from 'node:test';
import assert from 'node:assert/strict';
import {
  captureTransaction,
  transactionStatus,
  attemptOnce,
} from './neon-outcome.mjs';
import { isolatedDatabase } from './neon-fixture.mjs';
import { stateCode } from './neon-catalog.mjs';
import { confirmCommit } from './neon-roles.mjs';

test('PG18 fresh connection distinguishes an active, committed or aborted empty transaction', async () => {
  const db = await isolatedDatabase();
  try {
    async function status(xid) {
      const observer = new db.Local({
        user: 'postgres',
        password: db.password,
      });
      try {
        await observer.connect();
        await observer.query('BEGIN READ ONLY');
        const observed = await transactionStatus(observer, xid);
        await observer.query('ROLLBACK');
        return observed.status;
      } finally {
        await observer.end();
      }
    }
    for (const [action, expected] of [
      ['COMMIT', 'committed'],
      ['ROLLBACK', 'aborted'],
    ]) {
      await db.query('BEGIN');
      await assert.rejects(captureTransaction(db), /Missing transaction ID/);
      await db.query('SELECT pg_current_xact_id()');
      const xid = await captureTransaction(db);
      assert.equal(await status(xid), 'in progress');
      if (action === 'COMMIT') await confirmCommit(db);
      else await db.query('ROLLBACK');
      assert.equal(await status(xid), expected);
    }
  } finally {
    await db.close();
  }
});
test('status failure stays unknown and leaves the catalog transaction usable', async () => {
  const commands = [];
  const db = {
    query: async (text) => {
      commands.push(text);
      if (text.startsWith('SELECT'))
        throw Object.assign(Error('private'), { code: '42501' });
    },
  };
  assert.deepEqual(await transactionStatus(db, undefined), {
    status: 'not captured',
  });
  assert.deepEqual(await transactionStatus(db, '400'), {
    status: 'unknown',
    sqlstate: '42501',
  });
  assert.equal(commands.at(-2), 'ROLLBACK TO SAVEPOINT status_probe');
  assert.equal(commands.at(-1), 'RELEASE SAVEPOINT status_probe');
  assert.equal(stateCode({ code: 'EPIPE' }), 'unavailable');
});
for (const [response, status, present, clean, decision] of [
  ['acknowledged', 'committed', 3, true, 'verify logins'],
  ['unknown', 'committed', 3, true, 'verify logins'],
  ['server error', 'committed', 3, true, 'inconsistent'],
  ['ROLLBACK response', 'aborted', 0, true, 'aborted'],
  ['server error', 'aborted', 0, true, 'aborted'],
  ['unknown', 'aborted', 0, true, 'aborted'],
  ['acknowledged', 'aborted', 0, true, 'inconsistent'],
  ['unknown', 'committed', 2, true, 'inconsistent'],
  ['unknown', 'committed', 3, false, 'inconsistent'],
  ['unknown', 'in progress', 0, true, 'unresolved'],
  ['unknown', 'unknown', 3, true, 'unresolved'],
  ['rollback acknowledged', 'not captured', 0, true, 'unresolved'],
]) {
  test([response, status, present, clean].join(' '), async () => {
    const events = [],
      out = [];
    const ok = await attemptOnce(
      async (r) => {
        events.push('attempt');
        r.response = response;
        r.xid = '9876543210123';
        if (response !== 'acknowledged')
          throw Object.assign(Error('private'), { code: '40001' });
      },
      async (xid) => {
        events.push('inspect');
        assert.equal(xid, '9876543210123');
        return { transaction: { status }, present, clean };
      },
      async () => {
        events.push('login');
        return true;
      },
      (s) => out.push(s),
    );
    assert.equal(ok, decision === 'verify logins');
    assert.deepEqual(
      events,
      ok ? ['attempt', 'inspect', 'login'] : ['attempt', 'inspect'],
    );
    assert.equal(JSON.parse(out[0]).decision, decision);
    assert.doesNotMatch(out.join(''), /private|9876543210123/);
  });
}
test('failed inspection or login cannot cause another attempt', async () => {
  for (const failure of ['inspect', 'login']) {
    let attempts = 0;
    const out = [];
    const ok = await attemptOnce(
      async (r) => {
        attempts++;
        r.response = 'acknowledged';
      },
      async () => {
        if (failure === 'inspect') throw Error('private');
        return {
          transaction: { status: 'committed' },
          present: 3,
          clean: true,
        };
      },
      async () => {
        throw Error('private');
      },
      (s) => out.push(s),
    );
    assert.equal(ok, false);
    assert.equal(attempts, 1);
    assert.doesNotMatch(out.join(''), /private/);
  }
});

import { confirmBindingInputs } from './neon-roles.mjs';
import { randomBytes } from 'node:crypto';
test('server binding guard stops on drift before credentials and requires final target confirmation', async () => {
  const clean = {
    checks: { routes: true, roles: true, binding_settings: true },
    direct: { owner: { present: 0 }, extra: { status_allowed: true } },
  };
  for (const alter of [
    (x) => (x.checks.routes = false),
    (x) => (x.checks.binding_settings = false),
    (x) => delete x.checks.binding_settings,
    (x) => (x.checks.roles = false),
    (x) => (x.direct.owner.present = 1),
    (x) => (x.direct.extra.status_allowed = false),
  ]) {
    const before = structuredClone(clean);
    alter(before);
    assert.equal(
      await confirmBindingInputs(
        before,
        async () => assert.fail('unexpected prompt'),
        'owner',
      ),
      undefined,
    );
  }
  const codes = Array.from({ length: 3 }, () =>
    randomBytes(30).toString('base64url'),
  );
  const phrase = 'BIND B07 old-boat-02048738/br-broad-field-brbm4cjm/neondb';
  for (const reply of [
    'CANCEL',
    phrase.replace('BIND', 'RETRY'),
    phrase + ' ',
    phrase,
  ]) {
    const answers = [...codes.flatMap((x) => [x, x]), reply];
    const result = await confirmBindingInputs(
      clean,
      async () => answers.shift(),
      'owner',
    );
    assert.equal(answers.length, 0);
    assert.equal(Boolean(result), reply === phrase);
  }
});
