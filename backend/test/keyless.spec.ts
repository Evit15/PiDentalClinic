import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Compute, type GoogleAuth } from 'google-auth-library';
import {
  checkCredentialSource,
  runtimeCredential,
} from '../src/common/keyless.js';
import { productionFirebase as project } from '../src/common/targets.js';
const account = 'fixture-runtime@' + project + '.iam.gserviceaccount.com';
test('keyless mode requires an unambiguous matching runtime identity', () => {
  const env = { K_SERVICE: 'fixture', FIREBASE_RUNTIME_ACCOUNT: account };
  checkCredentialSource(env, project);
  for (const change of [
    { K_SERVICE: '' },
    { FIREBASE_RUNTIME_ACCOUNT: 'invalid' },
    { GOOGLE_APPLICATION_CREDENTIALS: 'file' },
    { GCE_METADATA_HOST: 'invalid' },
    { GOOGLE_CLOUD_PROJECT: 'examplegcm123' },
  ])
    assert.throws(() => checkCredentialSource({ ...env, ...change }, project));
  assert.throws(() => checkCredentialSource(env, 'examplegcm123'));
});
test('only the verified compute ADC client supplies fresh credentials', async () => {
  let calls = 0;
  const client = Object.assign(Object.create(Compute.prototype), {
    credentials: { expiry_date: Date.now() + 3600000 },
    getAccessToken: async () => ({ token: 'synthetic' + ++calls }),
  });
  const fixture = (overrides = {}) =>
    ({
      getClient: async () => client,
      getProjectId: async () => project,
      getCredentials: async () => ({ client_email: account }),
      ...overrides,
    }) as unknown as GoogleAuth;
  for (const change of [
    { getClient: async () => ({}) },
    { getProjectId: async () => 'examplegcm123' },
    { getCredentials: async () => ({ client_email: 'foreign' }) },
  ])
    await assert.rejects(runtimeCredential(project, account, fixture(change)));
  assert.equal(calls, 0);
  const credential = await runtimeCredential(project, account, fixture());
  assert.equal((await credential.getAccessToken()).access_token, 'synthetic2');
  client.credentials.expiry_date = 0;
  await assert.rejects(credential.getAccessToken());
});
