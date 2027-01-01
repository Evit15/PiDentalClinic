import { Compute, GoogleAuth } from 'google-auth-library';
import type { Credential } from 'firebase-admin/app';

export function checkCredentialSource(env: NodeJS.ProcessEnv, project: string) {
  const account = env.FIREBASE_RUNTIME_ACCOUNT;
  if (account === undefined) {
    if (!env.GOOGLE_APPLICATION_CREDENTIALS)
      throw Error('Missing Admin credential source');
    return;
  }
  if (
    env.GOOGLE_APPLICATION_CREDENTIALS !== undefined ||
    !env.K_SERVICE ||
    !/^[a-z][a-z0-9-]{5,29}$/.test(account.split('@')[0]) ||
    account !==
      account.split('@')[0] + '@' + project + '.iam.gserviceaccount.com' ||
    Object.keys(env).some(
      (k) =>
        k.startsWith('GCE_METADATA_') ||
        k.toUpperCase() === 'GOOGLE_APPLICATION_CREDENTIALS',
    ) ||
    [
      env.GOOGLE_CLOUD_PROJECT,
      env.GCLOUD_PROJECT,
      env.google_cloud_project,
      env.gcloud_project,
    ].some((v) => v !== undefined && v !== project)
  )
    throw Error('Invalid keyless runtime configuration');
}

export async function runtimeCredential(
  project: string,
  account: string,
  auth = new GoogleAuth({
    scopes: [
      'https://www.googleapis.com/auth/cloud-platform',
      'https://www.googleapis.com/auth/firebase.messaging',
    ],
  }),
): Promise<Credential> {
  const client = await auth.getClient();
  if (
    !(client instanceof Compute) ||
    (await auth.getProjectId()) !== project ||
    (await auth.getCredentials()).client_email !== account
  )
    throw Error('Unexpected runtime identity');
  // Use the very same verified ADC client for subsequent token refreshes.
  const credential = {
    async getAccessToken() {
      const { token } = await client.getAccessToken();
      const expires_in = Math.floor(
        ((client.credentials.expiry_date ?? 0) - Date.now()) / 1000,
      );
      if (!token || expires_in <= 0) throw Error('Runtime token unavailable');
      return { access_token: token, expires_in };
    },
  };
  await credential.getAccessToken();
  return credential;
}
