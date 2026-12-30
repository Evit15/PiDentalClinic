import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
  DefaultValuePipe,
  ParseIntPipe,
  BadRequestException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiParam } from '@nestjs/swagger';
import { AuthGuard, type AuthRequest } from '../auth/guard.js';
import { ClinicGuard, RequireRoles } from '../roles/controller.js';
import type { Context } from '../roles/service.js';
import { ChangePlan, CreatePlan } from './dto.js';
import { PlanService } from './service.js';
type Request = AuthRequest & { clinic: Context };
@ApiTags('Treatment plans')
@ApiBearerAuth()
@ApiParam({ name: 'clinicId' })
@Controller('clinics/:clinicId/appointments/clinical/:encounterId/plans')
@UseGuards(AuthGuard, ClinicGuard)
@RequireRoles('DOCTOR')
export class PlanController {
  constructor(private plans: PlanService) {}
  @Get()
  list(
    @Req() r: Request,
    @Param('encounterId', ParseUUIDPipe) e: string,
    @Query('page', new DefaultValuePipe(0), ParseIntPipe) page: number,
  ) {
    if (page < 0 || page > 100000) throw new BadRequestException();
    return this.plans.run(r.clinic, e, undefined, undefined, page);
  }
  @Get('options')
  options(@Req() r: Request, @Param('encounterId', ParseUUIDPipe) e: string) {
    return this.plans.options(r.clinic, e);
  }
  @Post()
  create(
    @Req() r: Request,
    @Param('encounterId', ParseUUIDPipe) e: string,
    @Body() b: CreatePlan,
  ) {
    return this.plans.run(r.clinic, e, undefined, b);
  }
  @Get(':id')
  detail(
    @Req() r: Request,
    @Param('encounterId', ParseUUIDPipe) e: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.plans.run(r.clinic, e, id);
  }
  @Post(':id')
  change(
    @Req() r: Request,
    @Param('encounterId', ParseUUIDPipe) e: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: ChangePlan,
  ) {
    return this.plans.run(r.clinic, e, id, b);
  }
}
