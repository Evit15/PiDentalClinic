import {
  Controller,
  Module,
  Get,
  Post,
  Patch,
  Body,
  Query,
  Req,
  Param,
  ParseUUIDPipe,
  UseGuards,
  HttpCode,
  type DynamicModule,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiParam,
  ApiProperty,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOperation,
  PickType,
} from '@nestjs/swagger';
import { AuthGuard } from '../auth/guard.js';
import { ClinicGuard, RequireRoles } from '../roles/controller.js';
import type { Context } from '../roles/service.js';
import { Fields, Registration, Edit, Search, Revision, Page } from './dto.js';
import { PatientService, readers, writers } from './service.js';

type Request = { clinic: Context };
class PatientView extends Fields {
  @ApiProperty() id!: string;
  @ApiProperty() patientCode!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ required: false }) version?: number;
}
class Candidate extends PickType(PatientView, [
  'patientCode',
  'fullName',
  'dateOfBirth',
  'status',
]) {}
class Brief extends PickType(PatientView, [
  'id',
  'patientCode',
  'fullName',
  'dateOfBirth',
  'phoneNumber',
  'status',
]) {}
class PatientPage {
  @ApiProperty() page!: number;
  @ApiProperty() hasMore!: boolean;
  @ApiProperty({ type: [Brief] }) items!: Brief[];
}
class Change {
  @ApiProperty() actorId!: string;
  @ApiProperty() action!: string;
  @ApiProperty() requestId!: string;
  @ApiProperty() occurredAt!: Date;
  @ApiProperty({ type: [String] }) changedFields!: string[];
}
class HistoryPage {
  @ApiProperty() page!: number;
  @ApiProperty() hasMore!: boolean;
  @ApiProperty({ type: [Change] }) items!: Change[];
}
@ApiTags('patients')
@ApiBearerAuth()
@ApiParam({ name: 'clinicId', type: String, format: 'uuid' })
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@ApiBadRequestResponse()
@ApiNotFoundResponse()
@ApiConflictResponse({
  description: 'Review duplicates, archived status or stale version',
})
@Controller({ path: 'clinics/:clinicId/patients', version: '1' })
@UseGuards(AuthGuard, ClinicGuard)
class PatientController {
  constructor(private readonly service: PatientService) {}
  @Get()
  @RequireRoles(...readers)
  @ApiOkResponse({ type: PatientPage })
  list(@Req() r: Request, @Query() query: Search) {
    return this.service.list(r.clinic, query);
  }
  @Post()
  @RequireRoles(...writers)
  @ApiCreatedResponse({ type: PatientView })
  create(@Req() r: Request, @Body() input: Registration) {
    return this.service.create(r.clinic, input);
  }
  @Post('check-duplicates')
  @HttpCode(200)
  @RequireRoles(...writers)
  @ApiOkResponse({ type: [Candidate] })
  duplicates(@Req() r: Request, @Body() input: Fields) {
    return this.service.duplicates(r.clinic, input);
  }
  @Get(':patientId')
  @RequireRoles(...readers)
  @ApiOkResponse({ type: PatientView })
  @ApiOperation({
    summary:
      'Administrative fields limited to ADMIN and RECEPTIONIST. Only ADMIN sees archived profiles.',
  })
  get(@Req() r: Request, @Param('patientId', ParseUUIDPipe) id: string) {
    return this.service.get(r.clinic, id);
  }
  @Patch(':patientId')
  @RequireRoles(...writers)
  @ApiOkResponse({ type: PatientView })
  update(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) id: string,
    @Body() body: Edit,
  ) {
    return this.service.edit(r.clinic, id, body);
  }
  @Post(':patientId/archive')
  @HttpCode(200)
  @RequireRoles('ADMIN')
  @ApiOkResponse({ type: PatientView })
  archive(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) id: string,
    @Body() body: Revision,
  ) {
    return this.service.archive(r.clinic, id, body.version, true);
  }
  @Post(':patientId/restore')
  @HttpCode(200)
  @RequireRoles('ADMIN')
  @ApiOkResponse({ type: PatientView })
  restore(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) id: string,
    @Body() body: Revision,
  ) {
    return this.service.archive(r.clinic, id, body.version, false);
  }
  @Get(':patientId/audit-logs')
  @RequireRoles('ADMIN')
  @ApiOkResponse({ type: HistoryPage })
  audit(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) id: string,
    @Query() query: Page,
  ) {
    return this.service.history(r.clinic, id, query);
  }
}
@Module({ controllers: [PatientController], providers: [PatientService] })
export class PatientModule {
  static configure(auth: DynamicModule): DynamicModule {
    return { module: PatientModule, imports: [auth] };
  }
}
