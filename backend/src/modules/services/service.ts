import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type {
  Prisma,
  Role,
  Service,
  ServiceCategory,
  CatalogStatus,
} from '../../generated/prisma/client.js';
import { Database } from '../../database/database.js';
import { allowed, type Context } from '../roles/service.js';
import { fold, type Page } from '../patients/dto.js';
import type {
  CategoryFields,
  CategoryEdit,
  NewService,
  ServiceEdit,
  ServiceQuery,
} from './dto.js';

type Tx = Prisma.TransactionClient;
export const editors: Role[] = ['ADMIN', 'DOCTOR'];
export const readers: Role[] = [...editors, 'ASSISTANT', 'RECEPTIONIST'];
type Kind = 'SERVICE' | 'SERVICE_CATEGORY';
const admin: Role[] = ['ADMIN'];
const category = { select: { name: true } };
function page<T>(rows: T[], q: Page) {
  return {
    page: q.page,
    hasMore: rows.length > q.pageSize,
    items: rows.slice(0, q.pageSize),
  };
}
function bounds(q: Page) {
  return { skip: (q.page - 1) * q.pageSize, take: q.pageSize + 1 };
}
function view(
  row: ServiceCategory | (Service & { category: { name: string } }),
) {
  const { id, name, description, status, version } = row;
  const base = { id, name, description, status, version };
  if ('sortOrder' in row) return { ...base, sortOrder: row.sortOrder };
  const {
    serviceCode,
    currentPrice,
    currency,
    estimatedDurationMinutes,
    categoryId,
  } = row;
  return {
    ...base,
    serviceCode,
    currentPrice: String(currentPrice),
    currency,
    estimatedDurationMinutes,
    categoryId,
    categoryName: row.category.name,
  };
}
function details(input: Partial<CategoryFields>) {
  const name = input.name?.trim().replace(/\s+/g, ' ');
  if (name !== undefined && !fold(name)) throw new BadRequestException();
  return {
    name,
    searchName: name === undefined ? undefined : fold(name),
    description:
      input.description === undefined
        ? undefined
        : input.description?.trim() || null,
  };
}
function changes<T extends object>(old: T | undefined, data: Partial<T>) {
  return (Object.keys(data) as (keyof T & string)[]).filter(
    (k) => k !== 'searchName' && data[k] !== undefined && data[k] !== old?.[k],
  );
}
function revision(row: ServiceCategory | Service, version: number) {
  if (row.version !== version || row.status !== 'ACTIVE')
    throw new ConflictException();
}
async function activeCategory(tx: Tx, clinicId: string, id: string) {
  if (
    !(await tx.serviceCategory.findFirst({
      where: { clinicId, id, status: 'ACTIVE' },
    }))
  )
    throw new BadRequestException();
}
async function event(
  tx: Tx,
  c: Context,
  row: { id: string; version: number },
  action: string,
  changedFields: string[],
  prices?: { previousPrice: bigint | null; newPrice: bigint },
  requestId = randomUUID(),
) {
  await tx.catalogEvent.create({
    data: {
      ...c,
      entityId: row.id,
      version: row.version,
      action,
      changedFields,
      requestId,
      ...prices,
    },
  });
}
@Injectable()
export class CatalogService {
  constructor(private readonly db: Database) {}
  private run<T>(
    c: Context,
    roles: Role[],
    write: boolean,
    work: (tx: Tx) => Promise<T>,
  ) {
    if (!this.db.client) throw new ServiceUnavailableException();
    return this.db.client.$transaction(async (tx) => {
      if (write)
        await tx.$queryRaw`SELECT id FROM clinics WHERE id=${c.clinicId}::uuid FOR UPDATE`;
      else
        await tx.$queryRaw`SELECT id FROM clinics WHERE id=${c.clinicId}::uuid FOR SHARE`;
      await allowed(tx, c, roles);
      return work(tx);
    });
  }
  list(c: Context, kind: Kind, q: ServiceQuery) {
    return this.run(
      c,
      q.status === 'ACTIVE' ? readers : editors,
      false,
      async (tx) => {
        const term = fold(q.search).replace(/[\\%_]/g, '\\$&');
        const where = { clinicId: c.clinicId, status: q.status };
        const searchName = { contains: term };
        if (kind === 'SERVICE_CATEGORY') {
          const rows = await tx.serviceCategory.findMany({
            where: { ...where, searchName },
            orderBy: [
              { sortOrder: 'asc' },
              { searchName: 'asc' },
              { id: 'asc' },
            ],
            ...bounds(q),
          });
          return page(rows.map(view), q);
        }
        const rows = await tx.service.findMany({
          where: {
            ...where,
            categoryId: q.categoryId,
            OR: [
              { searchName },
              { serviceCode: { contains: term.toUpperCase() } },
            ],
          },
          include: { category },
          orderBy: [{ searchName: 'asc' }, { id: 'asc' }],
          ...bounds(q),
        });
        return page(rows.map(view), q);
      },
    );
  }
  detail(c: Context, kind: Kind, id: string) {
    return this.run(c, readers, false, async (tx) => {
      const where = { clinicId: c.clinicId, id };
      const row =
        kind === 'SERVICE'
          ? await tx.service.findFirst({ where, include: { category } })
          : await tx.serviceCategory.findFirst({ where });
      if (!row) throw new NotFoundException();
      if (row.status === 'ARCHIVED') await allowed(tx, c, editors);
      return view(row);
    });
  }
  saveCategory(c: Context, input: CategoryFields | CategoryEdit, id?: string) {
    return this.run(c, editors, true, async (tx) => {
      const { clinicId, actorId } = c;
      const old = id
        ? await tx.serviceCategory.findFirst({ where: { clinicId, id } })
        : null;
      if (id && !old) throw new NotFoundException();
      if (old && 'version' in input) revision(old, input.version);
      const data = { ...details(input), sortOrder: input.sortOrder };
      if (
        data.searchName &&
        (await tx.serviceCategory.findFirst({
          where: {
            clinicId,
            searchName: data.searchName,
            NOT: old ? { id: old.id } : undefined,
          },
        }))
      )
        throw new ConflictException();
      const fields = changes<ServiceCategory>(old ?? undefined, data);
      if (old && !fields.length) return view(old);
      const row = old
        ? await tx.serviceCategory.update({
            where: { clinicId_id: { clinicId, id: old.id } },
            data: { ...data, version: { increment: 1 }, updatedBy: actorId },
          })
        : await tx.serviceCategory.create({
            data: {
              ...data,
              name: data.name!,
              searchName: data.searchName!,
              clinicId,
              createdBy: actorId,
              updatedBy: actorId,
            },
          });
      await event(
        tx,
        c,
        row,
        old ? 'SERVICE_CATEGORY_UPDATED' : 'SERVICE_CATEGORY_CREATED',
        fields,
      );
      return view(row);
    });
  }
  saveService(c: Context, input: NewService | ServiceEdit, id?: string) {
    return this.run(c, editors, true, async (tx) => {
      const { clinicId, actorId } = c;
      const old = id
        ? await tx.service.findFirst({
            where: { clinicId, id },
            include: { category },
          })
        : null;
      if (id && !old) throw new NotFoundException();
      if (old && 'version' in input) revision(old, input.version);
      const submissionId =
        'submissionId' in input ? input.submissionId : undefined;
      if (
        submissionId &&
        (await tx.service.findFirst({
          where: { clinicId, createdBy: actorId, submissionId },
        }))
      )
        throw new ConflictException();
      if (input.categoryId)
        await activeCategory(tx, clinicId, input.categoryId);
      const data = {
        ...details(input),
        categoryId: input.categoryId,
        currentPrice:
          input.currentPrice === undefined
            ? undefined
            : BigInt(input.currentPrice),
        estimatedDurationMinutes: input.estimatedDurationMinutes,
      };
      const fields = changes<Service>(old ?? undefined, data);
      if (old && !fields.length) return view(old);
      let row;
      if (old) {
        row = await tx.service.update({
          where: { clinicId_id: { clinicId, id: old.id } },
          data: { ...data, updatedBy: actorId, version: { increment: 1 } },
          include: { category },
        });
      } else {
        const { serviceSequence } = await tx.clinic.update({
          where: { id: clinicId },
          data: { serviceSequence: { increment: 1 } },
          select: { serviceSequence: true },
        });
        row = await tx.service.create({
          data: {
            ...data,
            clinicId,
            createdBy: actorId,
            updatedBy: actorId,
            submissionId,
            name: data.name!,
            searchName: data.searchName!,
            categoryId: data.categoryId!,
            currentPrice: data.currentPrice!,
            serviceCode: 'DV' + String(serviceSequence).padStart(6, '0'),
          },
          include: { category },
        });
      }
      const requestId = randomUUID();
      const prices = {
        previousPrice: old?.currentPrice ?? null,
        newPrice: row.currentPrice,
      };
      await event(
        tx,
        c,
        row,
        old ? 'SERVICE_UPDATED' : 'SERVICE_CREATED',
        fields,
        old ? undefined : prices,
        requestId,
      );
      if (old?.currentPrice !== row.currentPrice) {
        await tx.servicePriceHistory.create({
          data: {
            clinicId,
            serviceId: row.id,
            version: row.version,
            changedBy: actorId,
            ...prices,
          },
        });
        if (old)
          await event(
            tx,
            c,
            row,
            'SERVICE_PRICE_CHANGED',
            ['currentPrice'],
            prices,
            requestId,
          );
      }
      return view(row);
    });
  }
  status(
    c: Context,
    kind: Kind,
    id: string,
    version: number,
    status: CatalogStatus,
  ) {
    return this.run(c, admin, true, async (tx) => {
      const { clinicId, actorId } = c;
      const where = { id, clinicId };
      const old =
        kind === 'SERVICE'
          ? await tx.service.findFirst({ where, include: { category } })
          : await tx.serviceCategory.findFirst({ where });
      if (!old) throw new NotFoundException();
      if (old.status === status) return view(old);
      if (old.version !== version) throw new ConflictException();
      const archive = status === 'ARCHIVED';
      if ('categoryId' in old) {
        if (!archive) await activeCategory(tx, clinicId, old.categoryId);
      } else if (
        archive &&
        (await tx.service.findFirst({
          where: { clinicId, categoryId: id, status: 'ACTIVE' },
        }))
      )
        throw new ConflictException();
      const data = {
        status,
        archivedAt: archive ? new Date() : null,
        archivedBy: archive ? actorId : null,
        updatedBy: actorId,
        version: { increment: 1 },
      };
      const row =
        kind === 'SERVICE'
          ? await tx.service.update({ where, data, include: { category } })
          : await tx.serviceCategory.update({ where, data });
      await event(tx, c, row, kind + (archive ? '_ARCHIVED' : '_RESTORED'), [
        'status',
        'archivedAt',
        'archivedBy',
      ]);
      return view(row);
    });
  }
  prices(c: Context, id: string, q: Page) {
    return this.run(c, editors, false, async (tx) => {
      const clinicId = c.clinicId;
      if (!(await tx.service.findFirst({ where: { clinicId, id } })))
        throw new NotFoundException();
      const rows = await tx.servicePriceHistory.findMany({
        where: { clinicId, serviceId: id },
        orderBy: { version: 'desc' },
        ...bounds(q),
      });
      return page(
        rows.map((r) => ({
          previousPrice: r.previousPrice?.toString() ?? null,
          newPrice: String(r.newPrice),
          currency: r.currency,
          changedBy: r.changedBy,
          changedAt: r.changedAt,
        })),
        q,
      );
    });
  }
  audit(c: Context, kind: Kind, id: string, q: Page) {
    return this.run(c, admin, false, async (tx) => {
      const where = { clinicId: c.clinicId, id };
      if (
        !(kind === 'SERVICE'
          ? await tx.service.findFirst({ where })
          : await tx.serviceCategory.findFirst({ where }))
      )
        throw new NotFoundException();
      const rows = await tx.catalogEvent.findMany({
        where: { clinicId: c.clinicId, entityId: id },
        orderBy: [{ version: 'desc' }, { id: 'asc' }],
        ...bounds(q),
      });
      return page(
        rows.map((r) => ({
          ...r,
          previousPrice: r.previousPrice?.toString() ?? null,
          newPrice: r.newPrice?.toString() ?? null,
        })),
        q,
      );
    });
  }
}
