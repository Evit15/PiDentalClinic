import { HistoryQuery, HistoryPage } from './history.js';
import { Query } from '@nestjs/common';
import { PlanController } from '../plans/controller.js';
import { PlanService } from '../plans/service.js';
import {
  Controller,
  Body,
  Get,
  Post,
  Param,
  ParseUUIDPipe,
  Req,
  UseGuards,
  Module,
  type DynamicModule,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiParam,
  ApiCreatedResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import { AuthGuard, type AuthRequest } from '../auth/guard.js';
import { ClinicGuard, RequireRoles } from '../roles/controller.js';
import type { Context } from '../roles/service.js';
import {
  ProcedureChange,
  OpenVisit,
  Examination,
  Sign,
  Append,
  ClinicalView,
} from './dto.js';
import { ClinicalService } from './service.js';
type Request = AuthRequest & { clinic: Context };
@ApiTags('Clinical')
@ApiBearerAuth()
@ApiParam({ name: 'clinicId' })
@Controller('clinics/:clinicId/appointments/clinical')
@UseGuards(AuthGuard, ClinicGuard)
@RequireRoles('DOCTOR')
class ClinicalController {
  constructor(private api: ClinicalService) {}
  @Post('open')
  @ApiCreatedResponse({ type: ClinicalView })
  open(@Req() r: Request, @Body() body: OpenVisit) {
    return this.api.visit(r.clinic, undefined, body);
  }
  @Get(':id/history')
  @ApiOkResponse({ type: HistoryPage })
  history(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: HistoryQuery,
  ) {
    return this.api.history(r.clinic, id, q);
  }
  @Get(':id')
  @ApiOkResponse({ type: ClinicalView })
  detail(@Req() r: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.api.visit(r.clinic, id);
  }
  @Post(':id/procedures')
  @ApiCreatedResponse({ type: ClinicalView })
  procedure(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ProcedureChange,
  ) {
    return this.api.visit(r.clinic, id, body);
  }
  @Post(':id/draft')
  @ApiCreatedResponse({ type: ClinicalView })
  save(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Examination,
  ) {
    return this.api.visit(r.clinic, id, body);
  }
  @Post(':id/sign')
  @ApiCreatedResponse({ type: ClinicalView })
  sign(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Sign,
  ) {
    return this.api.visit(r.clinic, id, body);
  }
  @Post(':id/addenda')
  @ApiCreatedResponse({ type: ClinicalView })
  append(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Append,
  ) {
    return this.api.visit(r.clinic, id, body);
  }
}
@Module({
  controllers: [ClinicalController, PlanController],
  providers: [ClinicalService, PlanService],
})
export class ClinicalModule {
  static configure(auth: DynamicModule): DynamicModule {
    return { module: ClinicalModule, imports: [auth] };
  }
}
