import { PaymentError } from './payment-error.js';
import {
  Injectable,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
  ForbiddenException,
  HttpException,
} from '@nestjs/common';
import { randomUUID, createHash } from 'node:crypto';
import { Database } from '../../database/database.js';
import type {
  Invoice,
  InvoiceItem,
  Prisma,
} from '../../generated/prisma/client.js';
import { allowed, type Context } from '../roles/service.js';
import { type Command, type Search, validateCommand } from './dto.js';
import {
  calculate,
  requireValid,
  localYear,
  serialize,
  amount,
} from './money.js';

type Tx = Prisma.TransactionClient;
const include = {
  items: { orderBy: { position: 'asc' } },
  patient: { select: { patientCode: true, fullName: true } },
} as const;
type Detail = Prisma.InvoiceGetPayload<{ include: typeof include }>;
function view({ patient, planId, ...row }: Detail) {
  return {
    ...row,
    patientName: row.patientName ?? patient.fullName,
    patientCode: row.patientCode ?? patient.patientCode,
    hasPlan: !!planId,
  };
}
function page(p = '0') {
  return { take: 25, skip: Number(p) * 25 };
}
function conflict(): never {
  throw new ConflictException('BILLING_CONFLICT');
}
async function load(tx: Tx, clinicId: string, id: string) {
  const row = await tx.invoice.findFirst({ where: { clinicId, id }, include });
  if (!row) throw new NotFoundException();
  return row;
}
const snapshot = (i: Invoice & { items: InvoiceItem[] }) => ({
  status: i.status,
  number: i.number,
  discountKind: i.discountKind,
  discountValue: i.discountValue,
  subtotal: i.subtotal,
  lineDiscount: i.lineDiscount,
  invoiceDiscount: i.invoiceDiscount,
  totalDiscount: i.totalDiscount,
  total: i.total,
  items: i.items,
  replacementFor: i.replacementFor,
});
@Injectable()
export class BillingService {
  constructor(private db: Database) {}
  async run(
    c: Context,
    work: (tx: Tx, admin: boolean) => Promise<unknown>,
    attempt = 0,
  ): Promise<unknown> {
    if (!this.db.client) throw new ServiceUnavailableException();
    try {
      const data = await this.db.client.$transaction(
        async (tx) => {
          const roles = await tx.$queryRaw<
            { role: string }[]
          >`SELECT r.role::text FROM clinic_roles r JOIN clinic_memberships m ON m.id=r.member_id JOIN users u ON u.id=m.user_id WHERE m.clinic_id=${c.clinicId}::uuid AND u.id=${c.actorId}::uuid AND r.status='ACTIVE' FOR SHARE`;
          await allowed(tx, c, ['ADMIN', 'RECEPTIONIST']);
          return work(
            tx,
            roles.some((r) => r.role === 'ADMIN'),
          );
        },
        { isolationLevel: 'ReadCommitted', timeout: 15000 },
      );
      return JSON.parse(serialize(data)) as unknown;
    } catch (e) {
      if (e instanceof HttpException) throw e;
      if (e && typeof e === 'object' && 'code' in e && e.code === 'P2034') {
        if (attempt < 2) return this.run(c, work, attempt + 1);
        throw new PaymentError('CONCURRENT_CHANGE');
      }
      if (
        e &&
        typeof e === 'object' &&
        'code' in e &&
        ['P2002', 'P2034', 'P2025'].includes(String(e.code))
      )
        conflict();
      throw new ServiceUnavailableException();
    }
  }
  list(c: Context, q: Search) {
    const { clinicId } = c;
    return this.run(c, async (tx) => {
      const term = { contains: q.search, mode: 'insensitive' } as const;
      const start = q.date ? new Date(q.date + 'T00:00:00+07:00') : undefined;
      const rows = await tx.invoice.findMany({
        where: {
          clinicId,
          patientId: q.patientId,
          status: q.status,
          createdAt: start
            ? { gte: start, lt: new Date(+start + 86400000) }
            : undefined,
          OR: q.search
            ? [
                { number: term },
                { patientName: term },
                { patientCode: term },
                { patient: { fullName: term } },
                { patient: { patientCode: term } },
              ]
            : undefined,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...page(q.page),
        include: { patient: include.patient },
      });
      return rows.map(({ patient, planId, ...row }) => ({
        ...row,
        patientName: row.patientName ?? patient.fullName,
        patientCode: row.patientCode ?? patient.patientCode,
        hasPlan: !!planId,
      }));
    });
  }
  detail(c: Context, id: string) {
    return this.run(c, async (tx) => view(await load(tx, c.clinicId, id)));
  }
  audit(c: Context, invoiceId: string, p?: string) {
    return this.run(c, async (tx, admin) => {
      if (!admin) throw new ForbiddenException();
      return tx.invoiceEvent.findMany({
        where: { clinicId: c.clinicId, invoiceId },
        omit: { fingerprint: true },
        orderBy: { version: 'desc' },
        ...page(p),
      });
    });
  }
  procedures(c: Context, patientId: string, p?: string) {
    return this.run(c, async (tx) => {
      const rows = await tx.dentalProcedure.findMany({
        where: {
          clinicId: c.clinicId,
          encounter: { patientId },
          status: 'COMPLETED',
        },
        select: {
          id: true,
          serviceCode: true,
          serviceName: true,
          completedAt: true,
          service: { select: { currentPrice: true } },
          charges: { where: { released: false }, select: { released: true } },
        },
        orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
        ...page(p),
      });
      return rows.map(({ service, charges, ...r }) => ({
        ...r,
        unitPrice: service.currentPrice,
        allocated: charges.length > 0,
        eligible: charges.length === 0,
      }));
    });
  }
  command(c: Context, b: Command) {
    validateCommand(b);
    const { clinicId, actorId } = c;
    const { kind, requestId, reason } = b;
    const fingerprint = createHash('sha256')
      .update(JSON.stringify(b, Object.keys(b).sort()))
      .digest('hex');
    return this.run(c, async (tx, admin) => {
      if (
        ['REPLACE', 'REFRESH', 'OVERRIDE', 'DISCOUNT'].includes(kind) &&
        !admin
      )
        throw new ForbiddenException();
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${clinicId + requestId},0))`;
      const repeat = await tx.invoiceEvent.findUnique({
        where: { clinicId_requestId: { clinicId, requestId } },
      });
      if (repeat) {
        if (repeat.actorId !== actorId || repeat.fingerprint !== fingerprint)
          conflict();
        return view(await load(tx, clinicId, repeat.invoiceId));
      }
      let previous: Detail | undefined;
      if (b.invoiceId) {
        await tx.$queryRaw`SELECT id FROM invoices WHERE clinic_id=${clinicId}::uuid AND id=${b.invoiceId}::uuid FOR UPDATE`;
        previous = await load(tx, clinicId, b.invoiceId);
        if (previous.version !== b.version) conflict();
      }
      let invoiceId: string;
      if (kind === 'CREATE' || kind === 'REPLACE') {
        if (kind === 'REPLACE' && previous?.status !== 'CANCELLED') conflict();
        const patientId = previous?.patientId ?? b.patientId!;
        requireValid(
          await tx.patient.findFirst({
            where: { clinicId, id: patientId, status: 'ACTIVE' },
            select: { id: true },
          }),
        );
        invoiceId = (
          await tx.invoice.create({
            data: {
              clinicId,
              patientId,
              replacementFor: previous?.id,
              createdBy: actorId,
              updatedBy: actorId,
            },
          })
        ).id;
      } else {
        const row = previous!;
        invoiceId = row.id;
        if (kind === 'CANCEL') {
          if (row.status === 'CANCELLED') conflict();
          if (row.status === 'ISSUED' && !admin) throw new ForbiddenException();
          if (row.status === 'ISSUED') {
            const [result] = await tx.$queryRaw<
              { blocked: boolean }[]
            >`SELECT payment_settled(${invoiceId}::uuid)>0 blocked`;
            if (result.blocked) throw new PaymentError('SETTLEMENT_REMAINS');
          }
          await tx.invoice.update({
            where: { id: invoiceId },
            data: {
              status: 'CANCELLED',
              reason,
              cancelledAt: new Date(),
              cancelledBy: actorId,
              updatedBy: actorId,
              version: { increment: 1 },
            },
          });
          await tx.invoiceItem.updateMany({
            where: { invoiceId },
            data: { released: true },
          });
        } else {
          if (row.status !== 'DRAFT') conflict();
          await change(tx, c, row, b, admin);
        }
      }
      const next = await load(tx, clinicId, invoiceId);
      const changes = JSON.parse(
        serialize({
          before: previous && kind !== 'REPLACE' ? snapshot(previous) : null,
          after: snapshot(next),
          itemId: b.itemId,
          confirmed: b.confirmed,
          requested: b.value,
        }),
      ) as Prisma.InputJsonObject;
      await tx.invoiceEvent.create({
        data: {
          clinicId,
          invoiceId,
          requestId,
          actorId,
          kind,
          reason,
          version: next.version,
          fingerprint,
          changes,
        },
      });
      return view(next);
    });
  }
}

async function change(
  tx: Tx,
  c: Context,
  row: Detail,
  b: Command,
  admin: boolean,
) {
  const { clinicId, actorId } = c;
  const { id: invoiceId, patientId } = row;
  const { kind } = b;
  const lines = row.items.map((i) => ({ ...i }));
  const target = lines.find((i) => i.id === b.itemId);
  if (b.itemId) requireValid(target);
  if (
    !admin &&
    kind !== 'ISSUE' &&
    (row.discountKind !== 'NONE' ||
      lines.some(
        (i) => i.discountKind !== 'NONE' || i.priceSource !== 'CATALOG',
      ))
  )
    throw new ForbiddenException();
  const data: Prisma.InvoiceUncheckedUpdateInput = {
    updatedBy: actorId,
    version: { increment: 1 },
  };
  const discount = {
    discountKind: row.discountKind,
    discountValue: row.discountValue,
  };
  if (kind === 'LINK' || kind === 'UNLINK') {
    const doctorId = await allowed(tx, c, ['DOCTOR']);
    requireValid(
      await tx.treatmentPlan.findFirst({
        where: {
          id: b.planId ?? row.planId ?? '',
          clinicId,
          patientId,
          doctorId,
          authorId: actorId,
        },
        select: { id: true },
      }),
    );
    data.planId = b.planId ?? null;
  } else if (kind === 'MANUAL_SERVICE' || kind === 'PROCEDURE') {
    requireValid(lines.length < 100);
    const procedure = b.procedureId
      ? await tx.dentalProcedure.findFirst({
          where: {
            id: b.procedureId,
            clinicId,
            encounter: { patientId },
            status: 'COMPLETED',
          },
          select: { serviceId: true, serviceCode: true, serviceName: true },
        })
      : null;
    if (b.procedureId) requireValid(procedure);
    const service = await tx.service.findFirst({
      where: {
        clinicId,
        id: procedure?.serviceId ?? b.serviceId,
        ...(!procedure
          ? ({ status: 'ACTIVE', category: { status: 'ACTIVE' } } as const)
          : {}),
      },
      select: { id: true, name: true, serviceCode: true, currentPrice: true },
    });
    requireValid(service);
    lines.push({
      id: randomUUID(),
      clinicId,
      invoiceId,
      position: (lines.at(-1)?.position ?? 0) + 1,
      source: kind,
      procedureId: b.procedureId ?? null,
      quantity: b.quantity ?? 1,
      serviceId: service.id,
      serviceCode: procedure?.serviceCode ?? service.serviceCode,
      serviceName: procedure?.serviceName ?? service.name,
      priceSource: 'CATALOG',
      unitPrice: service.currentPrice,
      discountKind: 'NONE',
      discountValue: 0n,
      gross: 0n,
      reduction: 0n,
      net: 0n,
      released: false,
    });
  } else if (kind === 'REMOVE') {
    lines.splice(lines.indexOf(target!), 1);
    await tx.invoiceItem.delete({ where: { id: target!.id } });
  } else if (kind === 'QUANTITY') {
    requireValid(!target!.procedureId);
    target!.quantity = b.quantity!;
  } else if (kind === 'DISCOUNT') {
    Object.assign(target ?? discount, {
      discountKind: b.discountKind,
      discountValue: amount(b.value),
    });
  } else if (kind === 'REFRESH' || kind === 'OVERRIDE') {
    target!.priceSource = kind;
    target!.unitPrice =
      kind === 'OVERRIDE'
        ? amount(b.value)
        : (
            await tx.service.findUniqueOrThrow({
              where: { id: target!.serviceId },
              select: { currentPrice: true },
            })
          ).currentPrice;
  } else if (kind === 'ISSUE') {
    requireValid(lines.length > 0);
    const patient = await tx.patient.findFirst({
      where: { id: patientId, clinicId, status: 'ACTIVE' },
      select: include.patient.select,
    });
    requireValid(patient);
    const ids = lines.flatMap((i) => (i.procedureId ? [i.procedureId] : []));
    requireValid(
      (await tx.dentalProcedure.count({
        where: {
          id: { in: ids },
          clinicId,
          status: 'COMPLETED',
          encounter: { patientId },
          charges: { some: { invoiceId, released: false } },
        },
      })) === ids.length,
    );
    const issuedAt = new Date();
    const year = localYear(issuedAt);
    const [counter] = await tx.$queryRaw<
      { last: number }[]
    >`INSERT INTO invoice_counters(clinic_id,year,last) VALUES (${clinicId}::uuid,${year},1) ON CONFLICT (clinic_id,year) DO UPDATE SET last=invoice_counters.last+1 WHERE invoice_counters.last<999999 RETURNING last`;
    if (!counter) conflict();
    Object.assign(data, {
      issuedAt,
      issuedBy: actorId,
      status: 'ISSUED',
      number: `INV-${year}-${String(counter.last).padStart(6, '0')}`,
      patientName: patient.fullName,
      patientCode: patient.patientCode,
    });
  }
  const result = calculate(lines, discount);
  for (const item of result.lines) {
    const old = row.items.find((i) => i.id === item.id);
    if (!old) await tx.invoiceItem.create({ data: item });
    else if (item.id === b.itemId)
      await tx.invoiceItem.update({ where: { id: item.id }, data: item });
    else
      requireValid(
        old.net === item.net &&
          old.gross === item.gross &&
          old.reduction === item.reduction,
      );
  }
  await tx.invoice.update({
    where: { id: invoiceId, version: row.version },
    data: { ...data, ...discount, ...result.totals },
  });
}
