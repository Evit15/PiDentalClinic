import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Context } from '../roles/service.js';
import { eligible } from '../scheduling/service.js';
import {
  calendar,
  effective,
  midnight,
  timeZone,
} from '../scheduling/engine.js';
import {
  scope,
  rules,
  accepts,
  permitted,
  type Operation,
} from './operations.js';
import { actions, violation } from './lifecycle.js';
import { localDay } from './policy.js';
import type { DailyQuery } from './dto.js';
import { BookingError } from './errors.js';

export function waitSeconds(
  arrival: Date | null,
  started: Date | null,
  now: Date,
) {
  return arrival
    ? Math.max(0, Math.floor((+(started ?? now) - +arrival) / 1000))
    : null;
}
const identity = {
  select: { user: { select: { displayName: true } } },
} as const;
const fields = {
  id: true,
  version: true,
  status: true,
  doctorId: true,
  doctor: identity,
  patient: { select: { fullName: true, status: true } },
} as const;
export async function daily(
  tx: Prisma.TransactionClient,
  c: Context,
  q: DailyQuery,
  serverNow: Date,
) {
  const rights = await scope(tx, c);
  const { memberId } = rights;
  const doctor = rights.doctor && q.view !== 'desk',
    desk = rights.desk && q.view !== 'doctor';
  if (!doctor && !desk) throw new ForbiddenException();
  const clinicId = c.clinicId,
    today = localDay(serverNow),
    date = q.date ?? today,
    day = calendar(date);
  if (!desk && q.doctorId && q.doctorId !== memberId)
    throw new ForbiddenException();
  const doctorId = desk ? q.doctorId : memberId;
  const start = new Date(midnight(date)),
    end = new Date(+start + 86400000);
  const activeAppointments: Prisma.AppointmentWhereInput[] =
    today === date ? [{ status: { in: ['CHECKED_IN', 'IN_PROGRESS'] } }] : [];
  const activeArrivals: Prisma.WalkInArrivalWhereInput[] =
    today === date
      ? [{ status: { in: ['WAITING', 'ASSIGNED', 'IN_PROGRESS'] } }]
      : [];
  const appointments = await tx.appointment.findMany({
    where: {
      clinicId,
      doctorId,
      start: { lt: end },
      OR: [{ end: { gt: start } }, ...activeAppointments],
    },
    select: {
      ...fields,
      encounters: { select: { status: true } },
      appointmentCode: true,
      start: true,
      end: true,
      serviceName: true,
      events: {
        where: { status: { in: ['CHECKED_IN', 'IN_PROGRESS', 'COMPLETED'] } },
        select: { status: true, occurredAt: true },
      },
    },
    take: 501,
  });
  const arrivals = await tx.walkInArrival.findMany({
    where: {
      clinicId,
      doctorId,
      arrivedAt: { lt: end },
      OR: [{ arrivedAt: { gte: start } }, ...activeArrivals],
    },
    select: {
      ...fields,
      encounters: { select: { status: true } },
      arrivalCode: true,
      arrivedAt: true,
      startedAt: true,
      completedAt: true,
    },
    take: 501,
  });
  const people = await tx.membership.findMany({
    where: { clinicId, id: desk ? undefined : memberId, ...eligible },
    select: { id: true, ...identity.select },
    orderBy: { id: 'asc' },
    take: 101,
  });
  if (people.length > 100 || appointments.length + arrivals.length > 500)
    throw new BookingError('DAILY_LIMIT_EXCEEDED', 422);
  const ids = { in: people.map((p) => p.id) };
  const weekly = await tx.doctorWeeklySchedule.findMany({
    where: { clinicId, doctorId: ids, weekday: day.getUTCDay() || 7 },
  });
  const exceptions = await tx.doctorScheduleException.findMany({
    where: { clinicId, doctorId: ids, localDate: day },
    include: { windows: true },
  });
  const live = { clinicId, doctorId: ids, status: 'IN_PROGRESS' } as const;
  const busy = new Set(
    [
      ...(await tx.appointment.findMany({
        where: live,
        select: { doctorId: true },
      })),
      ...(await tx.walkInArrival.findMany({
        where: live,
        select: { doctorId: true },
      })),
    ].map((a) => a.doctorId),
  );
  const pending = await tx.walkInArrival.groupBy({
    by: ['doctorId'],
    where: { clinicId, doctorId: ids, status: 'ASSIGNED' },
    _count: true,
  });
  const doctors = people.map(({ id, user }) => {
    const change = exceptions.find((e) => e.doctorId === id);
    const windows =
      change?.windows.map((w) => ({
        startMinute: (+w.start - +start) / 60000,
        endMinute: (+w.end - +start) / 60000,
      })) ?? [];
    const working = effective(
      weekly.filter((w) => w.doctorId === id),
      change?.kind,
      windows,
    );
    return {
      id,
      name: user.displayName || 'Bác sĩ',
      working,
      exception: change?.kind,
      windows,
      busy: busy.has(id),
      waiting: pending.find((r) => r.doctorId === id)?._count ?? 0,
    };
  });
  const own = (id: string | null) => doctor && id === memberId;
  const items = [
    ...appointments.map((a) => {
      const at = (s: string) =>
        a.events.find((e) => e.status === s)?.occurredAt ?? null;
      const arrivedAt = at('CHECKED_IN'),
        startedAt = at('IN_PROGRESS');
      return {
        source: 'APPOINTMENT',
        clinicalStatus: own(a.doctorId) ? a.encounters[0]?.status : undefined,
        id: a.id,
        version: a.version,
        code: a.appointmentCode,
        patient: a.patient.fullName,
        doctorId: a.doctorId,
        doctor: a.doctor.user.displayName || 'Bác sĩ',
        status: a.status,
        service: a.serviceName,
        start: a.start,
        end: a.end,
        arrivedAt,
        startedAt,
        completedAt: at('COMPLETED'),
        carryOver: a.end <= start,
        waitingSeconds: waitSeconds(arrivedAt, startedAt, serverNow),
        allowedActions: actions.filter(
          (k) =>
            (k === 'START' || k === 'COMPLETE' ? own(a.doctorId) : desk) &&
            !violation(a, k, serverNow, false) &&
            (!['CONFIRM', 'RESCHEDULE', 'START'].includes(k) ||
              a.patient.status === 'ACTIVE') &&
            (k !== 'CONFIRM' || ids.in.includes(a.doctorId)),
        ),
      };
    }),
    ...arrivals.map((a) => ({
      source: 'WALK_IN',
      clinicalStatus: own(a.doctorId) ? a.encounters[0]?.status : undefined,
      id: a.id,
      version: a.version,
      code: a.arrivalCode,
      patient: a.patient.fullName,
      doctorId: a.doctorId,
      doctor: a.doctor ? a.doctor.user.displayName || 'Bác sĩ' : null,
      status: a.status,
      start: null,
      arrivedAt: a.arrivedAt,
      startedAt: a.startedAt,
      completedAt: a.completedAt,
      carryOver: a.arrivedAt < start,
      waitingSeconds:
        a.status === 'VOIDED'
          ? null
          : waitSeconds(a.arrivedAt, a.startedAt, serverNow),
      allowedActions: (Object.keys(rules) as Operation[]).filter(
        (k) =>
          accepts(a.status, k) &&
          permitted(k, desk, own(a.doctorId)) &&
          (!['assign', 'reassign', 'start'].includes(k) ||
            a.patient.status === 'ACTIVE'),
      ),
    })),
  ]
    .filter(
      (i) =>
        (!q.source || q.source === i.source) &&
        (!q.status || q.status === i.status) &&
        (!q.search ||
          (i.patient + ' ' + i.code)
            .toLowerCase()
            .includes(q.search.trim().toLowerCase())),
    )
    .sort(
      (a, b) =>
        +(a.start ?? a.arrivedAt!) - +(b.start ?? b.arrivedAt!) ||
        a.source.localeCompare(b.source) ||
        a.id.localeCompare(b.id),
    );
  const key = (i: (typeof items)[number]) => i.source + ':' + i.id;
  const waiting = items
    .filter((i) => ['WAITING', 'ASSIGNED', 'CHECKED_IN'].includes(i.status))
    .sort(
      (a, b) => +a.arrivedAt! - +b.arrivedAt! || key(a).localeCompare(key(b)),
    )
    .map(key);
  const current = items.filter((i) => i.status === 'IN_PROGRESS').map(key);
  function counts(source: string) {
    const rows = items.filter((i) => i.source === source);
    const statuses: Record<string, number> = {};
    for (const i of rows) statuses[i.status] = (statuses[i.status] ?? 0) + 1;
    return { total: rows.length, statuses };
  }
  return {
    serverNow,
    timeZone,
    date,
    today,
    doctors,
    items,
    waiting,
    current,
    summary: {
      appointments: counts('APPOINTMENT'),
      walkIns: counts('WALK_IN'),
      waiting: waiting.length,
      current: current.length,
      completed: items.filter((i) => i.status === 'COMPLETED').length,
    },
  };
}
