import {
  Controller,
  Module,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  ParseUUIDPipe,
  UseGuards,
  type DynamicModule,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiBearerAuth,
  ApiOperation,
  ApiConflictResponse,
  ApiParam,
  ApiForbiddenResponse,
} from '@nestjs/swagger';
import { AuthGuard, type AuthRequest } from '../auth/guard.js';
import { PatientAccessModule } from '../patient-access/module.js';
import { ClinicGuard, RequireRoles } from '../roles/controller.js';
import { Appointments, BookingClock } from './service.js';
import {
  AppointmentAvailability,
  AppointmentView,
  AppointmentPage,
  BookingDoctors,
  BookingServices,
  BookingAudit,
  BookingPatients,
  Availability,
  Booking,
  Choices,
  Filters,
} from './dto.js';
import { Page } from '../patients/dto.js';
import type { Context } from '../roles/service.js';

abstract class BookingRoutes {
  constructor(protected api: Appointments) {}
  protected abstract caller(r: AuthRequest): {
    actorId: string;
    clinicId?: string;
  };
  @ApiOkResponse({ type: BookingServices })
  @Get('services')
  @ApiOperation({
    summary: 'Bookable services with exact VND estimates and review versions',
  })
  services(@Req() r: AuthRequest, @Query() q: Choices) {
    return this.api.choices(this.caller(r), q, false);
  }
  @ApiOkResponse({ type: BookingDoctors })
  @Get('doctors')
  @ApiOperation({ summary: 'Eligible doctor names and current clinic date' })
  doctors(@Req() r: AuthRequest, @Query() q: Choices) {
    return this.api.choices(this.caller(r), q, true);
  }
  @ApiOkResponse({ type: AppointmentAvailability })
  @Get('availability')
  @ApiOperation({
    summary: 'Provisional UTC start/end pairs for one clinic date',
  })
  availability(@Req() r: AuthRequest, @Query() q: Availability) {
    return this.api.reserve(this.caller(r), q);
  }
  @ApiCreatedResponse({ type: AppointmentView })
  @Post()
  @ApiOperation({
    summary:
      'Reserve PENDING using a unique submissionId per intent. Retry unchanged after transport failure.',
  })
  @ApiConflictResponse({
    description:
      'Unavailable interval, changed service version or incompatible submissionId',
  })
  create(@Req() r: AuthRequest, @Body() b: Booking) {
    return this.api.reserve(this.caller(r), b);
  }
  @ApiOkResponse({ type: AppointmentPage })
  @Get()
  list(@Req() r: AuthRequest, @Query() q: Filters) {
    return this.api.read(this.caller(r), q);
  }
  @ApiOkResponse({ type: AppointmentView })
  @Get('detail/:id')
  detail(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.api.read(this.caller(r), new Filters(), id);
  }
}
@ApiTags('Personal appointments')
@ApiBearerAuth()
@ApiForbiddenResponse()
@Controller('me/appointments')
@UseGuards(AuthGuard)
class Personal extends BookingRoutes {
  constructor(api: Appointments) {
    super(api);
  }
  protected caller(r: AuthRequest) {
    return { actorId: r.user.id };
  }
  @ApiOkResponse({ type: BookingPatients })
  @Get('patients')
  patients(@Req() r: AuthRequest, @Query() q: Page) {
    return this.api.patients(r.user.id, q);
  }
}
@ApiTags('Clinic appointments')
@ApiBearerAuth()
@ApiForbiddenResponse()
@ApiParam({ name: 'clinicId', format: 'uuid' })
@Controller('clinics/:clinicId/appointments')
@UseGuards(AuthGuard, ClinicGuard)
@RequireRoles('ADMIN', 'RECEPTIONIST', 'DOCTOR')
class Staff extends BookingRoutes {
  constructor(api: Appointments) {
    super(api);
  }
  protected caller(r: AuthRequest) {
    return (r as AuthRequest & { clinic: Context }).clinic;
  }
  @ApiOkResponse({ type: BookingAudit })
  @Get('audit')
  audit(@Req() r: AuthRequest, @Query() p: Page) {
    const c = this.caller(r);
    return this.api.audit(c.actorId, c.clinicId, p);
  }
}
@Module({
  controllers: [Personal, Staff],
  providers: [Appointments, BookingClock],
})
export class AppointmentModule {
  static configure(auth: DynamicModule): DynamicModule {
    return {
      module: AppointmentModule,
      imports: [auth, PatientAccessModule.configure(auth)],
    };
  }
}
