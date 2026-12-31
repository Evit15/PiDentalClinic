import type { Prisma } from '../../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;
const kinds = [
  'PAYMENT',
  'DEPOSIT',
  'PAYMENT_REFUND',
  'DEPOSIT_REFUND',
  'PAYMENT_REVERSAL',
  'DEPOSIT_REVERSAL',
  'ALLOCATION',
  'ALLOCATION_REVERSAL',
] as const;
export function movements(
  rows: { kind: string; _sum: { amount: bigint | null } }[],
) {
  const amount = (kind: (typeof kinds)[number]) =>
    rows.find((row) => row.kind === kind)?._sum.amount ?? 0n;
  const receipts = amount('PAYMENT') + amount('DEPOSIT');
  const refunds = amount('PAYMENT_REFUND') + amount('DEPOSIT_REFUND');
  const corrections = amount('PAYMENT_REVERSAL') + amount('DEPOSIT_REVERSAL');
  return {
    ...Object.fromEntries(kinds.map((k) => [k, String(amount(k))])),
    receipts: String(receipts),
    refunds: String(refunds),
    corrections: String(corrections),
    correctionEffect: String(-corrections),
    netReceipts: String(receipts - refunds - corrections),
  };
}

export async function finance(
  tx: Tx,
  clinicId: string,
  day: { gte: Date; lt: Date },
) {
  const issued = await tx.invoice.aggregate({
    where: { clinicId, issuedAt: day, status: { in: ['ISSUED', 'CANCELLED'] } },
    _sum: { total: true },
    _count: true,
  });
  const cancelled = await tx.invoice.aggregate({
    where: {
      clinicId,
      issuedAt: { not: null },
      cancelledAt: day,
      status: 'CANCELLED',
    },
    _sum: { total: true },
    _count: true,
  });
  const ledger = await tx.financialEntry.groupBy({
    by: ['kind'],
    where: { clinicId, postedAt: day },
    _sum: { amount: true },
  });
  const byMethod = await tx.financialEntry.groupBy({
    by: ['method', 'kind'],
    where: { clinicId, postedAt: day, method: { not: null } },
    _sum: { amount: true },
    orderBy: [{ method: 'asc' }, { kind: 'asc' }],
  });
  const methods = byMethod.map((r) => ({
    method: r.method,
    kind: r.kind,
    amount: String(r._sum.amount ?? 0n),
  }));
  const [work] = await tx.$queryRaw<
    { gross: string; unbilled: number; procedures: number }[]
  >`
 SELECT coalesce(sum(line.gross),0)::text gross,count(*) FILTER(WHERE line.gross IS NULL)::int unbilled,count(*)::int procedures
 FROM dental_procedures p LEFT JOIN LATERAL (
 SELECT sum(i.gross) gross FROM invoice_items i JOIN invoices v ON v.id=i.invoice_id AND v.clinic_id=i.clinic_id
 WHERE i.clinic_id=p.clinic_id AND i.procedure_id=p.id AND v.issued_at<${day.lt}
 AND (v.cancelled_at IS NULL OR v.cancelled_at>=${day.lt}) AND v.status IN ('ISSUED','CANCELLED')
 ) line ON true WHERE p.clinic_id=${clinicId}::uuid AND p.status='COMPLETED'
 AND p.completed_at>=${day.gte} AND p.completed_at<${day.lt}`;
  const current = await balances(tx, clinicId);
  const issuedValue = issued._sum.total ?? 0n,
    cancelledValue = cancelled._sum.total ?? 0n;
  return {
    ...work,
    methods,
    ...current,
    ...movements(ledger),
    issued: String(issuedValue),
    cancelled: String(cancelledValue),
    netInvoiced: String(issuedValue - cancelledValue),
    invoiceCount: issued._count,
    cancellationCount: cancelled._count,
    empty:
      !issued._count && !cancelled._count && !ledger.length && !work.procedures,
  };
}

export async function balances(tx: Tx, clinicId: string) {
  const [current] = await tx.$queryRaw<
    {
      outstanding: string;
      debtPatients: number;
      debtInvoices: number;
      available: string;
      calculatedAt: Date;
    }[]
  >`
 WITH due AS MATERIALIZED (SELECT patient_id,total-payment_settled(id) amount FROM invoices WHERE clinic_id=${clinicId}::uuid AND status='ISSUED')
 SELECT transaction_timestamp() "calculatedAt",
 (SELECT count(distinct patient_id)::int FROM due WHERE amount>0) "debtPatients",
 (SELECT count(*)::int FROM due WHERE amount>0) "debtInvoices",
 (SELECT coalesce(sum(amount),0)::text FROM due) outstanding,
 (SELECT coalesce(sum(payment_remaining(id)),0)::text FROM financial_entries WHERE clinic_id=${clinicId}::uuid AND kind='DEPOSIT') available`;
  return current;
}
import { Prisma as SQL } from '../../generated/prisma/client.js';
import type { Filter } from './activity.js';

export async function services(tx: Tx, f: Filter) {
  const { clinic, day, service } = f;
  const rows = await tx.$queryRaw<
    {
      id: string;
      code: string;
      name: string;
      procedures: number;
      unbilled: number;
      gross: string;
      quantity: string;
      manual: string;
      lineGross: string;
      lineNet: string;
      manualGross: string;
    }[]
  >`
 WITH eligible AS (
 SELECT i.* FROM invoice_items i JOIN invoices v ON v.id=i.invoice_id AND v.clinic_id=i.clinic_id
 WHERE v.clinic_id=${clinic}::uuid AND v.issued_at<${day.lt} AND (v.cancelled_at IS NULL OR v.cancelled_at>=${day.lt})
 AND v.status IN ('ISSUED','CANCELLED') ${service ? SQL.sql`AND i.service_id=${service}::uuid` : SQL.empty}
 ),work AS (
 SELECT procedure_id,sum(gross) gross FROM eligible GROUP BY procedure_id
 ), facts AS (
 SELECT p.service_id id,p.service_code_snapshot code,p.service_name_snapshot name,1 completed,
 (w.gross IS NULL)::int unbilled,coalesce(w.gross,0) gross,0 qty,0 manual,0 billed,0 net,0 manual_gross
 FROM dental_procedures p LEFT JOIN work w ON w.procedure_id=p.id
 WHERE p.clinic_id=${clinic}::uuid AND p.status='COMPLETED' AND p.completed_at>=${day.gte} AND p.completed_at<${day.lt}
 ${service ? SQL.sql`AND p.service_id=${service}::uuid` : SQL.empty}
 UNION ALL
 SELECT i.service_id,i.service_code,i.service_name,0,0,0,i.quantity,
 CASE WHEN i.source='MANUAL_SERVICE' THEN i.quantity ELSE 0 END,i.gross,i.net,
 CASE WHEN i.source='MANUAL_SERVICE' THEN i.gross ELSE 0 END FROM eligible i JOIN invoices v ON v.id=i.invoice_id
 WHERE v.issued_at>=${day.gte})
 SELECT id,code,name,sum(completed)::int procedures,sum(unbilled)::int unbilled,sum(gross)::text gross,
 sum(qty)::text quantity,sum(manual)::text manual,sum(billed)::text "lineGross",sum(net)::text "lineNet",sum(manual_gross)::text "manualGross"
 FROM facts GROUP BY id,code,name ORDER BY code,name,id LIMIT 26 OFFSET ${(f.page - 1) * 25}`;
  return { items: rows.slice(0, 25), more: rows.length > 25 };
}

export async function debt(tx: Tx, clinic: string, page: number) {
  const rows = await tx.$queryRaw<
    { code: string; amount: string; invoiceCount: number }[]
  >`
 WITH due AS (SELECT patient_id,total-payment_settled(id) balance FROM invoices WHERE clinic_id=${clinic}::uuid AND status='ISSUED')
 SELECT p.patient_code code,sum(d.balance)::text amount,count(*)::int "invoiceCount" FROM due d
 JOIN patients p ON p.id=d.patient_id AND p.clinic_id=${clinic}::uuid WHERE d.balance>0
 GROUP BY p.patient_code ORDER BY p.patient_code LIMIT 26 OFFSET ${(page - 1) * 25}`;
  return { items: rows.slice(0, 25), more: rows.length > 25 };
}
