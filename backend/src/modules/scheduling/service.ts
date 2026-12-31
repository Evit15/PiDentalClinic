import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma, Role } from '../../generated/prisma/client.js';
import { Database } from '../../database/database.js';
import { allowed, type Context } from '../roles/service.js';
import type { Page } from '../patients/dto.js';
import type { Week, Change, Preview, Range, Settings } from './dto.js';
import {
  absolute,
  calendar,
  candidates,
  dateKey,
  effective,
  midnight,
  ordered,
  timeZone,
} from './engine.js';

import { protectReservations } from '../appointments/policy.js';
type Tx = Prisma.TransactionClient;
export const staff: Role[] = ['ADMIN', 'DOCTOR', 'RECEPTIONIST', 'ASSISTANT'];
export const eligible = {
  status: 'ACTIVE',
  user: { status: 'ACTIVE' },
  assignments: { some: { role: 'DOCTOR', status: 'ACTIVE' } },
} as const;
@Injectable()
export class Scheduling {
  constructor(private database: Database) {}
  private run<T>(
    ctx: Context,
    write: boolean,
    roles: Role[],
    work: (tx: Tx, member: string) => Promise<T>,
  ) {
    if (!this.database.client) throw new ServiceUnavailableException();
    return this.database.client.$transaction(
      async (tx) => {
        if (write)
          await tx.$queryRaw`SELECT id FROM clinics WHERE id=${ctx.clinicId}::uuid FOR UPDATE`;
        return work(tx, await allowed(tx, ctx, roles));
      },
      { isolationLevel: write ? 'ReadCommitted' : 'RepeatableRead' },
    );
  }
  doctors(ctx: Context, p: Page) {
    return this.run(ctx, false, staff, async (tx, member) => {
      const rows = await tx.membership.findMany({
        where: { clinicId: ctx.clinicId, ...eligible },
        select: { id: true, user: { select: { displayName: true } } },
        orderBy: { id: 'asc' },
        take: p.pageSize,
        skip: (p.page - 1) * p.pageSize,
      });
      return {
        items: rows.map((r) => ({
          id: r.id,
          name: r.user.displayName || 'Bác sĩ',
          own: r.id === member,
        })),
      };
    });
  }
  audit(ctx: Context, p: Page) {
    return this.run(ctx, false, ['ADMIN'], async (tx) => ({
      items: await tx.scheduleEvent.findMany({
        where: { clinicId: ctx.clinicId, action: { not: 'REPORT_READ' } },
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        take: p.pageSize,
        skip: (p.page - 1) * p.pageSize,
      }),
    }));
  }
  settings(ctx: Context, d?: Settings) {
    return this.run(ctx, !!d, d ? ['ADMIN'] : staff, async (tx) => {
      const where = { id: ctx.clinicId };
      if (d) {
        const { slotIntervalMinutes, version } = d;
        const result = await tx.clinic.updateMany({
          where: { ...where, settingsVersion: version },
          data: { slotIntervalMinutes, settingsVersion: { increment: 1 } },
        });
        if (!result.count) throw new ConflictException();
        await protectReservations(tx, ctx.clinicId, loadDays);
        await tx.scheduleEvent.create({
          data: {
            ...ctx,
            entityId: ctx.clinicId,
            action: 'CLINIC_SCHEDULING_SETTINGS_UPDATED',
            requestId: randomUUID(),
            version: version + 1,
            changedFields: ['slotIntervalMinutes'],
            detail: { slotIntervalMinutes },
          },
        });
      }
      const c = await tx.clinic.findUniqueOrThrow({ where });
      return {
        timeZone,
        slotIntervalMinutes: c.slotIntervalMinutes,
        version: c.settingsVersion,
      };
    });
  }
  read(ctx: Context, doctorId: string, q: Range | Preview) {
    return this.run(ctx, false, staff, async (tx) => {
      const scope = { clinicId: ctx.clinicId, doctorId };
      const first = calendar(q.date);
      const count = 'days' in q ? q.days : 1;
      const last = new Date(+first + (count - 1) * 86400000);
      calendar(dateKey(last));
      const member = await tx.membership.findFirst({
        where: { clinicId: ctx.clinicId, id: doctorId, ...eligible },
        select: {
          scheduleVersion: true,
          clinic: { select: { slotIntervalMinutes: true } },
        },
      });
      if (!member) throw new NotFoundException();
      const { days, weekly } = await loadDays(tx, scope, first, count);
      const slotIntervalMinutes = member.clinic.slotIntervalMinutes;
      const slots =
        'durationMinutes' in q
          ? candidates(
              midnight(q.date),
              days[0].working,
              q.durationMinutes,
              slotIntervalMinutes,
              Date.now(),
            )
          : [];
      return {
        timeZone,
        slotIntervalMinutes,
        version: member.scheduleVersion,
        weekly,
        days,
        slots,
      };
    });
  }
  save(
    ctx: Context,
    doctorId: string,
    version: number,
    edit: { week: Week } | { date: string; change?: Change },
  ) {
    return this.run(ctx, true, ['ADMIN', 'DOCTOR'], async (tx, member) => {
      const { clinicId } = ctx,
        scope = { clinicId, doctorId };
      if (member !== doctorId) await allowed(tx, ctx, ['ADMIN']);
      await tx.$queryRaw`SELECT id FROM clinic_roles WHERE clinic_id=${clinicId}::uuid AND member_id=${doctorId}::uuid AND role='DOCTOR' AND status='ACTIVE' FOR UPDATE`;
      const doctor = await tx.membership.findFirst({
        where: { clinicId, id: doctorId, ...eligible },
      });
      if (!doctor) throw new NotFoundException();
      if (doctor.scheduleVersion !== version) throw new ConflictException();
      let entityId = doctorId,
        action: string,
        detail: Prisma.InputJsonObject;
      if ('week' in edit) {
        const rows = edit.week.intervals;
        for (let day = 1; day <= 7; day++)
          ordered(rows.filter((r) => r.weekday === day));
        await tx.doctorWeeklySchedule.deleteMany({ where: scope });
        const intervals = rows.map(({ weekday, startMinute, endMinute }) => ({
          weekday,
          startMinute,
          endMinute,
        }));
        if (rows.length)
          await tx.doctorWeeklySchedule.createMany({
            data: intervals.map((r) => ({ ...scope, ...r })),
          });
        action = 'DOCTOR_WEEKLY_SCHEDULE_UPDATED';
        detail = { intervals };
      } else {
        const { date, change } = edit,
          localDate = calendar(date),
          base = midnight(date);
        const where = { clinicId_doctorId_localDate: { ...scope, localDate } };
        const old = await tx.doctorScheduleException.findUnique({ where });
        if (!change) {
          if (!old) throw new NotFoundException();
          await tx.doctorScheduleException.delete({ where });
          entityId = old.id;
          action = 'DOCTOR_SCHEDULE_EXCEPTION_REMOVED';
          detail = { date, kind: old.kind };
        } else {
          const { kind } = change,
            intervals = ordered(change.intervals).map(
              ({ startMinute, endMinute }) => ({ startMinute, endMinute }),
            );
          if ((kind === 'FULL_DAY_OFF') !== (intervals.length === 0))
            throw new BadRequestException();
          const row = await tx.doctorScheduleException.upsert({
            where,
            create: { ...scope, localDate, kind },
            update: { kind },
          });
          entityId = row.id;
          await tx.doctorWindow.deleteMany({
            where: { ...scope, exceptionId: entityId },
          });
          if (intervals.length)
            await tx.doctorWindow.createMany({
              data: intervals.map((r) => ({
                ...scope,
                exceptionId: entityId,
                ...absolute(base, r),
              })),
            });
          action = old
            ? 'DOCTOR_SCHEDULE_EXCEPTION_UPDATED'
            : 'DOCTOR_SCHEDULE_EXCEPTION_CREATED';
          detail = { date, kind, intervals };
        }
      }
      await protectReservations(tx, clinicId, loadDays, doctorId);
      await tx.membership.update({
        where: { clinicId_id: { clinicId, id: doctorId } },
        data: { scheduleVersion: { increment: 1 } },
      });
      await tx.scheduleEvent.create({
        data: {
          ...ctx,
          doctorId,
          entityId,
          action,
          version: version + 1,
          detail,
          changedFields: Object.keys(detail),
          requestId: randomUUID(),
        },
      });
      return { version: version + 1 };
    });
  }
}

export async function loadDays(
  tx: Tx,
  scope: { clinicId: string; doctorId: string },
  first: Date,
  count: number,
) {
  const last = new Date(+first + (count - 1) * 86400000);
  const weekly = await tx.doctorWeeklySchedule.findMany({
    where: scope,
    select: { weekday: true, startMinute: true, endMinute: true },
    orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
  });
  const changes = await tx.doctorScheduleException.findMany({
    where: { ...scope, localDate: { gte: first, lte: last } },
    include: { windows: { orderBy: { start: 'asc' } } },
  });
  const days = Array.from({ length: count }, (_, i) => {
    const day = new Date(+first + i * 86400000),
      date = dateKey(day),
      base = midnight(date);
    const change = changes.find((c) => +c.localDate === +day);
    const intervals =
      change?.windows.map((w) => ({
        startMinute: (+w.start - base) / 60000,
        endMinute: (+w.end - base) / 60000,
      })) ?? [];
    const rows = effective(
      weekly.filter((w) => w.weekday === (day.getUTCDay() || 7)),
      change?.kind,
      intervals,
    );
    return {
      date,
      kind: change?.kind ?? null,
      intervals,
      working: rows.map((r) => ({ ...r, ...absolute(base, r) })),
    };
  });
  return { days, weekly };
}
