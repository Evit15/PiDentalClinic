import {
  CanActivate,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Header,
  Injectable,
  Module,
  Req,
  UnauthorizedException,
  UseGuards,
  type DynamicModule,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiProperty,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { Accounts } from './accounts.js';
import { FirebaseVerifier, type AuthConfig } from './firebase.js';

class Profile {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ type: String, nullable: true }) displayName!: string | null;
  @ApiProperty({ type: String, nullable: true }) avatarUrl!: string | null;
}
type AuthRequest = Request & { user: Profile };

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
      Object.keys(req.query).length ||
      (req.body != null && Object.keys(req.body).length)
    )
      throw new ForbiddenException();
    req.user = await this.accounts.resolve(identity);
    return true;
  }
}

@ApiTags('auth')
@ApiBearerAuth()
@Controller({ path: 'auth', version: '1' })
@UseGuards(AuthGuard)
class AuthController {
  @Get('me')
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ type: Profile })
  @ApiUnauthorizedResponse({
    description: 'Missing or invalid Firebase ID token',
  })
  @ApiForbiddenResponse({ description: 'Account or operation denied' })
  @ApiServiceUnavailableResponse({
    description: 'Verification or persistence unavailable',
  })
  me(@Req() req: AuthRequest): Profile {
    return req.user;
  }
}

@Module({ controllers: [AuthController], providers: [Accounts, AuthGuard] })
export class AuthModule {
  static configure(settings?: AuthConfig): DynamicModule {
    return {
      module: AuthModule,
      providers: [
        {
          provide: FirebaseVerifier,
          useFactory: () => new FirebaseVerifier(settings),
        },
      ],
    };
  }
}
