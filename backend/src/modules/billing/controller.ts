import { PaymentsController } from './payments.js';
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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiParam } from '@nestjs/swagger';
import { AuthGuard, type AuthRequest } from '../auth/guard.js';
import { ClinicGuard, RequireRoles } from '../roles/controller.js';
import type { Context } from '../roles/service.js';
import { BillingService } from './service.js';
import { Command, Page, Search } from './dto.js';
type Request = AuthRequest & { clinic: Context };
@ApiTags('Billing')
@ApiBearerAuth()
@ApiParam({ name: 'clinicId' })
@Controller('clinics/:clinicId/invoices')
@UseGuards(AuthGuard, ClinicGuard)
@RequireRoles('ADMIN', 'RECEPTIONIST')
class BillingController {
  constructor(private service: BillingService) {}
  @Get() list(@Req() r: Request, @Query() q: Search) {
    return this.service.list(r.clinic, q);
  }
  @Get('procedures/:patientId') procedures(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() q: Page,
  ) {
    return this.service.procedures(r.clinic, patientId, q.page);
  }
  @Get(':id') detail(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.detail(r.clinic, id);
  }
  @Get(':id/audit') @RequireRoles('ADMIN') audit(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: Page,
  ) {
    return this.service.audit(r.clinic, id, q.page);
  }
  @Post() command(@Req() r: Request, @Body() b: Command) {
    return this.service.command(r.clinic, b);
  }
}
@Module({
  controllers: [BillingController, PaymentsController],
  providers: [BillingService],
})
export class BillingModule {
  static configure(auth: DynamicModule): DynamicModule {
    return { module: BillingModule, imports: [auth] };
  }
}
