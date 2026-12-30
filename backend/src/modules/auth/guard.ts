import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { Accounts } from './accounts.js';
import { FirebaseVerifier } from './firebase.js';
export type AuthRequest = Request & {
  user: {
    id: string;
    email: string;
    displayName: string | null;
    avatarUrl: string | null;
  };
};

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly verifier: FirebaseVerifier,
    private readonly accounts: Accounts,
  ) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    const match = /^Bearer ([^\s,]+)$/i.exec(req.headers.authorization ?? '');
    if (!match) throw new UnauthorizedException();
    const identity = await this.verifier.verify(match[1]);
    if (
      Reflect.getMetadata('noInput', context.getHandler()) &&
      (Object.keys(req.query).length ||
        (req.body != null && Object.keys(req.body).length))
    )
      throw new ForbiddenException();
    req.user = await this.accounts.resolve(
      identity,
      Reflect.getMetadata('provision', context.getHandler()) === true,
    );
    return true;
  }
}
