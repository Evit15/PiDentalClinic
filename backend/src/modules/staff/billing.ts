import {
  Module,
  Controller,
  Post,
  Param,
  ParseUUIDPipe,
  Body,
  UseGuards,
} from '@nestjs/common';
import { HomeGuard, Clinic } from './workspace.js';
import type { Context } from '../roles/service.js';
import { BillingService } from '../billing/service.js';
import { Command, Search, Page } from '../billing/dto.js';
import {
  FinancialQuery,
  Posting,
  PaymentsController,
} from '../billing/payments.js';
class InvoiceSearch extends Search {}
class InvoicePage extends Page {}
@Controller({ path: 'staff/workspace/billing', version: '1' })
@UseGuards(HomeGuard)
class WebBilling {
  private readonly payments: PaymentsController;
  constructor(private billing: BillingService) {
    this.payments = new PaymentsController(billing);
  }
  @Post('list') list(@Clinic() c: Context, @Body() b: InvoiceSearch) {
    return this.billing.list(c, b);
  }
  @Post('command') command(@Clinic() c: Context, @Body() b: Command) {
    return this.billing.command(c, b);
  }
  @Post(':id/detail') detail(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.billing.detail(c, id);
  }
  @Post(':id/audit') audit(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: InvoicePage,
  ) {
    return this.billing.audit(c, id, b.page);
  }
  @Post(':id/procedures') procedures(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: InvoicePage,
  ) {
    return this.billing.procedures(c, id, b.page);
  }
  @Post(':id/finance/summary') finance_summary(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: FinancialQuery,
  ) {
    return this.payments.summary({ clinic: c }, id, b);
  }
  @Post(':id/finance/history') finance_history(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: FinancialQuery,
  ) {
    return this.payments.history({ clinic: c }, id, b);
  }
  @Post(':id/finance/audit') finance_audit(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: FinancialQuery,
  ) {
    return this.payments.audit({ clinic: c }, id, b);
  }
  @Post(':id/finance/payment') finance_payment(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Posting,
  ) {
    return this.payments.payment({ clinic: c }, id, b);
  }
  @Post(':id/finance/deposit') finance_deposit(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Posting,
  ) {
    return this.payments.deposit({ clinic: c }, id, b);
  }
  @Post(':id/finance/allocation') finance_allocation(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Posting,
  ) {
    return this.payments.allocation({ clinic: c }, id, b);
  }
  @Post(':id/finance/payment-refund') finance_payment_refund(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Posting,
  ) {
    return this.payments.payment_refund({ clinic: c }, id, b);
  }
  @Post(':id/finance/deposit-refund') finance_deposit_refund(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Posting,
  ) {
    return this.payments.deposit_refund({ clinic: c }, id, b);
  }
  @Post(':id/finance/payment-reversal') finance_payment_reversal(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Posting,
  ) {
    return this.payments.payment_reversal({ clinic: c }, id, b);
  }
  @Post(':id/finance/deposit-reversal') finance_deposit_reversal(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Posting,
  ) {
    return this.payments.deposit_reversal({ clinic: c }, id, b);
  }
  @Post(':id/finance/allocation-reversal') finance_allocation_reversal(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Posting,
  ) {
    return this.payments.allocation_reversal({ clinic: c }, id, b);
  }
}
@Module({
  controllers: [WebBilling],
  providers: [HomeGuard, BillingService],
})
export class WebBillingModule {}
