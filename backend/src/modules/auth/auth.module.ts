import { StaffController } from '../staff/controller.js';
import {
  Controller,
  Get,
  Header,
  Module,
  Req,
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
import { SetMetadata } from '@nestjs/common';
import { AuthGuard, type AuthRequest } from './guard.js';
import { MembersController, ClinicGuard } from '../roles/controller.js';
import { RolesService } from '../roles/service.js';
import { Accounts } from './accounts.js';
import { FirebaseVerifier, type AuthConfig } from './firebase.js';

class MembershipDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'ACTIVE' }) status!: string;
  @ApiProperty({
    type: 'object',
    properties: { id: { type: 'string' }, name: { type: 'string' } },
  })
  clinic!: object;
  @ApiProperty({ type: [String] }) roles!: string[];
}
class Profile {
  @ApiProperty({ type: [MembershipDto] }) memberships!: MembershipDto[];
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ type: String, nullable: true }) displayName!: string | null;
  @ApiProperty({ type: String, nullable: true }) avatarUrl!: string | null;
}
@ApiTags('auth')
@ApiBearerAuth()
@Controller({ path: '', version: '1' })
@UseGuards(AuthGuard)
class AuthController {
  constructor(private readonly roles: RolesService) {}
  @Get('clinics')
  @SetMetadata('noInput', true)
  @ApiOkResponse({ type: [MembershipDto] })
  clinics(@Req() req: AuthRequest) {
    return this.roles.own(req.user.id);
  }
  @Get('auth/me')
  @SetMetadata('provision', true)
  @SetMetadata('noInput', true)
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ type: Profile })
  @ApiUnauthorizedResponse({
    description: 'Missing or invalid Firebase ID token',
  })
  @ApiForbiddenResponse({ description: 'Account or operation denied' })
  @ApiServiceUnavailableResponse({
    description: 'Verification or persistence unavailable',
  })
  async me(@Req() req: AuthRequest): Promise<Profile> {
    return { ...req.user, memberships: await this.roles.own(req.user.id) };
  }
}

@Module({
  exports: [AuthGuard, ClinicGuard, RolesService, Accounts, FirebaseVerifier],
  controllers: [StaffController, AuthController, MembersController],
  providers: [Accounts, AuthGuard, ClinicGuard, RolesService],
})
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
