import { ConflictException } from '@nestjs/common';
import type {
  Prisma,
  AppointmentStatus,
} from '../../generated/prisma/client.js';
import { dateKey, calendar, midnight } from '../scheduling/engine.js';
import type { loadDays } from '../scheduling/service.js';
export const blocking: AppointmentStatus[] = [
  'PENDING',
  'CONFIRMED',
  'CHECKED_IN',
  'IN_PROGRESS',
  'COMPLETED',
];
export const localDay = (instant: Date) =>
  dateKey(new Date(+instant + 420 * 60000));
export function horizon(date: string, now: Date) {
  const delta = midnight(date) - midnight(localDay(now));
  return delta >= 0 && delta <= 30 * 86400000;
}
export function overlaps(
  a: { start: Date; end: Date },
  b: { start: Date; end: Date },
) {
  return a.start < b.end && a.end > b.start;
}
// Run after proposed edits, under the same clinic lock as appointment creation.
export async function protectReservations(
  tx: Prisma.TransactionClient,
  clinicId: string,
  days: typeof loadDays,
  doctorId?: string,
) {
  const rows = await tx.appointment.findMany({
    where: {
      clinicId,
      doctorId,
      status: { in: blocking },
      end: { gt: new Date() },
    },
    select: { doctorId: true, start: true, end: true },
  });
  if (!rows.length) return;
  const { slotIntervalMinutes } = await tx.clinic.findUniqueOrThrow({
    where: { id: clinicId },
  });
  for (const id of new Set(rows.map((r) => r.doctorId))) {
    const bookings = rows.filter((r) => r.doctorId === id);
    const dates = bookings.map((r) => localDay(r.start)).sort();
    const first = calendar(dates[0]);
    const { days: schedule } = await days(
      tx,
      { clinicId, doctorId: id },
      first,
      1 + (+calendar(dates[dates.length - 1]) - +first) / 86400000,
    );
    for (const r of bookings) {
      const date = localDay(r.start);
      if (
        (+r.start - midnight(date)) % (slotIntervalMinutes * 60000) !== 0 ||
        !schedule
          .find((d) => d.date === date)
          ?.working.some((w) => w.start <= r.start && w.end >= r.end)
      )
        throw new ConflictException();
    }
  }
}
