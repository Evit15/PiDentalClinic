import { createHmac } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Database } from '../../database/database.js';
import type {
  Prisma,
  PatientLinkRequest,
} from '../../generated/prisma/client.js';
import { day, fold, phoneDigits, type Page } from '../patients/dto.js';
import { allowed, type Context } from '../roles/service.js';
import {
  validEvidence,
  type Approval,
  type Submission,
  type Filters,
  type Question,
  type Answer,
  type Rejection,
} from './dto.js';

type Tx = Prisma.TransactionClient;
type Decision = Approval | Question | Rejection | Answer | 'cancel' | 'expire';
const clear = {
  fullName: null,
  normalizedName: null,
  phone: null,
  birthDate: null,
  fingerprint: null,
};
const safe = {
  id: true,
  status: true,
  relationship: true,
  createdAt: true,
  updatedAt: true,
  question: true,
  answer: true,
  reason: true,
  clinic: { select: { name: true } },
} as const;
const review = {
  ...safe,
  requesterId: true,
  fullName: true,
  birthDate: true,
  phone: true,
  note: true,
  fingerprint: true,
  basis: true,
  verification: true,
  reviewedAt: true,
  reviewerId: true,
  patientId: true,
} as const;
const profile = {
  id: true,
  relationship: true,
  patientId: true,
  clinicId: true,
  request: {
    select: {
      clinic: { select: { name: true } },
      patient: {
        select: { fullName: true, patientCode: true, dateOfBirth: true },
      },
    },
  },
} as const;
function bounds({ page, pageSize }: Page) {
  return { skip: (page - 1) * pageSize, take: pageSize + 1 };
}
function result<T>(rows: T[], { page, pageSize }: Page) {
  return {
    page,
    items: rows.slice(0, pageSize),
    hasMore: rows.length > pageSize,
  };
}
export function digest(value: string, scope: string) {
  const key = process.env.LINK_HMAC_KEY;
  if (!key || !/^([a-f\d]{2}){32}$/i.test(key))
    throw new ServiceUnavailableException();
  return createHmac('sha256', Buffer.from(key, 'hex'))
    .update(scope + ':' + value)
    .digest('hex');
}
async function event(
  tx: Tx,
  actorId: string,
  row: { clinicId: string; id: string },
  action: string,
  code?: string,
  accessId?: string,
) {
  await tx.linkEvent.create({
    data: {
      actorId,
      clinicId: row.clinicId,
      requestId: row.id,
      action,
      code,
      accessId,
    },
  });
}
async function eligible(tx: Tx, clinicId: string, id: string) {
  if (
    !(await tx.user.findFirst({
      where: {
        id,
        status: 'ACTIVE',
        memberships: { none: { clinicId, status: { not: 'ACTIVE' } } },
      },
      select: { id: true },
    }))
  )
    throw new ForbiddenException();
}
async function lock(tx: Tx, clinicId: string) {
  await tx.$queryRaw`SELECT id FROM clinics WHERE id = ${clinicId}::uuid FOR UPDATE`;
}
function active(
  userId: string,
  clinicId: string,
): Prisma.PatientAccessWhereInput {
  return {
    clinicId,
    userId,
    status: 'ACTIVE',
    capability: 'READ_PROFILE',
    user: {
      status: 'ACTIVE',
      memberships: { none: { clinicId, status: { not: 'ACTIVE' } } },
    },
    request: { status: 'APPROVED', patient: { status: 'ACTIVE' } },
  };
}
@Injectable()
export class PatientAccessService {
  constructor(private database: Database) {}
  private get db() {
    if (!this.database.client) throw new ServiceUnavailableException();
    return this.database.client;
  }
  submit(requesterId: string, b: Submission) {
    if (!b.acknowledged) throw new BadRequestException();
    const phone = phoneDigits(b.phone),
      normalizedName = fold(b.fullName),
      birthDate = day(b.birthDate);
    if (
      !birthDate ||
      !/^0[1-9]\d{8,9}$/.test(phone) ||
      !/[\p{L}]/u.test(normalizedName) ||
      b.clinicCode !== (process.env.LINK_CLINIC_CODE ?? 'primary')
    )
      throw new BadRequestException();
    return this.db.$transaction(async (tx) => {
      const clinic = await tx.clinic.findUnique({
        where: { code: b.clinicCode },
        select: { id: true },
      });
      if (!clinic) throw new BadRequestException();
      const clinicId = clinic.id;
      await lock(tx, clinicId);
      await eligible(tx, clinicId, requesterId);
      if (
        (await tx.patientLinkRequest.count({
          where: {
            requesterId,
            createdAt: { gte: new Date(Date.now() - 3600000) },
          },
        })) >= 6
      )
        throw new HttpException('Rate limited', 429);
      if (
        await tx.patientLinkRequest.findFirst({
          where: {
            clinicId,
            requesterId,
            normalizedName,
            birthDate,
            status: { in: ['PENDING', 'NEEDS_INFO'] },
          },
        })
      )
        throw new ConflictException();
      const row = await tx.patientLinkRequest.create({
        data: {
          clinicId,
          requesterId,
          fullName: b.fullName.trim(),
          normalizedName,
          birthDate,
          phone,
          relationship: b.relationship,
          note: b.note,
          fingerprint: b.cccd ? digest(b.cccd, clinicId + requesterId) : null,
        },
        select: safe,
      });
      await event(
        tx,
        requesterId,
        { clinicId, id: row.id },
        'PATIENT_LINK_REQUEST_CREATED',
      );
      return row;
    });
  }
  requests(actorId: string, q: Filters, clinicId?: string, id?: string) {
    return this.db.$transaction(async (tx) => {
      if (clinicId)
        await allowed(tx, { actorId, clinicId }, ['ADMIN', 'RECEPTIONIST']);
      const rows = await tx.patientLinkRequest.findMany({
        where: {
          id,
          status: q.status,
          ...(clinicId
            ? { clinicId, requesterId: { not: actorId } }
            : { requesterId: actorId }),
        },
        select: { ...review, clinicId: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...bounds(q),
      });
      const items = [];
      for (const row of rows.slice(0, q.pageSize)) {
        const { fingerprint, clinicId: scope, ...fields } = row;
        await event(
          tx,
          actorId,
          { id: row.id, clinicId: scope },
          'PATIENT_LINK_REQUEST_VIEWED',
        );
        const {
          status,
          relationship,
          createdAt,
          updatedAt,
          question,
          answer,
          reason,
          clinic,
        } = fields;
        items.push(
          clinicId
            ? { ...fields, requiresCccd: !!fingerprint }
            : {
                id: row.id,
                status,
                relationship,
                createdAt,
                updatedAt,
                question,
                answer,
                reason,
                clinic,
              },
        );
      }
      if (id) {
        if (!items.length) throw new NotFoundException();
        return items[0];
      }
      return { items, page: q.page, hasMore: rows.length > q.pageSize };
    });
  }
  history({ actorId, clinicId }: Context, id: string, q: Page) {
    return this.db.$transaction(async (tx) => {
      await allowed(tx, { actorId, clinicId }, ['ADMIN', 'RECEPTIONIST']);
      const row = await tx.patientLinkRequest.findFirst({
        where: { id, clinicId, requesterId: { not: actorId } },
        select: { id: true, clinicId: true },
      });
      if (!row) throw new NotFoundException();
      const events = await tx.linkEvent.findMany({
        where: {
          clinicId,
          requestId: id,
          action: {
            notIn: [
              'PATIENT_LINK_REQUEST_VIEWED',
              'PATIENT_LINK_HISTORY_VIEWED',
              'PATIENT_PROFILE_VIEWED',
              'PATIENT_PROFILE_LISTED',
              'PATIENT_ACCESS_VIEWED',
            ],
          },
        },
        select: {
          actorId: true,
          action: true,
          occurredAt: true,
          code: true,
          accessId: true,
        },
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        ...bounds(q),
      });
      await event(tx, actorId, row, 'PATIENT_LINK_HISTORY_VIEWED');
      return result(events, q);
    });
  }
  decide(actorId: string, id: string, d: Decision, staffClinic?: string) {
    return this.db.$transaction(async (tx) => {
      const where = {
        id,
        ...(staffClinic ? { clinicId: staffClinic } : { requesterId: actorId }),
      };
      const found = await tx.patientLinkRequest.findFirst({
        where,
        select: { clinicId: true },
      });
      if (!found) throw new NotFoundException();
      const { clinicId } = found;
      await lock(tx, clinicId);
      const row = await tx.patientLinkRequest.findFirstOrThrow({ where });
      const personal =
        d === 'cancel' || (typeof d === 'object' && 'answer' in d);
      if (personal !== !staffClinic) throw new ForbiddenException();
      if (staffClinic) {
        await allowed(tx, { actorId, clinicId }, ['ADMIN', 'RECEPTIONIST']);
        if (row.requesterId === actorId) throw new ForbiddenException();
      }
      const answer = typeof d === 'object' && 'answer' in d;
      if (
        row.status !== (answer ? 'NEEDS_INFO' : 'PENDING') &&
        !(row.status === 'NEEDS_INFO' && (d === 'cancel' || d === 'expire'))
      )
        throw new ConflictException();
      const reviewed = { reviewerId: actorId, reviewedAt: new Date() };
      const update = async (
        data: Prisma.PatientLinkRequestUncheckedUpdateInput,
        action: string,
        code?: string,
      ) => {
        const updated = await tx.patientLinkRequest.update({
          where: { id, clinicId },
          data,
          select: safe,
        });
        await event(tx, actorId, row, 'PATIENT_LINK_REQUEST_' + action, code);
        return updated;
      };
      if (d === 'cancel')
        return update({ ...clear, status: 'CANCELLED' }, 'CANCELLED');
      if (d === 'expire') {
        if (Date.now() - row.createdAt.getTime() < 30 * 86400000)
          throw new ConflictException();
        return update({ ...clear, ...reviewed, status: 'EXPIRED' }, 'EXPIRED');
      }
      if ('answer' in d)
        return update(
          { status: 'PENDING', answer: d.answer },
          'RESPONDED',
          d.answer,
        );
      if ('question' in d)
        return update(
          { status: 'NEEDS_INFO', question: d.question, answer: null },
          'INFO_REQUESTED',
          d.question,
        );
      if ('reason' in d)
        return update(
          {
            ...clear,
            ...reviewed,
            status: 'REJECTED',
            reason: d.reason,
            verification: { outcome: 'NOT_VERIFIED' },
          },
          'REJECTED',
          d.reason,
        );
      await this.verify(tx, row, d);
      const approved = await update(
        {
          ...clear,
          ...reviewed,
          status: 'APPROVED',
          patientId: d.patientId,
          basis: d.basis,
          verification: {
            appointments: d.appointments === true,
            manageAppointments:
              d.appointments === true && d.manageAppointments === true,
            method: d.method,
            identity: d.identity,
            patientMatch: d.patientMatch,
            relationshipCheck: d.relationshipCheck,
            consent: d.consent,
            authority: d.authority,
          },
        },
        'APPROVED',
        d.basis,
      );
      const grant = await tx.patientAccess.create({
        data: {
          clinicId,
          requestId: id,
          patientId: d.patientId,
          userId: row.requesterId,
          relationship: d.relationship,
          appointmentRead: d.appointments === true,
          appointmentCreate: d.appointments === true,
          appointmentManage:
            d.appointments === true && d.manageAppointments === true,
          grantedBy: actorId,
        },
      });
      await event(
        tx,
        actorId,
        row,
        'PATIENT_ACCESS_GRANTED',
        grant.capability,
        grant.id,
      );
      return approved;
    });
  }
  private async verify(tx: Tx, row: PatientLinkRequest, d: Approval) {
    const { clinicId, requesterId } = row;
    await eligible(tx, clinicId, requesterId);
    if (
      !validEvidence(d) ||
      row.relationship !== d.relationship ||
      row.fingerprint !==
        (d.cccd ? digest(d.cccd, clinicId + requesterId) : null)
    )
      throw new BadRequestException();
    const target = await tx.patient.findFirst({
      where: { clinicId, id: d.patientId, status: 'ACTIVE' },
      select: { searchName: true, dateOfBirth: true },
    });
    if (
      !target ||
      target.searchName !== row.normalizedName ||
      (target.dateOfBirth &&
        target.dateOfBirth.getTime() !== row.birthDate?.getTime())
    )
      throw new BadRequestException();
    if (
      await tx.patientAccess.findFirst({
        where: {
          clinicId,
          userId: requesterId,
          patientId: d.patientId,
          status: 'ACTIVE',
        },
      })
    )
      throw new ConflictException();
  }
  async appointmentGrants(
    tx: Tx,
    userId: string,
    capability: 'APPOINTMENT_READ' | 'APPOINTMENT_CREATE',
    clinicId?: string,
    patientId?: string,
    pagination?: Page,
  ) {
    if (
      !userId ||
      !['APPOINTMENT_READ', 'APPOINTMENT_CREATE'].includes(capability)
    )
      throw new ForbiddenException();
    const clinics = clinicId
      ? [{ clinicId }]
      : await tx.patientAccess.findMany({
          where: { userId, status: 'ACTIVE' },
          distinct: ['clinicId'],
          select: { clinicId: true },
        });
    return tx.patientAccess.findMany({
      where: {
        patientId,
        OR: clinics.map((c) => active(userId, c.clinicId)),
        ...(capability === 'APPOINTMENT_CREATE'
          ? { appointmentCreate: true }
          : { appointmentRead: true }),
      },
      select: {
        clinicId: true,
        patientId: true,
        appointmentManage: true,
        request: {
          select: {
            clinic: { select: { name: true } },
            patient: { select: { fullName: true, patientCode: true } },
          },
        },
      },
      orderBy: { id: 'asc' },
      ...(pagination ? bounds(pagination) : {}),
    });
  }
  async requirePatientAccess(
    userId: string,
    clinicId: string,
    patientId: string,
    capability: string,
  ) {
    if (!userId || !clinicId || !patientId || capability !== 'READ_PROFILE')
      throw new ForbiddenException();
    return this.db.$transaction(async (tx) => {
      const row = await tx.patientAccess.findFirst({
        where: { ...active(userId, clinicId), patientId },
        select: { ...profile, requestId: true },
      });
      if (!row) throw new ForbiddenException();
      await event(
        tx,
        userId,
        { clinicId, id: row.requestId },
        'PATIENT_PROFILE_VIEWED',
        capability,
        row.id,
      );
      return {
        id: row.id,
        patientId,
        clinicId,
        relationship: row.relationship,
        clinic: row.request.clinic,
        patient: row.request.patient,
      };
    });
  }
  list(userId: string, q: Page) {
    return this.db.$transaction(async (tx) => {
      const clinics = await tx.patientAccess.findMany({
        where: { userId, status: 'ACTIVE' },
        distinct: ['clinicId'],
        select: { clinicId: true },
      });
      const rows = await tx.patientAccess.findMany({
        where: { OR: clinics.map((c) => active(userId, c.clinicId)) },
        select: { ...profile, requestId: true },
        orderBy: { id: 'asc' },
        ...bounds(q),
      });
      for (const r of rows.slice(0, q.pageSize))
        await event(
          tx,
          userId,
          { clinicId: r.clinicId, id: r.requestId },
          'PATIENT_PROFILE_LISTED',
          undefined,
          r.id,
        );
      return result(
        rows.map(({ id, patientId, clinicId, relationship, request }) => ({
          id,
          patientId,
          clinicId,
          relationship,
          ...request,
        })),
        q,
      );
    });
  }
  grants(ctx: Context, patientId: string, q: Page) {
    return this.db.$transaction(async (tx) => {
      await allowed(tx, ctx, ['ADMIN', 'RECEPTIONIST']);
      const rows = await tx.patientAccess.findMany({
        where: { clinicId: ctx.clinicId, patientId, status: 'ACTIVE' },
        select: {
          id: true,
          userId: true,
          relationship: true,
          grantedAt: true,
          requestId: true,
        },
        orderBy: { id: 'asc' },
        ...bounds(q),
      });
      for (const r of rows.slice(0, q.pageSize))
        await event(
          tx,
          ctx.actorId,
          { clinicId: ctx.clinicId, id: r.requestId },
          'PATIENT_ACCESS_VIEWED',
          undefined,
          r.id,
        );
      return result(rows, q);
    });
  }
  revoke(
    actorId: string,
    id: string,
    staff?: { clinicId: string; reason: string },
  ) {
    return this.db.$transaction(async (tx) => {
      const where = {
        id,
        ...(staff ? { clinicId: staff.clinicId } : { userId: actorId }),
      };
      const row = await tx.patientAccess.findFirst({ where });
      if (!row) throw new NotFoundException();
      const { clinicId } = row;
      await lock(tx, clinicId);
      if (staff)
        await allowed(tx, { actorId, clinicId }, ['ADMIN', 'RECEPTIONIST']);
      const reason = staff?.reason ?? 'RELINQUISHED';
      if (
        !(
          await tx.patientAccess.updateMany({
            where: { ...where, status: 'ACTIVE' },
            data: {
              status: 'REVOKED',
              revokedBy: actorId,
              revokedAt: new Date(),
              reason,
            },
          })
        ).count
      )
        throw new ConflictException();
      await event(
        tx,
        actorId,
        { clinicId, id: row.requestId },
        staff ? 'PATIENT_ACCESS_REVOKED' : 'PATIENT_ACCESS_RELINQUISHED',
        reason,
        id,
      );
      return { status: 'REVOKED' };
    });
  }
}
