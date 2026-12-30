import type { Context } from '../roles/service.js';
import type {
  Change,
  Reason,
  Move,
  StaffMove,
  MoveSlots,
  Arrival,
  VoidArrival,
} from './dto.js';
import {
  actions,
  transitions,
  violation,
  cutoffMinutes,
  type Action,
} from './lifecycle.js';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Prisma } from '../../generated/prisma/client.js';
import { Database } from '../../database/database.js';
import { PatientAccessService } from '../patient-access/service.js';
import { allowed } from '../roles/service.js';
import { fold, type Page } from '../patients/dto.js';
import { eligible, loadDays } from '../scheduling/service.js';
import { calendar, midnight, candidates } from '../scheduling/engine.js';
import { blocking, horizon, localDay, overlaps } from './policy.js';
import type { Choices, Availability, Booking, Filters } from './dto.js';
type Tx = Prisma.TransactionClient;
type Caller = { actorId: string; clinicId?: string };
import { BookingError } from './errors.js';
export { BookingError } from './errors.js';
import {
  guard,
  accepts,
  operate,
  scope,
  type Operation,
} from './operations.js';
import { daily } from './daily.js';
import type { DailyQuery, AssignmentChange } from './dto.js';
const bookable = {
  status: 'ACTIVE',
  category: { status: 'ACTIVE' },
  estimatedDurationMinutes: { gte: 1, lte: 1440 },
} as const;
const projection = {
  version: true,
  doctorId: true,
  id: true,
  appointmentCode: true,
  start: true,
  end: true,
  patientId: true,
  serviceName: true,
  serviceCode: true,
  estimatedPrice: true,
  currency: true,
  durationMinutes: true,
  status: true,
  createdAt: true,
  clinic: { select: { name: true } },
  doctor: { select: { user: { select: { displayName: true } } } },
  patient: { select: { fullName: true, patientCode: true } },
} as const;
function view(
  {
    estimatedPrice,
    doctor,
    ...row
  }: Prisma.AppointmentGetPayload<{ select: typeof projection }>,
  staff: boolean,
  source: string,
) {
  return {
    ...row,
    estimatedPrice: String(estimatedPrice),
    doctorName: doctor.user.displayName || 'Bác sĩ',
    ...(staff ? { source } : {}),
  };
}
function bounds(p: Page) {
  return { skip: (p.page - 1) * p.pageSize, take: p.pageSize + 1 };
}
function page<T>(rows: T[], p: Page) {
  return {
    items: rows.slice(0, p.pageSize),
    hasMore: rows.length > p.pageSize,
  };
}
@Injectable()
export class BookingClock {
  now() {
    return new Date();
  }
}
@Injectable()
export class Appointments {
  constructor(
    private db: Database,
    private access: PatientAccessService,
    private clock: BookingClock,
  ) {}
  private async run<T>(work: (tx: Tx) => Promise<T>, write = false) {
    if (!this.db.client) throw new ServiceUnavailableException();
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.db.client.$transaction(work, {
          isolationLevel: write ? 'ReadCommitted' : 'RepeatableRead',
          timeout: 15000,
        });
      } catch (error) {
        // Only retry transactions PostgreSQL has already aborted.
        if (
          !write ||
          !(error instanceof Error) ||
          !('code' in error) ||
          error.code !== 'P2034'
        )
          throw error;
        if (attempt === 1) throw new BookingError('OPERATION_CONFLICT');
      }
    }
  }
  patients(actorId: string, p: Page) {
    return this.run(async (tx) => {
      const grants = await this.access.appointmentGrants(
        tx,
        actorId,
        'APPOINTMENT_CREATE',
        undefined,
        undefined,
        p,
      );
      return page(
        grants.map((g) => ({
          id: g.patientId,
          ...g.request.patient,
          clinic: g.request.clinic.name,
        })),
        p,
      );
    });
  }
  private async authorize(tx: Tx, c: Caller, patientId: string) {
    if (c.clinicId) {
      await allowed(tx, { actorId: c.actorId, clinicId: c.clinicId }, [
        'ADMIN',
        'RECEPTIONIST',
      ]);
      if (
        !(await tx.patient.findFirst({
          where: { clinicId: c.clinicId, id: patientId, status: 'ACTIVE' },
          select: { id: true },
        }))
      )
        throw new ForbiddenException();
      return c.clinicId;
    }
    const [grant] = await this.access.appointmentGrants(
      tx,
      c.actorId,
      'APPOINTMENT_CREATE',
      undefined,
      patientId,
    );
    if (!grant) throw new ForbiddenException();
    return grant.clinicId;
  }
  choices(c: Caller, q: Choices, doctors: boolean) {
    return this.run(async (tx) => {
      const clinicId = await this.authorize(tx, c, q.patientId);
      if (doctors) return this.doctors(tx, clinicId, q);

      const rows = await tx.service.findMany({
        where: {
          clinicId,
          ...bookable,
          searchName: {
            contains: fold(q.search ?? '').replace(/[\\%_]/g, '\\$&'),
          },
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          name: true,
          serviceCode: true,
          currentPrice: true,
          currency: true,
          estimatedDurationMinutes: true,
          version: true,
        },
        ...bounds(q),
      });
      return page(
        rows.map(({ currentPrice, ...s }) => ({
          ...s,
          estimatedPrice: String(currentPrice),
        })),
        q,
      );
    });
  }
  async reserve(c: Caller, q: Availability | Booking) {
    return this.run(async (tx) => {
      const { actorId } = c,
        { patientId, doctorId, serviceId } = q;
      const clinicId = await this.authorize(tx, c, patientId);
      const source = c.clinicId ? 'STAFF_ASSISTED' : 'PATIENT_SELF_SERVICE';
      const booking = 'submissionId' in q ? q : null;
      const date = 'date' in q ? q.date : localDay(new Date(q.start));
      const staff = !!c.clinicId;
      const fingerprint = booking
        ? createHash('sha256')
            .update(
              JSON.stringify([
                patientId.toLowerCase(),
                doctorId.toLowerCase(),
                serviceId.toLowerCase(),
                +new Date(booking.start),
                booking.serviceVersion,
              ]),
            )
            .digest('hex')
        : '';
      if (booking) {
        await tx.$queryRaw`SELECT id FROM clinics WHERE id=${clinicId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM clinic_roles WHERE clinic_id=${clinicId}::uuid AND member_id=${doctorId}::uuid AND role='DOCTOR' AND status='ACTIVE' FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM users WHERE id=${actorId}::uuid OR id IN (SELECT user_id FROM clinic_memberships WHERE clinic_id=${clinicId}::uuid AND id=${doctorId}::uuid) ORDER BY id FOR SHARE`;
        if ((await this.authorize(tx, c, patientId)) !== clinicId)
          throw new ForbiddenException();
        const old = await tx.appointment.findFirst({
          where: {
            clinicId,
            actorId,
            source,
            submissionId: booking.submissionId,
          },
          select: { ...projection, fingerprint: true },
        });
        if (old) {
          const { fingerprint: saved, ...row } = old;
          if (saved !== fingerprint)
            throw new BookingError('IDEMPOTENCY_KEY_CONFLICT');
          return view(row, staff, source);
        }
      }
      const service = await tx.service.findFirst({
        where: { clinicId, id: serviceId, ...bookable },
      });
      if (!service?.estimatedDurationMinutes)
        throw new BookingError('SERVICE_NOT_BOOKABLE', 400);
      if (booking && booking.serviceVersion !== service.version)
        throw new BookingError('BOOKING_DETAILS_CHANGED');
      const { slots, reservations } = await this.windows(
        tx,
        clinicId,
        patientId,
        doctorId,
        date,
        service.estimatedDurationMinutes,
      );
      if (!booking)
        return {
          slots: slots.filter((s) => !reservations.some((r) => overlaps(r, s))),
          serviceVersion: service.version,
        };
      const slot = this.pick(
        slots,
        reservations,
        new Date(booking.start),
        patientId,
      );
      const clinic = await tx.clinic.update({
        where: { id: clinicId },
        data: { appointmentSequence: { increment: 1 } },
      });
      if (slot.start <= this.clock.now())
        throw new BookingError('APPOINTMENT_SLOT_UNAVAILABLE');
      const row = await tx.appointment.create({
        data: {
          clinicId,
          patientId,
          doctorId,
          serviceId,
          actorId,
          source,
          ...slot,
          submissionId: booking.submissionId,
          fingerprint,
          appointmentCode:
            'LH' + String(clinic.appointmentSequence).padStart(6, '0'),
          serviceName: service.name,
          serviceCode: service.serviceCode,
          durationMinutes: service.estimatedDurationMinutes,
          estimatedPrice: service.currentPrice,
          currency: service.currency,
        },
        select: projection,
      });
      await tx.appointmentEvent.create({
        data: {
          clinicId,
          appointmentId: row.id,
          action: 'APPOINTMENT_CREATED',
          actorId,
          context: source,
          newStart: row.start,
          newEnd: row.end,
          newDoctorId: doctorId,
        },
      });
      return view(row, staff, source);
    }, 'submissionId' in q);
  }
  read(c: Caller, q: Filters, id?: string) {
    return this.run(async (tx) => {
      const { actorId, clinicId } = c;
      const where: Prisma.AppointmentWhereInput = {
        id,
        clinicId,
        status: q.status,
        appointmentCode: q.code
          ? { contains: q.code.toUpperCase() }
          : undefined,
        patientId: q.patientId,
        doctorId: q.doctorId,
      };
      if (clinicId) {
        const member = await allowed(tx, { actorId, clinicId }, [
          'ADMIN',
          'RECEPTIONIST',
          'DOCTOR',
        ]);
        const broad = await tx.assignment.findFirst({
          where: {
            clinicId,
            memberId: member,
            status: 'ACTIVE',
            role: { in: ['ADMIN', 'RECEPTIONIST'] },
          },
        });
        if (!broad) {
          if (q.doctorId && q.doctorId !== member)
            throw new ForbiddenException();
          where.doctorId = member;
        }
      } else {
        if (q.doctorId) throw new ForbiddenException();
        const grants = await this.access.appointmentGrants(
          tx,
          actorId,
          'APPOINTMENT_READ',
          undefined,
          q.patientId,
        );
        if (!grants.length) throw new ForbiddenException();
        where.OR = grants.map(({ clinicId, patientId }) => ({
          clinicId,
          patientId,
        }));
      }
      const now = this.clock.now();
      if (q.from && q.to && midnight(q.from) > midnight(q.to))
        throw new BadRequestException();
      where.AND = [
        {
          start: {
            gte: q.from ? new Date(midnight(q.from)) : undefined,
            lt: q.to ? new Date(midnight(q.to) + 86400000) : undefined,
          },
        },
        {
          start:
            q.period === 'past'
              ? { lt: now }
              : q.period === 'upcoming'
                ? { gte: now }
                : {},
        },
      ];
      const rows = await tx.appointment.findMany({
        where,
        select: { ...projection, source: true },
        orderBy: [
          { start: q.period === 'past' ? 'desc' : 'asc' },
          { id: 'asc' },
        ],
        ...bounds(q),
      });
      const result = rows.map(({ source, ...r }) =>
        view(r, !!clinicId, source),
      );
      if (id) {
        if (!result.length) throw new NotFoundException();
        const { a, rights, problem } = await this.authority(tx, c, id);
        const actual = await tx.appointmentEvent.findMany({
          where: {
            clinicId: a.clinicId,
            appointmentId: id,
            action: {
              in: [
                'APPOINTMENT_CHECKED_IN',
                'APPOINTMENT_STARTED',
                'APPOINTMENT_COMPLETED',
              ],
            },
          },
          select: { action: true, occurredAt: true },
          orderBy: { version: 'asc' },
        });
        return {
          ...result[0],
          allowedActions: rights.filter((k) => !problem(k)),
          actual,
          ...(!clinicId ? { cutoffMinutes } : {}),
        };
      }
      return page(result, q);
    });
  }
  filterDoctors(c: Context, p: Page) {
    return this.run(async (tx) => {
      await allowed(tx, c, ['ADMIN', 'RECEPTIONIST']);
      return this.doctors(tx, c.clinicId, p);
    });
  }
  private async doctors(tx: Tx, clinicId: string, q: Page) {
    const today = localDay(this.clock.now());
    const rows = await tx.membership.findMany({
      where: { clinicId, ...eligible },
      orderBy: { id: 'asc' },
      select: { id: true, user: { select: { displayName: true } } },
      ...bounds(q),
    });
    return {
      today,
      ...page(
        rows.map((r) => ({
          id: r.id,
          name: r.user.displayName || 'Bác sĩ',
        })),
        q,
      ),
    };
  }
  private async authority(
    tx: Tx,
    c: Caller,
    id: string,
    write = false,
    target?: string,
  ) {
    const { actorId } = c;
    const ref = await tx.appointment.findFirst({
      where: { id, clinicId: c.clinicId },
      select: { clinicId: true, patientId: true },
    });
    if (!ref) throw new NotFoundException();
    const { clinicId } = ref;
    if (write) {
      // Avoid taking a clinic write lock for a personal caller outside the grant.
      if (!c.clinicId) {
        const [grant] = await this.access.appointmentGrants(
          tx,
          actorId,
          'APPOINTMENT_READ',
          clinicId,
          ref.patientId,
        );
        if (!grant) throw new NotFoundException();
        if (!grant.appointmentManage) throw new ForbiddenException();
      }
      await tx.$queryRaw`SELECT id FROM clinics WHERE id=${clinicId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM clinic_roles WHERE clinic_id=${clinicId}::uuid AND role='DOCTOR' AND member_id IN (SELECT doctor_id FROM appointments WHERE id=${id}::uuid UNION SELECT ${target ?? null}::uuid) ORDER BY member_id FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM users WHERE id=${actorId}::uuid OR id IN (SELECT user_id FROM clinic_memberships WHERE clinic_id=${clinicId}::uuid AND id IN (SELECT doctor_id FROM appointments WHERE id=${id}::uuid UNION SELECT ${target ?? null}::uuid)) ORDER BY id FOR SHARE`;
      await tx.$queryRaw`SELECT id FROM appointments WHERE id=${id}::uuid FOR UPDATE`;
    }
    const a = await tx.appointment.findUniqueOrThrow({
      where: { id },
      include: {
        patient: { select: { status: true } },
        service: {
          select: { status: true, category: { select: { status: true } } },
        },
      },
    });
    let desk = false,
      assigned = false,
      manage = false;
    if (c.clinicId) {
      const member = await allowed(tx, { actorId, clinicId }, [
        'ADMIN',
        'RECEPTIONIST',
        'DOCTOR',
      ]);
      const roles = await tx.assignment.findMany({
        where: { memberId: member, clinicId, status: 'ACTIVE' },
      });
      desk = roles.some((r) => r.role === 'ADMIN' || r.role === 'RECEPTIONIST');
      assigned =
        member === a.doctorId && roles.some((r) => r.role === 'DOCTOR');
      if (!desk && !assigned) throw new NotFoundException();
    } else {
      const [grant] = await this.access.appointmentGrants(
        tx,
        actorId,
        'APPOINTMENT_READ',
        clinicId,
        a.patientId,
      );
      if (!grant) throw new NotFoundException();
      manage = grant.appointmentManage;
    }
    const rights = actions.filter((k) =>
      k === 'START' || k === 'COMPLETE'
        ? assigned
        : desk || (manage && (k === 'CANCEL' || k === 'RESCHEDULE')),
    );
    const eligibleDoctor =
      assigned ||
      (await tx.membership.findFirst({
        where: { id: a.doctorId, clinicId, ...eligible },
        select: { id: true },
      }));
    const problem = (k: Action) =>
      violation(a, k, this.clock.now(), !c.clinicId) ??
      (k === 'CONFIRM' && !eligibleDoctor
        ? 'DOCTOR_NOT_AVAILABLE'
        : (k === 'CONFIRM' || k === 'RESCHEDULE') &&
            a.patient.status !== 'ACTIVE'
          ? 'PATIENT_INACTIVE'
          : k === 'RESCHEDULE' &&
              !c.clinicId &&
              (a.service.status !== 'ACTIVE' ||
                a.service.category.status !== 'ACTIVE')
            ? 'SERVICE_NOT_BOOKABLE'
            : null);
    return { a, rights, problem, desk };
  }
  history(c: Caller, id: string, p: Page) {
    return this.run(async (tx) => {
      const { a, desk } = await this.authority(tx, c, id);
      const doctor = { select: { user: { select: { displayName: true } } } };
      const events = await tx.appointmentEvent.findMany({
        where: { clinicId: a.clinicId, appointmentId: id },
        orderBy: { version: 'asc' },
        ...bounds(p),
        select: {
          action: true,
          occurredAt: true,
          previous: true,
          status: true,
          version: true,
          oldStart: true,
          oldEnd: true,
          newStart: true,
          newEnd: true,
          oldDoctor: doctor,
          newDoctor: doctor,
          ...(desk ? { reason: true, actorId: true, context: true } : {}),
        },
      });
      return page(
        events.map(({ oldDoctor, newDoctor, ...e }) => ({
          ...e,
          oldDoctor: oldDoctor?.user.displayName,
          newDoctor: newDoctor?.user.displayName,
        })),
        p,
      );
    });
  }
  private async windows(
    tx: Tx,
    clinicId: string,
    patientId: string,
    doctorId: string,
    date: string,
    duration: number,
    exclude?: string,
  ) {
    const doctor = await tx.membership.findFirst({
      where: { clinicId, id: doctorId, ...eligible },
      select: { clinic: { select: { slotIntervalMinutes: true } } },
    });
    if (!doctor) throw new BookingError('DOCTOR_NOT_AVAILABLE');
    const base = midnight(date);
    if (!horizon(date, this.clock.now()))
      throw new BookingError('BOOKING_HORIZON_EXCEEDED', 400);
    const {
      days: [day],
    } = await loadDays(tx, { clinicId, doctorId }, calendar(date), 1);
    const reservations = await tx.appointment.findMany({
      where: {
        clinicId,
        id: exclude ? { not: exclude } : undefined,
        status: { in: blocking },
        OR: [{ doctorId }, { patientId }],
        start: { lt: new Date(base + 86400000) },
        end: { gt: new Date(base) },
      },
      select: { start: true, end: true, patientId: true },
    });
    const slots = candidates(
      base,
      day.working,
      duration,
      doctor.clinic.slotIntervalMinutes,
      +this.clock.now() + 1,
    );
    return { slots, reservations };
  }
  moveOptions(c: Caller, id: string, q: MoveSlots | Page) {
    return this.run(async (tx) => {
      const { a, rights, problem } = await this.authority(tx, c, id);
      if (!rights.includes('RESCHEDULE')) throw new ForbiddenException();
      const error = problem('RESCHEDULE');
      if (error) throw new BookingError(error);
      if ('date' in q) {
        const { slots, reservations } = await this.windows(
          tx,
          a.clinicId,
          a.patientId,
          q.doctorId,
          q.date,
          a.durationMinutes,
          id,
        );
        return {
          slots: slots.filter((s) => !reservations.some((r) => overlaps(r, s))),
        };
      }
      return this.doctors(tx, a.clinicId, q);
    });
  }
  change(
    c: Caller,
    id: string,
    action: Action,
    b: Change | Reason | Move | StaffMove,
  ) {
    return this.run(async (tx) => {
      const move = 'doctorId' in b ? b : null;
      if ((action === 'RESCHEDULE') !== !!move) throw new BadRequestException();
      if (
        c.clinicId &&
        ['CANCEL', 'RESCHEDULE', 'REJECT'].includes(action) &&
        !('reason' in b)
      )
        throw new BadRequestException();
      const { a, rights, problem } = await this.authority(
        tx,
        c,
        id,
        true,
        move?.doctorId,
      );
      if (!rights.includes(action)) throw new ForbiddenException();
      const { clinicId } = a;
      const reason = 'reason' in b ? b.reason : null;
      const key = {
        actorId: c.actorId,
        clinicId,
        appointmentId: a.id,
        action,
        submissionId: b.submissionId,
      };
      const context = c.clinicId ? 'STAFF_ASSISTED' : 'PATIENT_SELF_SERVICE';
      const fingerprint = createHash('sha256')
        .update(
          JSON.stringify([
            context,
            b.version,
            reason,
            move?.doctorId.toLowerCase(),
            move && +new Date(move.start),
          ]),
        )
        .digest('hex');
      const saved = await tx.appointmentReceipt.findFirst({ where: key });
      if (saved) {
        if (saved.fingerprint !== fingerprint)
          throw new BookingError('IDEMPOTENCY_KEY_CONFLICT');
        return { id: a.id };
      }
      if (b.version !== a.version)
        throw new BookingError('APPOINTMENT_VERSION_CONFLICT');
      if (
        action === 'COMPLETE' &&
        (await tx.encounter.findFirst({
          where: { appointmentId: a.id, status: 'DRAFT' },
          select: { id: true },
        }))
      )
        throw new BookingError('CLINICAL_SIGNATURE_REQUIRED');
      const error = problem(action);
      if (error) throw new BookingError(error);
      if (action === 'CHECK_IN' || action === 'START') {
        if (a.patient.status !== 'ACTIVE')
          throw new BookingError('PATIENT_INACTIVE');
        await guard(
          tx,
          clinicId,
          a.patientId,
          action === 'START' ? a.doctorId : undefined,
        );
      }
      await tx.appointmentReceipt.create({ data: { ...key, fingerprint } });
      let start = a.start,
        end = a.end,
        doctorId = a.doctorId;
      if (move) {
        doctorId = move.doctorId.toLowerCase();
        start = new Date(move.start);
        if (doctorId === a.doctorId && +start === +a.start) return { id: a.id };
        const { slots, reservations } = await this.windows(
          tx,
          clinicId,
          a.patientId,
          doctorId,
          localDay(start),
          a.durationMinutes,
          a.id,
        );
        const slot = this.pick(slots, reservations, start, a.patientId);
        end = slot.end;
        const cutoffError = problem(action);
        if (cutoffError) throw new BookingError(cutoffError);
        if (start <= this.clock.now())
          throw new BookingError('APPOINTMENT_SLOT_UNAVAILABLE');
      }
      const status = transitions[action][0],
        version = a.version + 1;
      await tx.appointment.update({
        where: { id: a.id },
        data: { status, version, start, end, doctorId },
      });
      await tx.appointmentEvent.create({
        data: {
          clinicId,
          appointmentId: a.id,
          version,
          actorId: c.actorId,
          context,
          reason,
          previous: a.status,
          status,
          action:
            'APPOINTMENT_' +
            (move ? 'RESCHEDULED' : action === 'START' ? 'STARTED' : status),
          occurredAt: this.clock.now(),
          ...(move
            ? {
                oldStart: a.start,
                oldEnd: a.end,
                newStart: start,
                newEnd: end,
                oldDoctorId: a.doctorId,
                newDoctorId: doctorId,
              }
            : {}),
        },
      });
      return { id: a.id };
    }, true);
  }
  private pick(
    slots: { start: Date; end: Date }[],
    reservations: { start: Date; end: Date; patientId: string }[],
    start: Date,
    patientId: string,
  ) {
    const slot = slots.find((s) => +s.start === +start);
    if (!slot) throw new BookingError('APPOINTMENT_SLOT_UNAVAILABLE');
    const conflict = reservations.find((r) => overlaps(r, slot));
    if (conflict)
      throw new BookingError(
        conflict.patientId === patientId
          ? 'PATIENT_APPOINTMENT_CONFLICT'
          : 'APPOINTMENT_SLOT_UNAVAILABLE',
      );
    return slot;
  }
  daily(c: Context, q: DailyQuery) {
    return this.run((tx) => daily(tx, c, q, this.clock.now()));
  }
  operate(
    c: Context,
    id: string,
    op: Exclude<Operation, 'void'>,
    b: Change | AssignmentChange,
  ) {
    return this.run(
      (tx) => operate(tx, c, id, op, b, () => this.clock.now()),
      true,
    );
  }
  walkHistory(c: Context, arrivalId: string, p: Page) {
    return this.run(async (tx) => {
      const { desk, memberId } = await scope(tx, c);
      const clinicId = c.clinicId;
      const a = await tx.walkInArrival.findFirst({
        where: {
          clinicId,
          id: arrivalId,
          doctorId: desk ? undefined : memberId,
        },
        include: { cancellation: true },
      });
      if (!a) throw new NotFoundException();
      const rows = await tx.walkInEvent.findMany({
        where: { clinicId, arrivalId, changed: true },
        ...bounds(p),
        orderBy: { expected: 'desc' },
        select: {
          action: true,
          previous: true,
          status: true,
          occurredAt: true,
          oldDoctorId: true,
          doctorId: true,
          actorId: desk,
          context: desk,
        },
      });
      return {
        ...page(rows, p),
        arrivedAt: a.arrivedAt,
        registeredBy: desk ? a.actorId : undefined,
        voidedAt: a.cancellation?.occurredAt,
        reason: desk ? a.cancellation?.reason : undefined,
      };
    });
  }
  arrivals(c: Context, p: Page) {
    return this.run(async (tx) => {
      await allowed(tx, c, ['ADMIN', 'RECEPTIONIST']);
      return page(
        await tx.walkInArrival.findMany({
          where: { clinicId: c.clinicId },
          orderBy: [{ arrivedAt: 'desc' }, { arrivalCode: 'desc' }],
          ...bounds(p),
          select: {
            id: true,
            patient: { select: { fullName: true, patientCode: true } },
            arrivalCode: true,
            version: true,
            arrivedAt: true,
            status: true,
            cancellation: { select: { reason: true, occurredAt: true } },
          },
        }),
        p,
      );
    });
  }
  arrival(c: Context, b: Arrival | VoidArrival, id?: string) {
    return this.run(async (tx) => {
      const { actorId, clinicId } = c;
      await tx.$queryRaw`SELECT id FROM clinics WHERE id=${clinicId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM users WHERE id=${actorId}::uuid FOR SHARE`;
      await allowed(tx, c, ['ADMIN', 'RECEPTIONIST']);
      const key = { actorId, clinicId, submissionId: b.submissionId };
      if ('reason' in b) {
        if (!id) throw new BadRequestException();
        const a = await tx.walkInArrival.findFirst({
          where: { id, clinicId },
          include: { cancellation: true },
        });
        if (!a) throw new NotFoundException();
        if (a.cancellation) {
          const prior = a.cancellation;
          if (
            prior.actorId !== actorId ||
            prior.submissionId !== b.submissionId ||
            prior.reason !== b.reason ||
            (b.version !== undefined && b.version !== a.version - 1)
          )
            throw new BookingError('ARRIVAL_ALREADY_VOIDED');
        } else {
          if (!accepts(a.status, 'void'))
            throw new BookingError('INVALID_ARRIVAL_TRANSITION');
          if (
            (b.version !== undefined && b.version !== a.version) ||
            (a.version > 1 && b.version === undefined)
          )
            throw new BookingError('ARRIVAL_VERSION_CONFLICT');
          await tx.walkInArrival.update({
            where: { id },
            data: { status: 'VOIDED', version: { increment: 1 } },
          });
          await tx.walkInVoid.create({
            data: {
              ...key,
              arrivalId: id,
              reason: b.reason,
              occurredAt: this.clock.now(),
            },
          });
        }
        return { id };
      }
      const patientId = b.patientId.toLowerCase();
      if (
        !(await tx.patient.findFirst({
          where: { clinicId, id: patientId, status: 'ACTIVE' },
          select: { id: true },
        }))
      )
        throw new ForbiddenException();
      const old = await tx.walkInArrival.findFirst({ where: key });
      if (old) {
        if (old.patientId !== patientId)
          throw new BookingError('IDEMPOTENCY_KEY_CONFLICT');
        return { id: old.id, arrivalCode: old.arrivalCode };
      }
      const arrivedAt = this.clock.now(),
        base = midnight(localDay(arrivedAt));
      const range = { gte: new Date(base), lt: new Date(base + 86400000) };
      const scheduled = await tx.appointment.findFirst({
        where: {
          clinicId,
          patientId,
          start: range,
          OR: [
            { status: { in: ['CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'] } },
            { status: 'PENDING', end: { gt: arrivedAt } },
          ],
        },
        orderBy: [{ start: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });
      if (scheduled) return { appointmentId: scheduled.id };
      await guard(tx, clinicId, patientId);
      const clinic = await tx.clinic.update({
        where: { id: clinicId },
        data: { arrivalSequence: { increment: 1 } },
      });
      return tx.walkInArrival.create({
        data: {
          ...key,
          patientId,
          arrivedAt,
          arrivalCode: 'TN' + String(clinic.arrivalSequence).padStart(6, '0'),
        },
        select: { id: true, arrivalCode: true },
      });
    }, true);
  }
  audit(actorId: string, clinicId: string, p: Page) {
    return this.run(async (tx) => {
      await allowed(tx, { actorId, clinicId }, ['ADMIN']);
      return page(
        await tx.appointmentEvent.findMany({
          where: { clinicId },
          select: {
            appointmentId: true,
            actorId: true,
            context: true,
            previous: true,
            status: true,
            reason: true,
            oldStart: true,
            oldEnd: true,
            newStart: true,
            newEnd: true,
            oldDoctorId: true,
            newDoctorId: true,
            clinicId: true,
            occurredAt: true,
            action: true,
            appointment: {
              select: {
                actorId: true,
                source: true,
                patientId: true,
                doctorId: true,
                serviceId: true,
              },
            },
          },
          orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
          ...bounds(p),
        }),
        p,
      );
    });
  }
}
