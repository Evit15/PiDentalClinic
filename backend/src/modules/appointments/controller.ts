import {
  DailyQuery,
  AssignmentChange,
  DailyResponse,
  WalkHistory,
} from './dto.js';
import {
  Changed,
  ArrivalResult,
  Arrivals,
  MoveAvailability,
  HistoryPage,
} from './dto.js';
import {
  Arrival,
  VoidArrival,
  Change,
  Reason,
  Move,
  StaffMove,
  MoveSlots,
} from './dto.js';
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
  @ApiOkResponse({ type: HistoryPage })
  @Get(':id/history')
  history(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() p: Page,
  ) {
    return this.api.history(this.caller(r), id, p);
  }
  @ApiOkResponse({ type: BookingDoctors })
  @Get(':id/reschedule-doctors')
  moveDoctors(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() p: Page,
  ) {
    return this.api.moveOptions(this.caller(r), id, p);
  }
  @ApiOkResponse({ type: MoveAvailability })
  @Get(':id/reschedule-availability')
  moveSlots(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: MoveSlots,
  ) {
    return this.api.moveOptions(this.caller(r), id, q);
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
  @ApiCreatedResponse({ type: Changed })
  @Post(':id/cancel')
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, cutoff, unavailable slot or submission conflict',
  })
  cancel(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Change,
  ) {
    return this.api.change(this.caller(r), id, 'CANCEL', body);
  }

  @ApiCreatedResponse({ type: Changed })
  @Post(':id/reschedule')
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, cutoff, unavailable slot or submission conflict',
  })
  reschedule(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Move,
  ) {
    return this.api.change(this.caller(r), id, 'RESCHEDULE', body);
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
  @ApiCreatedResponse({ type: Changed })
  @Post(':id/cancel')
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, cutoff, unavailable slot or submission conflict',
  })
  cancel(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Reason,
  ) {
    return this.api.change(this.caller(r), id, 'CANCEL', body);
  }

  @ApiCreatedResponse({ type: Changed })
  @Post(':id/reschedule')
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, cutoff, unavailable slot or submission conflict',
  })
  reschedule(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: StaffMove,
  ) {
    return this.api.change(this.caller(r), id, 'RESCHEDULE', body);
  }

  @ApiCreatedResponse({ type: Changed })
  @Post(':id/confirm')
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, cutoff, unavailable slot or submission conflict',
  })
  confirm(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Change,
  ) {
    return this.api.change(this.caller(r), id, 'CONFIRM', body);
  }

  @ApiCreatedResponse({ type: Changed })
  @Post(':id/reject')
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, cutoff, unavailable slot or submission conflict',
  })
  reject(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Reason,
  ) {
    return this.api.change(this.caller(r), id, 'REJECT', body);
  }

  @ApiCreatedResponse({ type: Changed })
  @Post(':id/check-in')
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, cutoff, unavailable slot or submission conflict',
  })
  check_in(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Change,
  ) {
    return this.api.change(this.caller(r), id, 'CHECK_IN', body);
  }

  @ApiCreatedResponse({ type: Changed })
  @Post(':id/start')
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, cutoff, unavailable slot or submission conflict',
  })
  start(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Change,
  ) {
    return this.api.change(this.caller(r), id, 'START', body);
  }

  @ApiCreatedResponse({ type: Changed })
  @Post(':id/complete')
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, cutoff, unavailable slot or submission conflict',
  })
  complete(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Change,
  ) {
    return this.api.change(this.caller(r), id, 'COMPLETE', body);
  }

  @ApiCreatedResponse({ type: Changed })
  @Post(':id/no-show')
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, cutoff, unavailable slot or submission conflict',
  })
  mark_no_show(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Change,
  ) {
    return this.api.change(this.caller(r), id, 'MARK_NO_SHOW', body);
  }

  @Get('daily-schedule')
  @ApiOkResponse({
    type: DailyResponse,
    description:
      'Clinic-local day with serverNow, doctors, summary, items, waiting and current IDs. Limit 500 visits and 100 doctors. Filter by doctorId, date, status, source or search.',
  })
  daily(@Req() r: AuthRequest, @Query() q: DailyQuery) {
    return this.api.daily(this.caller(r), q);
  }
  @Get('walk-ins/:id/history')
  @ApiOkResponse({
    type: WalkHistory,
    description: 'Newest changes first with registration and void timestamps',
  })
  walkHistory(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() p: Page,
  ) {
    return this.api.walkHistory(this.caller(r), id, p);
  }
  @Post('walk-ins/:id/assign')
  @ApiCreatedResponse({ type: Changed })
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, busy doctor, duplicate arrival or conflicting submission',
  })
  walk_assign(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: AssignmentChange,
  ) {
    return this.api.operate(this.caller(r), id, 'assign', b);
  }
  @Post('walk-ins/:id/reassign')
  @ApiCreatedResponse({ type: Changed })
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, busy doctor, duplicate arrival or conflicting submission',
  })
  walk_reassign(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: AssignmentChange,
  ) {
    return this.api.operate(this.caller(r), id, 'reassign', b);
  }
  @Post('walk-ins/:id/unassign')
  @ApiCreatedResponse({ type: Changed })
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, busy doctor, duplicate arrival or conflicting submission',
  })
  walk_unassign(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Change,
  ) {
    return this.api.operate(this.caller(r), id, 'unassign', b);
  }
  @Post('walk-ins/:id/start')
  @ApiCreatedResponse({ type: Changed })
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, busy doctor, duplicate arrival or conflicting submission',
  })
  walk_start(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Change,
  ) {
    return this.api.operate(this.caller(r), id, 'start', b);
  }
  @Post('walk-ins/:id/complete')
  @ApiCreatedResponse({ type: Changed })
  @ApiConflictResponse({
    description:
      'Stale version, invalid transition, busy doctor, duplicate arrival or conflicting submission',
  })
  walk_complete(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Change,
  ) {
    return this.api.operate(this.caller(r), id, 'complete', b);
  }
  @ApiOkResponse({ type: Arrivals })
  @Get('walk-ins')
  arrivals(@Req() r: AuthRequest, @Query() p: Page) {
    return this.api.arrivals(this.caller(r), p);
  }
  @ApiCreatedResponse({ type: ArrivalResult })
  @Post('walk-ins')
  register(@Req() r: AuthRequest, @Body() b: Arrival) {
    return this.api.arrival(this.caller(r), b);
  }
  @ApiCreatedResponse({ type: Changed })
  @Post('walk-ins/:id/void')
  voidArrival(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: VoidArrival,
  ) {
    return this.api.arrival(this.caller(r), b, id);
  }
  @ApiOkResponse({ type: BookingDoctors })
  @Get('filter-doctors')
  filterDoctors(@Req() r: AuthRequest, @Query() p: Page) {
    return this.api.filterDoctors(this.caller(r), p);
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
