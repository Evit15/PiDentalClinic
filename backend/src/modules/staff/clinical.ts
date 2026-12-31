import {
  Module,
  Controller,
  Post,
  Param,
  ParseUUIDPipe,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, Min, Max } from 'class-validator';
import { HomeGuard, Clinic } from './workspace.js';
import type { Context } from '../roles/service.js';
import { ClinicalService } from '../clinical/service.js';
import { HistoryQuery } from '../clinical/history.js';
import {
  OpenVisit,
  Examination,
  ProcedureChange,
  Sign,
  Append,
} from '../clinical/dto.js';
import { PlanService } from '../plans/service.js';
import { CreatePlan, ChangePlan } from '../plans/dto.js';
class ClinicalPlanPage {
  @ApiPropertyOptional() @IsInt() @Min(0) @Max(100000) page = 0;
}
@Controller({ path: 'staff/workspace/clinical', version: '1' })
@UseGuards(HomeGuard)
class ClinicalWorkspace {
  constructor(
    private clinical: ClinicalService,
    private plans: PlanService,
  ) {}
  @Post('open') open(@Clinic() c: Context, @Body() b: OpenVisit) {
    return this.clinical.visit(c, undefined, b);
  }
  @Post(':id/detail') detail(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.clinical.visit(c, id);
  }
  @Post(':id/history') history(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: HistoryQuery,
  ) {
    return this.clinical.history(c, id, b);
  }
  @Post(':id/draft') draft(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Examination,
  ) {
    return this.clinical.visit(c, id, b);
  }
  @Post(':id/sign') sign(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Sign,
  ) {
    return this.clinical.visit(c, id, b);
  }
  @Post(':id/addenda') append(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Append,
  ) {
    return this.clinical.visit(c, id, b);
  }
  @Post(':id/procedures') procedure(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: ProcedureChange,
  ) {
    return this.clinical.visit(c, id, b);
  }
  @Post(':id/plans/list') list(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: ClinicalPlanPage,
  ) {
    return this.plans.run(c, id, undefined, undefined, b.page);
  }
  @Post(':id/plans/options') options(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.plans.options(c, id);
  }
  @Post(':id/plans/create') create(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: CreatePlan,
  ) {
    return this.plans.run(c, id, undefined, b);
  }
  @Post(':id/plans/:plan/detail') read(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('plan', ParseUUIDPipe) plan: string,
  ) {
    return this.plans.run(c, id, plan);
  }
  @Post(':id/plans/:plan/change') change(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('plan', ParseUUIDPipe) plan: string,
    @Body() b: ChangePlan,
  ) {
    return this.plans.run(c, id, plan, b);
  }
}
@Module({
  controllers: [ClinicalWorkspace],
  providers: [HomeGuard, ClinicalService, PlanService],
})
export class ClinicalWorkspaceModule {}
