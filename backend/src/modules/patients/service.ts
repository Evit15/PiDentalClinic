import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Database } from '../../database/database.js';
import type { Prisma, Patient, Role } from '../../generated/prisma/client.js';
import type { Context } from '../roles/service.js';
import {
  day,
  fold,
  phoneDigits,
  validate,
  type Fields,
  type Registration,
  type Edit,
  type Page,
  type Search,
} from './dto.js';

export const writers: Role[] = ['ADMIN', 'RECEPTIONIST'];
export const readers: Role[] = [...writers, 'DOCTOR', 'ASSISTANT'];
type Tx = Prisma.TransactionClient;
type Scope = Context & { requestId: string };
const keys = [
  'fullName',
  'dateOfBirth',
  'gender',
  'phoneNumber',
  'email',
  'address',
  'emergencyContactName',
  'emergencyContactPhone',
  'administrativeNotes',
] as const;
const basic = {
  id: true,
  patientCode: true,
  fullName: true,
  phoneNumber: true,
  dateOfBirth: true,
  status: true,
} as const;
type Summary = Prisma.PatientGetPayload<{ select: typeof basic }>;
function summary(p: Summary) {
  return {
    id: p.id,
    patientCode: p.patientCode,
    fullName: p.fullName,
    phoneNumber: p.phoneNumber,
    dateOfBirth: p.dateOfBirth?.toISOString().slice(0, 10) ?? null,
    status: p.status,
  };
}
function detail(p: Patient, adminFields = true) {
  return {
    ...summary(p),
    gender: p.gender,
    ...(adminFields
      ? {
          version: p.version,
          email: p.email,
          address: p.address,
          emergencyContactName: p.emergencyContactName,
          emergencyContactPhone: p.emergencyContactPhone,
          administrativeNotes: p.administrativeNotes,
        }
      : {}),
  };
}
function values(f: Partial<Fields>) {
  validate(f);
  return {
    fullName: f.fullName,
    searchName: f.fullName === undefined ? undefined : fold(f.fullName),
    dateOfBirth: day(f.dateOfBirth),
    gender: f.gender,
    phoneNumber: f.phoneNumber,
    normalizedPhoneNumber:
      f.phoneNumber == null ? f.phoneNumber : phoneDigits(f.phoneNumber),
    email: f.email,
    address: f.address,
    emergencyContactName: f.emergencyContactName,
    emergencyContactPhone: f.emergencyContactPhone,
    administrativeNotes: f.administrativeNotes,
  };
}
async function event(
  tx: Tx,
  scope: Scope,
  action: string,
  ids: string[],
  changedFields: string[] = [],
) {
  await tx.patientEvent.createMany({
    data: (ids.length ? ids : [null]).map((patientId) => ({
      ...scope,
      action,
      patientId,
      changedFields,
    })),
  });
}
async function candidates(tx: Tx, clinicId: string, f: Fields, admin: boolean) {
  validate(f);
  const name = fold(f.fullName);
  const dob = day(f.dateOfBirth);
  return tx.patient.findMany({
    where: {
      clinicId,
      ...(admin ? {} : { status: 'ACTIVE' }),
      OR: [
        { searchName: name },
        ...(f.phoneNumber
          ? [{ normalizedPhoneNumber: phoneDigits(f.phoneNumber) }]
          : []),
        ...(dob
          ? [
              {
                dateOfBirth: dob,
                searchName: { contains: name.replace(/[\\%_]/g, '\\$&') },
              },
            ]
          : []),
      ],
    },
    select: basic,
    orderBy: [{ dateOfBirth: 'desc' }, { id: 'asc' }],
    take: 5,
  });
}
async function find(tx: Tx, scope: Scope, id: string, admin: boolean) {
  const patient = await tx.patient.findFirst({
    where: {
      id,
      clinicId: scope.clinicId,
      ...(admin ? {} : { status: 'ACTIVE' }),
    },
  });
  if (!patient) throw new NotFoundException();
  return patient;
}
function paged<T>(items: T[], q: Page) {
  return {
    items: items.slice(0, q.pageSize),
    page: q.page,
    hasMore: items.length > q.pageSize,
  };
}
function paging(q: Page) {
  return { skip: (q.page - 1) * q.pageSize, take: q.pageSize + 1 };
}

@Injectable()
export class PatientService {
  constructor(private readonly database: Database) {}
  private run<T>(
    ctx: Context,
    required: Role[],
    work: (tx: Tx, s: Scope, roles: Role[]) => Promise<T>,
    create = false,
  ) {
    const db = this.database.client;
    if (!db) throw new ServiceUnavailableException();
    return db.$transaction(async (tx) => {
      // Coordinate with the role writer and serialize code allocation per clinic.
      if (create)
        await tx.$queryRaw`SELECT id FROM clinics WHERE id=${ctx.clinicId}::uuid FOR UPDATE`;
      else
        await tx.$queryRaw`SELECT id FROM clinics WHERE id=${ctx.clinicId}::uuid FOR SHARE`;
      const grants = await tx.assignment.findMany({
        where: {
          clinicId: ctx.clinicId,
          status: 'ACTIVE',
          member: {
            userId: ctx.actorId,
            status: 'ACTIVE',
            user: { status: 'ACTIVE' },
          },
        },
        select: { role: true },
      });
      const roles = grants.map((g) => g.role);
      if (!required.some((r) => roles.includes(r)))
        throw new ForbiddenException();
      return work(tx, { ...ctx, requestId: randomUUID() }, roles);
    });
  }
  list(ctx: Context, q: Search) {
    return this.run(
      ctx,
      q.status === 'ARCHIVED' ? ['ADMIN'] : readers,
      async (tx, s) => {
        const term = q.search.trim();
        const digits = phoneDigits(term);
        const name = fold(term).replace(/[\\%_]/g, '\\$&');
        const rows = await tx.patient.findMany({
          where: {
            clinicId: s.clinicId,
            status: q.status,
            ...(term
              ? {
                  OR: [
                    {
                      patientCode: {
                        startsWith: term
                          .toUpperCase()
                          .replace(/[\\%_]/g, '\\$&'),
                      },
                    },
                    ...(name ? [{ searchName: { contains: name } }] : []),
                    ...(digits && /^[+\d ().-]+$/.test(term)
                      ? [{ normalizedPhoneNumber: { contains: digits } }]
                      : []),
                  ],
                }
              : {}),
          },
          ...paging(q),
          select: basic,
          orderBy: [
            q.sort === 'name' ? { searchName: 'asc' } : { createdAt: 'desc' },
            { id: 'asc' },
          ],
        });
        const page = paged(rows.map(summary), q);
        await event(
          tx,
          s,
          'SEARCH',
          page.items.map((i) => i.id),
        );
        return page;
      },
    );
  }
  get(ctx: Context, id: string) {
    return this.run(ctx, readers, async (tx, s, roles) => {
      const p = await find(tx, s, id, roles.includes('ADMIN'));
      await event(tx, s, 'READ', [id]);
      return detail(
        p,
        roles.some((r) => writers.includes(r)),
      );
    });
  }
  duplicates(ctx: Context, f: Fields) {
    return this.run(ctx, writers, async (tx, s, roles) => {
      const rows = await candidates(tx, s.clinicId, f, roles.includes('ADMIN'));
      await event(
        tx,
        s,
        'CHECK_DUPLICATES',
        rows.map((p) => p.id),
      );
      return rows.map((p) => ({
        patientCode: p.patientCode,
        fullName: p.fullName,
        dateOfBirth: summary(p).dateOfBirth,
        status: p.status,
      }));
    });
  }
  create(ctx: Context, f: Registration) {
    return this.run(
      ctx,
      writers,
      async (tx, s, roles) => {
        const data = values(f);
        if (
          !f.confirmDuplicates &&
          (await candidates(tx, s.clinicId, f, roles.includes('ADMIN'))).length
        )
          throw new ConflictException();
        const clinic = await tx.clinic.update({
          where: { id: s.clinicId },
          data: { patientSequence: { increment: 1 } },
          select: { patientSequence: true },
        });
        const patientCode =
          'BN' + String(clinic.patientSequence).padStart(6, '0');
        const p = await tx.patient.create({
          data: {
            ...data,
            fullName: f.fullName,
            searchName: fold(f.fullName),
            clinicId: s.clinicId,
            patientCode,
            createdBy: s.actorId,
            updatedBy: s.actorId,
          },
        });
        await event(
          tx,
          s,
          'PATIENT_CREATED',
          [p.id],
          keys.filter((k) => f[k] != null),
        );
        return detail(p);
      },
      true,
    );
  }
  edit(ctx: Context, id: string, f: Edit) {
    return this.run(ctx, writers, async (tx, s, roles) => {
      const data = values(f);
      const old = await find(tx, s, id, roles.includes('ADMIN'));
      if (old.status !== 'ACTIVE' || old.version !== f.version)
        throw new ConflictException();
      const fields = keys.filter((k) => f[k] !== undefined);
      if (!fields.length) throw new BadRequestException();
      const changed = fields.filter(
        (k) => JSON.stringify(data[k]) !== JSON.stringify(old[k]),
      );
      if (!changed.length) return detail(old);
      const result = await tx.patient.updateMany({
        where: {
          id,
          clinicId: s.clinicId,
          version: f.version,
          status: 'ACTIVE',
        },
        data: { ...data, updatedBy: s.actorId, version: { increment: 1 } },
      });
      if (!result.count) throw new ConflictException();
      await event(tx, s, 'PATIENT_UPDATED', [id], changed);
      return detail(await find(tx, s, id, true));
    });
  }
  archive(ctx: Context, id: string, version: number, archive: boolean) {
    return this.run(ctx, ['ADMIN'], async (tx, s) => {
      const old = await find(tx, s, id, true);
      const status = archive ? 'ARCHIVED' : 'ACTIVE';
      if (old.status === status) return detail(old);
      const result = await tx.patient.updateMany({
        where: { id, clinicId: s.clinicId, version },
        data: {
          status,
          archivedAt: archive ? new Date() : null,
          archivedBy: archive ? s.actorId : null,
          updatedBy: s.actorId,
          version: { increment: 1 },
        },
      });
      if (!result.count) throw new ConflictException();
      await event(
        tx,
        s,
        archive ? 'PATIENT_ARCHIVED' : 'PATIENT_RESTORED',
        [id],
        ['status', 'archivedAt', 'archivedBy'],
      );
      return detail(await find(tx, s, id, true));
    });
  }
  history(ctx: Context, id: string, q: Page) {
    return this.run(ctx, ['ADMIN'], async (tx, s) => {
      await find(tx, s, id, true);
      const rows = await tx.patientEvent.findMany({
        where: {
          clinicId: s.clinicId,
          patientId: id,
          action: {
            in: [
              'PATIENT_CREATED',
              'PATIENT_UPDATED',
              'PATIENT_ARCHIVED',
              'PATIENT_RESTORED',
            ],
          },
        },
        select: {
          action: true,
          actorId: true,
          occurredAt: true,
          changedFields: true,
          requestId: true,
        },
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        ...paging(q),
      });
      await event(tx, s, 'READ_HISTORY', [id]);
      return paged(rows, q);
    });
  }
}
