import { BadRequestException } from '@nestjs/common';
export const maxPrice = 999999999999n;
export const maxTotal = 999999999999999999n;
export function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new BadRequestException('INVALID_INVOICE');
}
export function amount(value: unknown) {
  requireValid(
    typeof value === 'string' && /^(0|[1-9][0-9]{0,17})$/.test(value),
  );
  return BigInt(value);
}
type Discount = { discountKind: string; discountValue: bigint };
function discount(
  base: bigint,
  { discountKind: k, discountValue: v }: Discount,
) {
  requireValid(typeof v === 'bigint' && v >= 0n);
  if (k === 'BPS') {
    requireValid(v <= 10000n);
    return (base * v + 5000n) / 10000n;
  }
  requireValid((k === 'NONE' && v === 0n) || (k === 'FIXED' && v <= base));
  return v;
}
export function calculate<
  T extends Discount & {
    quantity: number;
    unitPrice: bigint;
    procedureId: string | null;
  },
>(items: T[], invoice: Discount) {
  let subtotal = 0n,
    lineDiscount = 0n;
  const lines = items.map((item) => {
    const { quantity: q, unitPrice: p } = item;
    requireValid(
      Number.isSafeInteger(q) &&
        q > 0 &&
        q <= 999999 &&
        (!item.procedureId || q === 1),
    );
    requireValid(typeof p === 'bigint' && p >= 0n && p <= maxPrice);
    const gross = BigInt(q) * p;
    subtotal += gross;
    requireValid(subtotal <= maxTotal);
    const reduction = discount(gross, item);
    lineDiscount += reduction;
    return { ...item, gross, reduction, net: gross - reduction };
  });
  const invoiceDiscount = discount(subtotal - lineDiscount, invoice);
  const totalDiscount = lineDiscount + invoiceDiscount;
  return {
    lines,
    totals: {
      subtotal,
      lineDiscount,
      invoiceDiscount,
      totalDiscount,
      total: subtotal - totalDiscount,
    },
  };
}
export function serialize(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) =>
    typeof v === 'bigint' ? v.toString() : v,
  );
}
export function localYear(at: Date) {
  return Number(
    new Intl.DateTimeFormat('en', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
    }).format(at),
  );
}
