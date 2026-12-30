import {
  Controller,
  Module,
  Get,
  Patch,
  Put,
  Delete,
  Body,
  Query,
  Req,
  Param,
  ParseUUIDPipe,
  UseGuards,
  type DynamicModule,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiParam,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty as Field,
} from '@nestjs/swagger';
import { AuthGuard } from '../auth/guard.js';
import { ClinicGuard, RequireRoles } from '../roles/controller.js';
import type { Context } from '../roles/service.js';
import { Page, Revision } from '../patients/dto.js';
import { Scheduling, staff } from './service.js';
import { Span, Shift, Week, Change, Range, Preview, Settings } from './dto.js';
type Request = { clinic: Context };
class DoctorChoice {
  @Field() id!: string;
  @Field() name!: string;
  @Field() own!: boolean;
}
class Doctors {
  @Field({ type: [DoctorChoice] }) items!: DoctorChoice[];
}
class AuditEntry extends Revision {
  @Field() id!: string;
  @Field() actorId!: string;
  @Field() clinicId!: string;
  @Field({ type: String, nullable: true }) doctorId!: string | null;
  @Field() entityId!: string;
  @Field() action!: string;
  @Field() requestId!: string;
  @Field() occurredAt!: Date;
  @Field({ type: [String] }) changedFields!: string[];
  @Field({ type: Object }) detail!: object;
}
class ScheduleHistory {
  @Field({ type: [AuditEntry] }) items!: AuditEntry[];
}
class InstantPair {
  @Field() start!: Date;
  @Field() end!: Date;
}
class WorkingTime extends Span {
  @Field() start!: Date;
  @Field() end!: Date;
}
class ScheduleDate {
  @Field({ format: 'date' }) date!: string;
  @Field({ type: String, nullable: true }) kind!: string | null;
  @Field({ type: [Span] }) intervals!: Span[];
  @Field({ type: [WorkingTime] }) working!: WorkingTime[];
}
class SettingsView extends Settings {
  @Field() timeZone!: string;
}
class ScheduleView extends SettingsView {
  @Field({ type: [Shift] }) weekly!: Shift[];
  @Field({ type: [ScheduleDate] }) days!: ScheduleDate[];
  @Field({
    type: [InstantPair],
    description: 'Schedule candidates only. No booking guarantee.',
  })
  slots!: InstantPair[];
}
@ApiTags('Doctor schedules')
@ApiBearerAuth()
@ApiParam({ name: 'clinicId', type: String, format: 'uuid' })
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@ApiBadRequestResponse()
@ApiNotFoundResponse()
@ApiConflictResponse({
  description: 'Stale schedule or settings. Reload before editing.',
})
@Controller({ path: 'clinics/:clinicId', version: '1' })
@UseGuards(AuthGuard, ClinicGuard)
@RequireRoles(...staff)
class ScheduleController {
  constructor(private service: Scheduling) {}
  @Get('doctors')
  @ApiOkResponse({
    type: Doctors,
    description: 'Active doctor memberships, items with id, name and own flag',
  })
  doctors(@Req() r: Request, @Query() p: Page) {
    return this.service.doctors(r.clinic, p);
  }
  @Get('schedule-audit-logs')
  @RequireRoles('ADMIN')
  @ApiOkResponse({ type: ScheduleHistory })
  audit(@Req() r: Request, @Query() p: Page) {
    return this.service.audit(r.clinic, p);
  }
  @Get('scheduling-settings')
  @ApiOkResponse({ type: SettingsView })
  settings(@Req() r: Request) {
    return this.service.settings(r.clinic);
  }
  @Patch('scheduling-settings')
  @RequireRoles('ADMIN')
  @ApiOkResponse({ type: SettingsView })
  configure(@Req() r: Request, @Body() d: Settings) {
    return this.service.settings(r.clinic, d);
  }
  @Get('doctors/:doctorId/schedule')
  @ApiOkResponse({ type: ScheduleView })
  schedule(
    @Req() r: Request,
    @Param('doctorId', ParseUUIDPipe) id: string,
    @Query() q: Range,
  ) {
    return this.service.read(r.clinic, id, q);
  }
  @Get('doctors/:doctorId/availability')
  @ApiOkResponse({ type: ScheduleView })
  availability(
    @Req() r: Request,
    @Param('doctorId', ParseUUIDPipe) id: string,
    @Query() q: Preview,
  ) {
    return this.service.read(r.clinic, id, q);
  }
  @Put('doctors/:doctorId/weekly-schedule')
  @RequireRoles('ADMIN', 'DOCTOR')
  @ApiOkResponse({ type: Revision })
  week(
    @Req() r: Request,
    @Param('doctorId', ParseUUIDPipe) id: string,
    @Body() d: Week,
  ) {
    return this.service.save(r.clinic, id, d.version, { week: d });
  }
  @Put('doctors/:doctorId/schedule-exceptions/:date')
  @RequireRoles('ADMIN', 'DOCTOR')
  @ApiOkResponse({ type: Revision })
  change(
    @Req() r: Request,
    @Param('doctorId', ParseUUIDPipe) id: string,
    @Param('date') date: string,
    @Body() d: Change,
  ) {
    return this.service.save(r.clinic, id, d.version, { date, change: d });
  }
  @Delete('doctors/:doctorId/schedule-exceptions/:date')
  @RequireRoles('ADMIN', 'DOCTOR')
  @ApiOkResponse({ type: Revision })
  remove(
    @Req() r: Request,
    @Param('doctorId', ParseUUIDPipe) id: string,
    @Param('date') date: string,
    @Body() d: Revision,
  ) {
    return this.service.save(r.clinic, id, d.version, { date });
  }
}
@Module({
  controllers: [ScheduleController],
  providers: [Scheduling],
  exports: [Scheduling],
})
export class ScheduleModule {
  static configure(auth: DynamicModule): DynamicModule {
    return { module: ScheduleModule, imports: [auth] };
  }
}
