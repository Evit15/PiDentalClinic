import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Database } from '../../database/database.js';
import type {
  Prisma,
  Role,
  MembershipStatus,
} from '../../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;
export type Context = { clinicId: string; actorId: string };
type Change =
  | { userId: string }
  | { memberId: string; status: MembershipStatus }
  | { memberId: string; role: Role; grant: boolean };
const fields = {
  id: true,
  status: true,
  user: { select: { id: true, email: true, displayName: true } },
  assignments: {
    where: { status: 'ACTIVE' },
    select: { role: true },
    orderBy: { role: 'asc' },
  },
} as const;
type Row = Prisma.MembershipGetPayload<{ select: typeof fields }>;
function view({ assignments, ...rest }: Row) {
  return { ...rest, roles: assignments.map((a) => a.role) };
}

export async function allowed(
  tx: Tx,
  { clinicId, actorId }: Context,
  roles: Role[],
) {
  const member = await tx.membership.findFirst({
    where: {
      clinicId,
      userId: actorId,
      user: { status: 'ACTIVE' },
      status: 'ACTIVE',
      assignments: { some: { role: { in: roles }, status: 'ACTIVE' } },
    },
    select: { id: true },
  });
  if (!member) throw new ForbiddenException();
  return member.id;
}

@Injectable()
export class RolesService {
  constructor(private readonly database: Database) {}
  private get db() {
    if (!this.database.client) throw new ServiceUnavailableException();
    return this.database.client;
  }
  check(ctx: Context, roles: Role[]) {
    return allowed(this.db, ctx, roles);
  }
  async own(userId: string) {
    const rows = await this.db.membership.findMany({
      where: { userId, status: 'ACTIVE' },
      select: {
        id: true,
        status: true,
        clinic: { select: { id: true, name: true } },
        assignments: fields.assignments,
      },
      orderBy: { id: 'asc' },
    });
    return rows.map(({ assignments, ...m }) => ({
      ...m,
      roles: assignments.map((a) => a.role),
    }));
  }
  private authorized<T>(
    ctx: Context,
    write: boolean,
    action: (tx: Tx) => Promise<T>,
  ) {
    return this.db.$transaction(
      async (tx) => {
        // Recheck after acquiring the lock. Concurrent writers see committed grants.
        if (write)
          await tx.$queryRaw`SELECT id FROM clinics WHERE id = ${ctx.clinicId}::uuid FOR UPDATE`;
        await allowed(tx, ctx, ['ADMIN']);
        return action(tx);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
  list(ctx: Context, page: number, search: string, audit = false) {
    return this.authorized(ctx, false, async (tx) => {
      const paging = { skip: (page - 1) * 20, take: 21 };
      const clinicId = ctx.clinicId;
      const filter = { contains: search, mode: 'insensitive' } as const;
      const rows = audit
        ? await tx.roleEvent.findMany({
            where: {
              clinicId,
              action: { notIn: ['READ_AUDIT', 'LIST_MEMBERS', 'READ_MEMBER'] },
            },
            ...paging,
            orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
          })
        : (
            await tx.membership.findMany({
              where: {
                clinicId,
                ...(search
                  ? {
                      user: {
                        OR: [{ displayName: filter }, { email: filter }],
                      },
                    }
                  : {}),
              },
              select: fields,
              orderBy: { id: 'asc' },
              ...paging,
            })
          ).map(view);
      await tx.roleEvent.create({
        data: { ...ctx, action: audit ? 'READ_AUDIT' : 'LIST_MEMBERS' },
      });
      return { items: rows.slice(0, 20), page, hasMore: rows.length > 20 };
    });
  }
  detail(ctx: Context, memberId: string) {
    return this.authorized(ctx, false, async (tx) => {
      const row = await tx.membership.findFirst({
        where: { id: memberId, clinicId: ctx.clinicId },
        select: fields,
      });
      if (!row) throw new NotFoundException();
      await tx.roleEvent.create({
        data: { ...ctx, memberId, action: 'READ_MEMBER' },
      });
      return view(row);
    });
  }
  change(ctx: Context, change: Change) {
    const { actorId, clinicId } = ctx;
    return this.authorized(ctx, true, async (tx) => {
      if ('userId' in change) {
        const user = await tx.user.findFirst({
          where: {
            id: change.userId,
            status: 'ACTIVE',
            identity: { isNot: null },
          },
          select: { id: true },
        });
        if (!user) throw new NotFoundException();
        if (
          await tx.membership.findFirst({
            where: { clinicId, userId: user.id },
          })
        )
          throw new ConflictException();
        const row = await tx.membership.create({
          data: { clinicId, userId: user.id },
          select: fields,
        });
        await tx.roleEvent.create({
          data: { ...ctx, memberId: row.id, action: 'ADD_MEMBER' },
        });
        return view(row);
      }
      const { memberId } = change;
      const target = await tx.membership.findFirst({
        where: { clinicId, id: memberId },
        include: { user: { select: { status: true } } },
      });
      if (!target) throw new NotFoundException();
      const local = await tx.staffCredential.findFirst({
        where: { clinicId, userId: target.userId },
      });
      const localAdmin =
        local?.activatedAt &&
        !local.disabled &&
        (await tx.assignment.findFirst({
          where: { memberId, role: 'ADMIN', status: 'ACTIVE' },
        }));
      if (
        local &&
        'grant' in change &&
        change.grant &&
        change.role !== 'PATIENT' &&
        (local.pausedRoles.length || !local.activatedAt)
      )
        throw new ConflictException();
      if ('status' in change) {
        if (
          target.status === change.status ||
          target.status === 'REVOKED' ||
          (change.status === 'ACTIVE' && target.user.status !== 'ACTIVE')
        )
          throw new ConflictException();
        await tx.membership.update({
          where: { id: memberId },
          data: { status: change.status },
        });
        await tx.roleEvent.create({
          data: { ...ctx, memberId, action: 'MEMBERSHIP_' + change.status },
        });
        if (change.status === 'REVOKED') {
          const grants = await tx.assignment.findMany({
            where: { clinicId, memberId, status: 'ACTIVE' },
          });
          for (const grant of grants)
            await revoke(tx, ctx, memberId, grant.role);
        }
      } else if (change.grant) {
        if (target.userId === actorId) throw new ForbiddenException();
        if (
          target.status !== 'ACTIVE' ||
          target.user.status !== 'ACTIVE' ||
          (await tx.assignment.findFirst({
            where: { memberId, clinicId, role: change.role, status: 'ACTIVE' },
          }))
        )
          throw new ConflictException();
        await tx.assignment.create({
          data: { memberId, clinicId, role: change.role, grantedBy: actorId },
        });
        await tx.roleEvent.create({
          data: { ...ctx, memberId, role: change.role, action: 'GRANT' },
        });
      } else await revoke(tx, ctx, memberId, change.role);
      const admin = await tx.membership.findFirst({
        where: {
          clinicId,
          status: 'ACTIVE',
          user: { status: 'ACTIVE' },
          assignments: { some: { role: 'ADMIN', status: 'ACTIVE' } },
        },
        select: { id: true },
      });
      if (!admin) throw new ConflictException();
      if (
        localAdmin &&
        !(await tx.membership.findFirst({
          where: {
            clinicId,
            status: 'ACTIVE',
            user: {
              status: 'ACTIVE',
              credential: {
                clinicId,
                disabled: false,
                activatedAt: { not: null },
              },
            },
            assignments: { some: { role: 'ADMIN', status: 'ACTIVE' } },
          },
        }))
      )
        throw new ConflictException();
      if (local) {
        await tx.webSession.deleteMany({ where: { credentialId: local.id } });
        await tx.securityEvent.create({
          data: {
            clinicId,
            actorId,
            targetId: local.id,
            action:
              'status' in change
                ? 'MEMBERSHIP_' + change.status
                : change.grant
                  ? 'GRANT'
                  : 'REVOKE',
            success: true,
          },
        });
      }
      return view(
        await tx.membership.findUniqueOrThrow({
          where: { id: memberId },
          select: fields,
        }),
      );
    });
  }
}
async function revoke(tx: Tx, ctx: Context, memberId: string, role: Role) {
  const result = await tx.assignment.updateMany({
    where: { clinicId: ctx.clinicId, memberId, role, status: 'ACTIVE' },
    data: { status: 'REVOKED', revokedBy: ctx.actorId, revokedAt: new Date() },
  });
  if (result.count !== 1) throw new ConflictException();
  await tx.roleEvent.create({
    data: { ...ctx, memberId, role, action: 'REVOKE' },
  });
}
