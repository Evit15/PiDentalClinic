import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiParam,
  ApiProperty as Field,
  ApiPropertyOptional as Optional,
  ApiTags,
} from '@nestjs/swagger';
import {
  IsUUID,
  IsIn,
  Matches,
  ValidateIf,
  IsDateString,
} from 'class-validator';
import { createHash } from 'node:crypto';
import { AuthGuard } from '../auth/guard.js';
import { ClinicGuard, RequireRoles } from '../roles/controller.js';
import { allowed, type Context } from '../roles/service.js';
import type { FinancialEntry, Prisma } from '../../generated/prisma/client.js';
import { BillingService } from './service.js';
import { Page } from './dto.js';
import { PaymentError } from './payment-error.js';
type Tx = Prisma.TransactionClient;
type Request = { clinic: Context };
const optional = () => ValidateIf((_, v) => v !== undefined);
const methods = ['CASH', 'BANK_TRANSFER', 'CARD', 'OTHER'];
const operations = [
  'PAYMENT',
  'DEPOSIT',
  'ALLOCATION',
  'PAYMENT_REFUND',
  'DEPOSIT_REFUND',
  'PAYMENT_REVERSAL',
  'DEPOSIT_REVERSAL',
  'ALLOCATION_REVERSAL',
] as const;
type Kind = (typeof operations)[number];
export class Posting {
  @Field() @IsUUID() requestId!: string;
  @Field() @Matches(/^[1-9][0-9]{0,17}$/) amount!: string;
  @Optional() @optional() @IsUUID() invoiceId?: string;
  @Optional() @optional() @IsUUID() originalId?: string;
  @Optional({ enum: methods }) @optional() @IsIn(methods) method?: string;
  @Optional()
  @optional()
  @Matches(/^[A-Za-z0-9._/-]{1,80}$/)
  reference?: string;
  @Optional() @optional() @Matches(/^[^\x00-\x1f]{1,240}$/) reason?: string;
}
export class FinancialQuery extends Page {
  @Optional() @optional() @IsUUID() invoiceId?: string;
  @Optional() @optional() @IsIn(methods) method?: string;
  @Optional() @optional() @IsIn([...operations]) kind?: string;
  @Optional() @optional() @Matches(/^PAY-\d{4}-\d{6}$/) number?: string;
  @Optional() @optional() @IsDateString({ strict: true }) from?: string;
  @Optional() @optional() @IsDateString({ strict: true }) to?: string;
}
export function validatePosting(kind: Kind, b: Posting) {
  const privileged = kind.includes('_');
  const external =
    kind === 'PAYMENT' || kind === 'DEPOSIT' || kind.endsWith('_REFUND');
  if (privileged && !b.reason?.trim())
    throw new PaymentError('REASON_REQUIRED', 400);
  const required = b.method === 'CARD' || b.method === 'BANK_TRANSFER';
  if (required && !b.reference)
    throw new PaymentError('REFERENCE_REQUIRED', 400);
  if (
    (b.reference !== undefined) !== required ||
    (b.reason !== undefined) !== privileged ||
    (b.invoiceId !== undefined) !==
      (kind === 'PAYMENT' || kind === 'ALLOCATION') ||
    (b.originalId !== undefined) !== (privileged || kind === 'ALLOCATION') ||
    (b.method !== undefined) !== external
  )
    throw new PaymentError('INVALID_RELATIONSHIP', 400);
  if (
    [b.reference, b.reason].some(
      (v) =>
        v &&
        (/(?:\d[ .-]*){12}/.test(v) ||
          /\b(cvv|pin|password|otp|cvc)\b/i.test(v)),
    )
  )
    throw new PaymentError('UNSAFE_REFERENCE', 400);
}
async function lockPatient(tx: Tx, c: string, p: string) {
  const rows =
    await tx.$queryRaw`SELECT id FROM patients WHERE clinic_id=${c}::uuid AND id=${p}::uuid FOR UPDATE`;
  if (!(rows as unknown[]).length) throw new NotFoundException();
}
function result(e: FinancialEntry) {
  return {
    id: e.id,
    number: e.number,
    postedAt: e.postedAt,
    summary: (e.audit as Prisma.JsonObject).after,
  };
}
async function post(
  tx: Tx,
  c: Context,
  patientId: string,
  kind: Kind,
  b: Posting,
) {
  const { actorId, clinicId } = c;
  const memberId = await allowed(
    tx,
    c,
    kind.includes('_') ? ['ADMIN'] : ['ADMIN', 'RECEPTIONIST'],
  );
  validatePosting(kind, b);
  const { requestId, originalId, method, reference, reason } = b;
  const amount = BigInt(b.amount);
  const fingerprint = createHash('sha256')
    .update(
      JSON.stringify([
        kind,
        patientId,
        b.invoiceId,
        originalId,
        b.amount,
        method,
        reference,
        reason,
      ]),
    )
    .digest('hex');
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${(clinicId + actorId + requestId).toLowerCase()},0))`;
  const entries = tx.financialEntry;
  const previous = await entries.findFirst({
    where: { clinicId, actorId, requestId },
  });
  if (previous) {
    if (previous.fingerprint !== fingerprint)
      throw new PaymentError('IDEMPOTENCY_CONFLICT');
    return result(previous);
  }
  await lockPatient(tx, clinicId, patientId);
  let invoiceId = b.invoiceId;
  if (originalId) {
    const source = await entries.findFirst({
      where: { clinicId, patientId, id: originalId },
    });
    if (!source) throw new NotFoundException();
    if (
      source.kind !== (kind === 'ALLOCATION' ? 'DEPOSIT' : kind.split('_')[0])
    )
      throw new PaymentError('INVALID_RELATIONSHIP');
    if (kind !== 'ALLOCATION') invoiceId = source.invoiceId ?? undefined;
    const [row] = await tx.$queryRaw<
      { remaining: bigint }[]
    >`SELECT payment_remaining(${originalId}::uuid) remaining`;
    if (kind.endsWith('_REVERSAL')) {
      if (await entries.count({ where: { originalId, kind } }))
        throw new PaymentError('ALREADY_REVERSED');
      if (amount !== source.amount || amount !== row.remaining)
        throw new PaymentError('NOT_REVERSIBLE');
    }
    if (amount > row.remaining)
      throw new PaymentError(
        kind === 'ALLOCATION' ? 'INSUFFICIENT_DEPOSIT' : 'EXCESSIVE_REFUND',
      );
  }
  if (invoiceId) {
    const [inv] = await tx.$queryRaw<
      { status: string; due: bigint }[]
    >`SELECT status,(total-payment_settled(id))::bigint due FROM invoices WHERE clinic_id=${clinicId}::uuid AND patient_id=${patientId}::uuid AND id=${invoiceId}::uuid FOR UPDATE`;
    if (!inv) throw new NotFoundException();
    if (inv.status !== 'ISSUED') throw new PaymentError('INVOICE_INELIGIBLE');
    if (!kind.includes('_') && amount > inv.due)
      throw new PaymentError(
        inv.due === 0n ? 'ALREADY_PAID' : 'EXCEEDS_OUTSTANDING',
      );
  }
  return result(
    await entries.create({
      data: {
        actorId,
        clinicId,
        memberId,
        patientId,
        invoiceId,
        kind,
        amount,
        originalId,
        method,
        reference,
        reason,
        requestId,
        fingerprint,
      },
    }),
  );
}

@ApiTags('Payments')
@ApiBearerAuth()
@ApiParam({ name: 'clinicId' })
@ApiParam({ name: 'patientId' })
@Controller('clinics/:clinicId/finance/:patientId')
@UseGuards(AuthGuard, ClinicGuard)
@RequireRoles('ADMIN', 'RECEPTIONIST')
export class PaymentsController {
  constructor(private service: BillingService) {}
  @Get() summary(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) p: string,
    @Query() q: FinancialQuery,
  ) {
    const c = r.clinic.clinicId;
    return this.service.run(r.clinic, async (tx) => {
      await lockPatient(tx, c, p);
      const i = q.invoiceId ?? null;
      if (
        i &&
        !(await tx.invoice.count({
          where: { id: i, clinicId: c, patientId: p },
        }))
      )
        throw new NotFoundException();
      const [row] = await tx.$queryRaw<
        { summary: Prisma.JsonObject }[]
      >`SELECT payment_summary(${c}::uuid,${p}::uuid,${i}::uuid) summary`;
      const rows = await tx.$queryRaw<
        { invoice: Prisma.JsonObject }[]
      >`SELECT payment_invoice(v) invoice FROM invoices v WHERE clinic_id=${c}::uuid AND patient_id=${p}::uuid AND status='ISSUED' AND total>payment_settled(id) ORDER BY issued_at,id LIMIT 25 OFFSET ${Number(q.page ?? 0) * 25}`;
      return { ...row.summary, invoices: rows.map((v) => v.invoice) };
    });
  }
  @Get('history') history(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) p: string,
    @Query() q: FinancialQuery,
  ) {
    return this.read(r.clinic, p, q, false);
  }
  @Get('audit') @RequireRoles('ADMIN') audit(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) p: string,
    @Query() q: FinancialQuery,
  ) {
    return this.read(r.clinic, p, q, true);
  }
  private read(
    c: Context,
    patientId: string,
    q: FinancialQuery,
    audit: boolean,
  ) {
    return this.service.run(c, async (tx, admin) => {
      if (audit && !admin) throw new ForbiddenException();
      await lockPatient(tx, c.clinicId, patientId);
      const rows = await tx.financialEntry.findMany({
        where: {
          clinicId: c.clinicId,
          patientId,
          invoiceId: q.invoiceId,
          kind: q.kind,
          method: q.method,
          number: q.number,
          postedAt: {
            gte: q.from ? new Date(q.from) : undefined,
            lt: q.to ? new Date(q.to) : undefined,
          },
        },
        include: {
          original: { select: { number: true } },
          invoice: { select: { number: true } },
        },
        orderBy: [{ postedAt: 'desc' }, { id: 'desc' }],
        take: 25,
        skip: Number(q.page ?? 0) * 25,
      });
      const balances = await tx.$queryRaw<
        { id: string; remaining: bigint | null }[]
      >`SELECT id,payment_remaining(id) remaining FROM financial_entries WHERE id=ANY(${rows.map((v) => v.id)}::uuid[])`;
      return rows.map(
        ({
          audit: snapshot,
          actorId,
          memberId,
          requestId,
          reason,
          fingerprint,
          ...e
        }) => ({
          ...e,
          remaining: balances.find((b) => b.id === e.id)?.remaining,
          ...(audit
            ? { snapshot, actorId, memberId, requestId, reason, fingerprint }
            : {}),
        }),
      );
    });
  }
  @Post('payment') payment(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) p: string,
    @Body() b: Posting,
  ) {
    return this.service.run(r.clinic, (tx) =>
      post(tx, r.clinic, p, 'PAYMENT', b),
    );
  }
  @Post('deposit') deposit(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) p: string,
    @Body() b: Posting,
  ) {
    return this.service.run(r.clinic, (tx) =>
      post(tx, r.clinic, p, 'DEPOSIT', b),
    );
  }
  @Post('allocation') allocation(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) p: string,
    @Body() b: Posting,
  ) {
    return this.service.run(r.clinic, (tx) =>
      post(tx, r.clinic, p, 'ALLOCATION', b),
    );
  }
  @Post('payment-refund') @RequireRoles('ADMIN') payment_refund(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) p: string,
    @Body() b: Posting,
  ) {
    return this.service.run(r.clinic, (tx) =>
      post(tx, r.clinic, p, 'PAYMENT_REFUND', b),
    );
  }
  @Post('deposit-refund') @RequireRoles('ADMIN') deposit_refund(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) p: string,
    @Body() b: Posting,
  ) {
    return this.service.run(r.clinic, (tx) =>
      post(tx, r.clinic, p, 'DEPOSIT_REFUND', b),
    );
  }
  @Post('payment-reversal') @RequireRoles('ADMIN') payment_reversal(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) p: string,
    @Body() b: Posting,
  ) {
    return this.service.run(r.clinic, (tx) =>
      post(tx, r.clinic, p, 'PAYMENT_REVERSAL', b),
    );
  }
  @Post('deposit-reversal') @RequireRoles('ADMIN') deposit_reversal(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) p: string,
    @Body() b: Posting,
  ) {
    return this.service.run(r.clinic, (tx) =>
      post(tx, r.clinic, p, 'DEPOSIT_REVERSAL', b),
    );
  }
  @Post('allocation-reversal') @RequireRoles('ADMIN') allocation_reversal(
    @Req() r: Request,
    @Param('patientId', ParseUUIDPipe) p: string,
    @Body() b: Posting,
  ) {
    return this.service.run(r.clinic, (tx) =>
      post(tx, r.clinic, p, 'ALLOCATION_REVERSAL', b),
    );
  }
}
