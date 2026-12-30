import { BadRequestException } from '@nestjs/common';
import type { ExceptionKind } from '../../generated/prisma/client.js';
export const timeZone = 'Asia/Ho_Chi_Minh';
export type Span = { startMinute: number; endMinute: number };
export function dateKey(d: Date) {
  return d.toISOString().slice(0, 10);
}
export function calendar(s: string) {
  const d = new Date(s + 'T00:00:00Z');
  if (!/^20\d\d-\d\d-\d\d$/.test(s) || !Number.isFinite(+d) || dateKey(d) !== s)
    throw new BadRequestException();
  return d;
}
// The fixed business zone observes UTC+07 throughout the accepted calendar.
export function midnight(s: string) {
  return +calendar(s) - 420 * 60000;
}
export function ordered<T extends Span>(rows: T[]) {
  const result = [...rows].sort((a, b) => a.startMinute - b.startMinute);
  let end = 0;
  for (const r of result) {
    if (
      !Number.isInteger(r.startMinute) ||
      !Number.isInteger(r.endMinute) ||
      r.startMinute < end ||
      r.startMinute >= r.endMinute ||
      r.endMinute > 1440
    )
      throw new BadRequestException();
    end = r.endMinute;
  }
  return result;
}
export function effective(
  weekly: Span[],
  kind?: ExceptionKind,
  changes: Span[] = [],
) {
  if (kind === 'FULL_DAY_OFF') return [];
  let rows = ordered(kind === 'REPLACE_DAY_SCHEDULE' ? changes : weekly);
  if (kind === 'BLOCK_INTERVALS')
    for (const block of ordered(changes)) {
      rows = rows.flatMap(({ startMinute: a, endMinute: b }) =>
        [
          { startMinute: a, endMinute: Math.min(b, block.startMinute) },
          { startMinute: Math.max(a, block.endMinute), endMinute: b },
        ].filter((r) => r.startMinute < r.endMinute),
      );
    }
  const result: Span[] = [];
  for (const { startMinute, endMinute } of rows) {
    const last = result.at(-1);
    if (last?.endMinute === startMinute) last.endMinute = endMinute;
    else result.push({ startMinute, endMinute });
  }
  return result;
}
export function absolute(base: number, { startMinute, endMinute }: Span) {
  return {
    start: new Date(base + 60000 * startMinute),
    end: new Date(base + 60000 * endMinute),
  };
}
export function candidates(
  base: number,
  rows: Span[],
  duration: number,
  step: number,
  now: number,
) {
  if (
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > 1440 ||
    ![5, 10, 15, 20, 30, 60].includes(step)
  )
    throw new BadRequestException();
  const slots = [];
  for (const r of ordered(rows)) {
    for (
      let i = Math.ceil(r.startMinute / step) * step;
      i + duration <= r.endMinute;
      i += step
    ) {
      if (base + i * 60000 >= now)
        slots.push(absolute(base, { startMinute: i, endMinute: i + duration }));
    }
  }
  return slots;
}
