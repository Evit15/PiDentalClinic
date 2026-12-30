import {
  Controller,
  type CanActivate,
  type ExecutionContext,
  BadRequestException,
  Injectable,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  ParseUUIDPipe,
  SetMetadata,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiNotFoundResponse,
  ApiTooManyRequestsResponse,
  ApiBearerAuth,
  ApiParam,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
} from '@nestjs/swagger';
import { AuthGuard, type AuthRequest } from '../auth/guard.js';
import { ClinicGuard, RequireRoles } from '../roles/controller.js';
import type { Context } from '../roles/service.js';
import { Page } from '../patients/dto.js';
import {
  Filters,
  Submission,
  Approval,
  Withdrawal,
  Question,
  Answer,
  Rejection,
} from './dto.js';
import { PatientAccessService } from './service.js';

@Injectable()
class LinkInputGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    if (
      req.headers['x-clinic-id'] !== undefined ||
      (req.method === 'POST' && Object.keys(req.query).length) ||
      (req.method === 'GET' && req.body != null && Object.keys(req.body).length)
    )
      throw new BadRequestException();
    return true;
  }
}
type Staff = { clinic: Context };
@ApiTags('Personal access')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@ApiBadRequestResponse()
@ApiConflictResponse()
@ApiNotFoundResponse()
@Controller({ version: '1' })
@UseGuards(AuthGuard, LinkInputGuard)
export class PersonalController {
  constructor(private service: PatientAccessService) {}
  @ApiTooManyRequestsResponse({
    description: 'Six submissions per account in a rolling hour',
  })
  @Post('patient-link-requests')
  @ApiOperation({
    summary:
      'Submit to configured clinic. Returns pending request ID and safe status only.',
  })
  submit(@Req() r: AuthRequest, @Body() b: Submission) {
    return this.service.submit(r.user.id, b);
  }
  @Get('patient-link-requests')
  @ApiOperation({
    summary:
      'Page through own requests, excluding submitted identity information.',
  })
  history(@Req() r: AuthRequest, @Query() q: Filters) {
    return this.service.requests(r.user.id, q);
  }
  @Get('patient-link-requests/:id')
  @SetMetadata('noInput', true)
  @ApiOperation({
    summary: 'View one request in the caller’s authorized scope.',
  })
  detail(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.requests(r.user.id, new Filters(), undefined, id);
  }
  @Post('patient-link-requests/:id/cancel')
  @SetMetadata('noInput', true)
  @ApiOperation({
    summary: 'Withdraw an open request and erase identity fields.',
  })
  cancel(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.decide(r.user.id, id, 'cancel');
  }
  @Post('patient-link-requests/:id/respond')
  @ApiOperation({ summary: 'Answer a clarification using a predefined code.' })
  respond(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Answer,
  ) {
    return this.service.decide(r.user.id, id, b);
  }
  @Get('me/patients')
  @ApiOperation({
    summary:
      'List active personal grants with clinic name, relationship and minimal profile.',
  })
  patients(@Req() r: AuthRequest, @Query() q: Page) {
    return this.service.list(r.user.id, q);
  }
  @Get('me/patients/:clinicId/:id')
  @SetMetadata('noInput', true)
  @ApiOperation({
    summary: 'Read name, patient code and birth date through READ_PROFILE.',
  })
  patient(
    @Req() r: AuthRequest,
    @Param('clinicId', ParseUUIDPipe) c: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.requirePatientAccess(r.user.id, c, id, 'READ_PROFILE');
  }
  @Post('me/patient-access/:id/relinquish')
  @SetMetadata('noInput', true)
  @ApiOperation({ summary: 'End own active grant.' })
  relinquish(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.revoke(r.user.id, id);
  }
}
@ApiTags('Link review')
@ApiParam({ name: 'clinicId', type: String, format: 'uuid' })
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@ApiBadRequestResponse()
@ApiConflictResponse()
@ApiNotFoundResponse()
@Controller({ path: 'clinics/:clinicId', version: '1' })
@UseGuards(AuthGuard, ClinicGuard, LinkInputGuard)
@RequireRoles('ADMIN', 'RECEPTIONIST')
export class ReviewController {
  constructor(private service: PatientAccessService) {}
  @Get('patient-link-requests')
  @ApiOperation({
    summary: 'List clinic requests excluding own requests. Filter by status.',
  })
  queue(@Req() r: Staff, @Query() q: Filters) {
    return this.service.requests(r.clinic.actorId, q, r.clinic.clinicId);
  }
  @Get('patient-link-requests/:id')
  @SetMetadata('noInput', true)
  @ApiOperation({
    summary: 'View one request in the caller’s authorized scope.',
  })
  detail(@Req() r: Staff, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.requests(
      r.clinic.actorId,
      new Filters(),
      r.clinic.clinicId,
      id,
    );
  }
  @Get('patient-link-requests/:id/events')
  @ApiOperation({ summary: 'List decision events for a clinic request.' })
  history(
    @Req() r: Staff,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: Page,
  ) {
    return this.service.history(r.clinic, id, q);
  }
  @Post('patient-link-requests/:id/approve')
  @ApiOperation({
    summary:
      'Confirm the target and all applicable IN_PERSON checks. Optionally grant appointment read and creation alongside READ_PROFILE.',
  })
  approve(
    @Req() r: Staff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Approval,
  ) {
    return this.service.decide(r.clinic.actorId, id, b, r.clinic.clinicId);
  }
  @Post('patient-link-requests/:id/reject')
  @ApiOperation({
    summary: 'Reject without granting and erase identity fields.',
  })
  reject(
    @Req() r: Staff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Rejection,
  ) {
    return this.service.decide(r.clinic.actorId, id, b, r.clinic.clinicId);
  }
  @Post('patient-link-requests/:id/question')
  @ApiOperation({ summary: 'Request clarification before review.' })
  ask(
    @Req() r: Staff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Question,
  ) {
    return this.service.decide(r.clinic.actorId, id, b, r.clinic.clinicId);
  }
  @Post('patient-link-requests/:id/expire')
  @SetMetadata('noInput', true)
  @ApiOperation({ summary: 'Expire an open request aged at least 30 days.' })
  expire(@Req() r: Staff, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.decide(
      r.clinic.actorId,
      id,
      'expire',
      r.clinic.clinicId,
    );
  }
  @Get('patients/:id/access')
  @ApiOperation({
    summary:
      'List active grant IDs, account IDs, relationships and grant dates for one patient.',
  })
  grants(
    @Req() r: Staff,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: Page,
  ) {
    return this.service.grants(r.clinic, id, q);
  }
  @Post('patient-access/:id/revoke')
  @ApiOperation({ summary: 'End a single clinic grant with a reason code.' })
  revoke(
    @Req() r: Staff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Withdrawal,
  ) {
    return this.service.revoke(r.clinic.actorId, id, {
      clinicId: r.clinic.clinicId,
      reason: b.reason,
    });
  }
}
