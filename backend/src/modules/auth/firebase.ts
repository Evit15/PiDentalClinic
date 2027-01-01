import { readFileSync } from 'node:fs';
import {
  applicationDefault,
  cert,
  deleteApp,
  initializeApp,
  type App,
} from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import {
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
  type OnApplicationShutdown,
} from '@nestjs/common';

export type AuthConfig = {
  projectId?: string;
  credentialsFile?: string;
  credential?: import('firebase-admin/app').Credential;
  production: boolean;
  emulated?: boolean;
};
export interface Identity {
  uid: string;
  projectId: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
}

export function googleIdentity(
  token: DecodedIdToken,
  project: string,
): Identity {
  if (
    token.aud !== project ||
    token.iss !== 'https://securetoken.google.com/' + project ||
    !token.uid ||
    token.uid !== token.sub ||
    !(token.exp > Date.now() / 1000)
  )
    throw new UnauthorizedException();
  if (
    token.firebase?.sign_in_provider !== 'google.com' ||
    !token.email ||
    token.email_verified !== true
  )
    throw new ForbiddenException();
  return {
    uid: token.uid,
    projectId: project,
    email: token.email,
    displayName: typeof token.name === 'string' ? token.name : null,
    avatarUrl:
      typeof token.picture === 'string' && token.picture.startsWith('https://')
        ? token.picture
        : null,
  };
}

export class FirebaseVerifier implements OnApplicationShutdown {
  private app?: App;
  private project?: string;

  constructor(settings?: AuthConfig) {
    if (!settings) return;
    if (settings.emulated) {
      if (
        settings.production ||
        process.env.NODE_ENV !== 'test' ||
        settings.projectId !== 'demo-pidental-test' ||
        process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099'
      )
        throw new Error('Invalid test environment');
      this.project = settings.projectId;
      this.app = initializeApp({ projectId: this.project });
      return;
    }
    if (process.env.FIREBASE_AUTH_EMULATOR_HOST)
      throw new Error('Authentication emulator is not supported');
    let projectId = settings.projectId;
    let credential;
    if (settings.credentialsFile) {
      const key = JSON.parse(readFileSync(settings.credentialsFile, 'utf8'));
      if (
        key.type !== 'service_account' ||
        !key.project_id ||
        (projectId && projectId !== key.project_id)
      )
        throw new Error('Invalid Firebase configuration');
      projectId = key.project_id;
      credential = cert(key);
    } else {
      if (!projectId) throw new Error('Missing Firebase project');
      credential = settings.credential ?? applicationDefault();
    }
    this.project = projectId;
    this.app = initializeApp({ projectId, credential });
  }

  async verify(raw: string, after?: Date): Promise<Identity> {
    if (!this.app || !this.project) throw new ServiceUnavailableException();
    let token: DecodedIdToken;
    try {
      token = await getAuth(this.app).verifyIdToken(raw, true);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'auth/user-disabled') throw new ForbiddenException();
      if (
        [
          'auth/argument-error',
          'auth/invalid-id-token',
          'auth/id-token-expired',
          'auth/id-token-revoked',
          'auth/user-not-found',
          'auth/invalid-argument',
        ].includes(code ?? '')
      )
        throw new UnauthorizedException();
      throw new ServiceUnavailableException();
    }
    if (
      after &&
      !(
        token.auth_time >= Math.floor(after.getTime() / 1000) &&
        token.auth_time <= Date.now() / 1000
      )
    )
      throw new UnauthorizedException();
    return googleIdentity(token, this.project);
  }

  async onApplicationShutdown() {
    if (this.app) await deleteApp(this.app);
  }
}
