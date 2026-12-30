import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  HttpException,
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
export class BookingError extends HttpException {
  constructor(
    readonly bookingCode: string,
    status = 409,
  ) {
    super(bookingCode, status);
  }
}
const bookable = {
  status: 'ACTIVE',
  category: { status: 'ACTIVE' },
  estimatedDurationMinutes: { gte: 1, lte: 1440 },
} as const;
const projection = {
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
  private run<T>(work: (tx: Tx) => Promise<T>, write = false) {
    if (!this.db.client) throw new ServiceUnavailableException();
    return this.db.client.$transaction(work, {
      isolationLevel: write ? 'ReadCommitted' : 'RepeatableRead',
      timeout: 15000,
    });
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
      const today = localDay(this.clock.now());
      if (doctors) {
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
        service.estimatedDurationMinutes,
        doctor.clinic.slotIntervalMinutes,
        +this.clock.now() + 1,
      );
      if (!booking)
        return {
          slots: slots.filter((s) => !reservations.some((r) => overlaps(r, s))),
          serviceVersion: service.version,
        };
      const slot = slots.find((s) => +s.start === +new Date(booking.start));
      if (!slot) throw new BookingError('APPOINTMENT_SLOT_UNAVAILABLE');
      const conflict = reservations.find((r) => overlaps(r, slot));
      if (conflict)
        throw new BookingError(
          conflict.patientId === patientId
            ? 'PATIENT_APPOINTMENT_CONFLICT'
            : 'APPOINTMENT_SLOT_UNAVAILABLE',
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
        return result[0];
      }
      return page(result, q);
    });
  }
  audit(actorId: string, clinicId: string, p: Page) {
    return this.run(async (tx) => {
      await allowed(tx, { actorId, clinicId }, ['ADMIN']);
      return page(
        await tx.appointmentEvent.findMany({
          where: { clinicId },
          select: {
            appointmentId: true,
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
