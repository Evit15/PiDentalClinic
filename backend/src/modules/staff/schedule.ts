import {
  Body,
  Controller,
  Module,
  Post,
  UseGuards,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { Clinic, HomeGuard } from './workspace.js';
import { Scheduling } from '../scheduling/service.js';
import {
  Week,
  Change as ExceptionInput,
  Settings,
  Range,
  Preview,
} from '../scheduling/dto.js';
import { Appointments, BookingClock } from '../appointments/service.js';
import { PatientAccessService } from '../patient-access/service.js';
import {
  Booking,
  Filters,
  Choices,
  Availability,
  MoveSlots,
  Reason,
  StaffMove,
  Change,
  DailyQuery,
  AssignmentChange,
  Arrival,
  VoidArrival,
} from '../appointments/dto.js';
import { Page, Revision } from '../patients/dto.js';
import type { Context } from '../roles/service.js';

// Distinct OpenAPI names for DTOs shared with query and body parameters.
class AppointmentSearch extends Filters {}
class ScheduleExceptionInput extends ExceptionInput {}

@Controller({ path: 'staff/workspace/schedule', version: '1' })
@UseGuards(HomeGuard)
class WebSchedule {
  constructor(private service: Scheduling) {}
  @Post('doctors') doctors(@Clinic() c: Context, @Body() b: Page) {
    return this.service.doctors(c, b);
  }
  @Post('audit') audit(@Clinic() c: Context, @Body() b: Page) {
    return this.service.audit(c, b);
  }
  @Post('settings') settings(@Clinic() c: Context) {
    return this.service.settings(c);
  }
  @Post('settings/save') settingsSave(
    @Clinic() c: Context,
    @Body() b: Settings,
  ) {
    return this.service.settings(c, b);
  }
  @Post(':id/read') read(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Range,
  ) {
    return this.service.read(c, id, b);
  }
  @Post(':id/preview') preview(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Preview,
  ) {
    return this.service.read(c, id, b);
  }
  @Post(':id/week') week(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Week,
  ) {
    return this.service.save(c, id, b.version, { week: b });
  }
  @Post(':id/:date/exception') exception(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('date') date: string,
    @Body() b: ScheduleExceptionInput,
  ) {
    return this.service.save(c, id, b.version, { date, change: b });
  }
  @Post(':id/:date/remove') remove(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('date') date: string,
    @Body() b: Revision,
  ) {
    return this.service.save(c, id, b.version, { date });
  }
}
@Controller({ path: 'staff/workspace/appointments', version: '1' })
@UseGuards(HomeGuard)
class WebAppointments {
  constructor(private service: Appointments) {}
  @Post('services') services(@Clinic() c: Context, @Body() b: Choices) {
    return this.service.choices(c, b, false);
  }
  @Post('doctors') doctors(@Clinic() c: Context, @Body() b: Choices) {
    return this.service.choices(c, b, true);
  }
  @Post('availability') availability(
    @Clinic() c: Context,
    @Body() b: Availability,
  ) {
    return this.service.reserve(c, b);
  }
  @Post('create') create(@Clinic() c: Context, @Body() b: Booking) {
    return this.service.reserve(c, b);
  }
  @Post('list') list(@Clinic() c: Context, @Body() b: AppointmentSearch) {
    return this.service.read(c, b);
  }
  @Post(':id/detail') detail(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.read(c, new Filters(), id);
  }
  @Post(':id/history') history(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Page,
  ) {
    return this.service.history(c, id, b);
  }
  @Post(':id/reschedule-doctors') rescheduleDoctors(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Page,
  ) {
    return this.service.moveOptions(c, id, b);
  }
  @Post(':id/reschedule-availability') rescheduleAvailability(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: MoveSlots,
  ) {
    return this.service.moveOptions(c, id, b);
  }
  @Post('audit') audit(@Clinic() c: Context, @Body() b: Page) {
    return this.service.audit(c.actorId, c.clinicId, b);
  }
  @Post('daily') daily(@Clinic() c: Context, @Body() b: DailyQuery) {
    return this.service.daily(c, b);
  }
  @Post('walk-ins/:id/history') walkInsHistory(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Page,
  ) {
    return this.service.walkHistory(c, id, b);
  }
  @Post('walk-ins/list') walkInsList(@Clinic() c: Context, @Body() b: Page) {
    return this.service.arrivals(c, b);
  }
  @Post('walk-ins/create') walkInsCreate(
    @Clinic() c: Context,
    @Body() b: Arrival,
  ) {
    return this.service.arrival(c, b);
  }
  @Post('walk-ins/:id/void') walkInsVoid(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: VoidArrival,
  ) {
    return this.service.arrival(c, b, id);
  }
  @Post('filter-doctors') filterDoctors(@Clinic() c: Context, @Body() b: Page) {
    return this.service.filterDoctors(c, b);
  }
  @Post(':id/cancel') cancel(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Reason,
  ) {
    return this.service.change(c, id, 'CANCEL', b);
  }
  @Post(':id/reschedule') reschedule(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: StaffMove,
  ) {
    return this.service.change(c, id, 'RESCHEDULE', b);
  }
  @Post(':id/confirm') confirm(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Change,
  ) {
    return this.service.change(c, id, 'CONFIRM', b);
  }
  @Post(':id/reject') reject(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Reason,
  ) {
    return this.service.change(c, id, 'REJECT', b);
  }
  @Post(':id/check-in') checkIn(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Change,
  ) {
    return this.service.change(c, id, 'CHECK_IN', b);
  }
  @Post(':id/start') start(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Change,
  ) {
    return this.service.change(c, id, 'START', b);
  }
  @Post(':id/complete') complete(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Change,
  ) {
    return this.service.change(c, id, 'COMPLETE', b);
  }
  @Post(':id/no-show') noShow(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Change,
  ) {
    return this.service.change(c, id, 'MARK_NO_SHOW', b);
  }
  @Post('walk-ins/:id/assign') walkInsAssign(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: AssignmentChange,
  ) {
    return this.service.operate(c, id, 'assign', b);
  }
  @Post('walk-ins/:id/reassign') walkInsReassign(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: AssignmentChange,
  ) {
    return this.service.operate(c, id, 'reassign', b);
  }
  @Post('walk-ins/:id/unassign') walkInsUnassign(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Change,
  ) {
    return this.service.operate(c, id, 'unassign', b);
  }
  @Post('walk-ins/:id/start') walkInsStart(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Change,
  ) {
    return this.service.operate(c, id, 'start', b);
  }
  @Post('walk-ins/:id/complete') walkInsComplete(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Change,
  ) {
    return this.service.operate(c, id, 'complete', b);
  }
}
@Module({
  controllers: [WebSchedule, WebAppointments],
  providers: [
    HomeGuard,
    Scheduling,
    Appointments,
    BookingClock,
    PatientAccessService,
  ],
})
export class WebScheduleModule {}
