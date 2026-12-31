import {
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  ForbiddenException,
  Get,
  Injectable,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ApiSchema,
  ApiBearerAuth,
  ApiParam,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiBadRequestResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
  ApiOperation,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
  ApiConflictResponse,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  isUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Role, MembershipStatus } from '../../generated/prisma/client.js';
import { AuthGuard, type AuthRequest } from '../auth/guard.js';
import { RolesService, type Context } from './service.js';

export const RequireRoles = (...roles: Role[]) =>
  SetMetadata('requiredRoles', roles);
type Scoped = AuthRequest & { clinic: Context };
@Injectable()
export class ClinicGuard implements CanActivate {
  constructor(
    private readonly roles: RolesService,
    private readonly reflector: Reflector,
  ) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Scoped>();
    const clinicId = req.params.clinicId;
    const required = this.reflector.getAllAndOverride<Role[]>('requiredRoles', [
      context.getHandler(),
      context.getClass(),
    ]);
    if (typeof clinicId !== 'string' || !isUUID(clinicId) || !required?.length)
      throw new ForbiddenException();
    req.clinic = { actorId: req.user.id, clinicId };
    await this.roles.check(req.clinic, required);
    return true;
  }
}
@ApiSchema({ name: 'MemberPageInput' })
export class Page {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page = 1;
}
@ApiSchema({ name: 'MemberSearchInput' })
export class Search extends Page {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) search = '';
}
export class Add {
  @ApiProperty({ format: 'uuid' }) @IsUUID() userId!: string;
}
export class Grant {
  @ApiProperty({ enum: Role }) @IsEnum(Role) role!: Role;
}
export class Status {
  @ApiProperty({ enum: MembershipStatus })
  @IsEnum(MembershipStatus)
  status!: MembershipStatus;
}

class MemberView {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: MembershipStatus }) status!: MembershipStatus;
  @ApiProperty({
    type: 'object',
    properties: {
      id: { type: 'string', format: 'uuid' },
      email: { type: 'string' },
      displayName: { type: 'string', nullable: true },
    },
  })
  user!: object;
  @ApiProperty({ enum: Role, isArray: true }) roles!: Role[];
}
class EventView {
  @ApiProperty() id!: string;
  @ApiProperty() clinicId!: string;
  @ApiProperty() actorId!: string;
  @ApiProperty({ type: String, nullable: true }) memberId!: string | null;
  @ApiProperty() action!: string;
  @ApiProperty({ enum: Role, nullable: true }) role!: Role | null;
  @ApiProperty({ format: 'date-time' }) occurredAt!: string;
}
class PageInfo {
  @ApiProperty() page!: number;
  @ApiProperty() hasMore!: boolean;
}
class MembersPage extends PageInfo {
  @ApiProperty({ type: [MemberView] }) items!: MemberView[];
}
class EventsPage extends PageInfo {
  @ApiProperty({ type: [EventView] }) items!: EventView[];
}

@ApiBearerAuth()
@ApiParam({ name: 'clinicId', format: 'uuid', type: String })
@ApiBadRequestResponse()
@ApiNotFoundResponse()
@ApiTags('clinics')
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@ApiConflictResponse({
  description: 'Duplicate, inactive membership or last administrator',
})
@Controller({ path: 'clinics/:clinicId', version: '1' })
@UseGuards(AuthGuard, ClinicGuard)
@RequireRoles('ADMIN')
export class MembersController {
  constructor(private readonly service: RolesService) {}
  @Get('members')
  @ApiOperation({
    summary:
      'Search clinic members by name or email. Returns items, page and hasMore (20 per page).',
  })
  @ApiOkResponse({ type: MembersPage })
  list(@Req() req: Scoped, @Query() query: Search) {
    return this.service.list(req.clinic, query.page, query.search);
  }
  @Get('role-audit-logs')
  @ApiOperation({
    summary:
      'Newest clinic role events first. Returns items, page and hasMore (20 per page).',
  })
  @ApiOkResponse({ type: EventsPage })
  audit(@Req() req: Scoped, @Query() query: Page) {
    return this.service.list(req.clinic, query.page, '', true);
  }
  @Get('members/:memberId')
  @ApiOkResponse({ type: MemberView })
  detail(
    @Req() req: Scoped,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ) {
    return this.service.detail(req.clinic, memberId);
  }
  @Post('members')
  @ApiCreatedResponse({ type: MemberView })
  add(@Req() req: Scoped, @Body() body: Add) {
    return this.service.change(req.clinic, { userId: body.userId });
  }
  @Post('members/:memberId/roles')
  @ApiCreatedResponse({ type: MemberView })
  grant(
    @Req() req: Scoped,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() body: Grant,
  ) {
    return this.service.change(req.clinic, {
      memberId,
      role: body.role,
      grant: true,
    });
  }
  @Delete('members/:memberId/roles/:role')
  @ApiOkResponse({ type: MemberView })
  revoke(
    @Req() req: Scoped,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Param('role', new ParseEnumPipe(Role)) role: Role,
  ) {
    return this.service.change(req.clinic, { memberId, role, grant: false });
  }
  @Patch('members/:memberId/status')
  @ApiOkResponse({ type: MemberView })
  status(
    @Req() req: Scoped,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() body: Status,
  ) {
    return this.service.change(req.clinic, { memberId, status: body.status });
  }
}
