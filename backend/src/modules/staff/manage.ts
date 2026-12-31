import { ConflictException } from '@nestjs/common';
import type { Input } from './controller.js';
import { deny, event, type State } from './session.js';
import { hashPassword, opaque } from './security.js';
import { staff, type Tx } from './invite.js';

export async function administration(
  tx: Tx,
  { c, session, recent }: State,
  input: Input,
) {
  const { clinicId, userId: actorId } = c;
  if (!actorId) return deny();
  const { action, target, role, page = 1, name } = input;
  const paging = { take: 21, skip: (page - 1) * 20 };
  if (action === 'audit') {
    const rows = await tx.securityEvent.findMany({
      where: { clinicId },
      orderBy: [{ time: 'desc' }, { id: 'desc' }],
      ...paging,
    });
    return { items: rows.slice(0, 20), more: rows.length > 20 };
  }
  if (action === 'list') {
    const search = { contains: name ?? '', mode: 'insensitive' } as const;
    const rows = await tx.staffCredential.findMany({
      where: { clinicId, OR: [{ name: search }, { username: search }] },
      orderBy: { username: 'asc' },
      ...paging,
      select: {
        id: true,
        username: true,
        name: true,
        activatedAt: true,
        pausedRoles: true,
        intendedRole: true,
        owner: {
          select: {
            memberships: {
              where: { clinicId },
              select: {
                status: true,
                assignments: {
                  where: { status: 'ACTIVE', role: { in: staff } },
                  select: { role: true },
                },
              },
            },
          },
        },
      },
    });
    return {
      items: rows.slice(0, 20).map(({ owner, ...item }) => ({
        ...item,
        self: item.id === c.id,
        roles: owner?.memberships[0]?.assignments.map((a) => a.role) ?? [],
        status: owner?.memberships[0]?.status,
      })),
      more: rows.length > 20,
    };
  }
  if (!recent) return deny();
  if (action === 'force' || action === 'relax') {
    if (!c.encryptedTotp || !session.verified) return deny();
    await tx.localPolicy.upsert({
      where: { clinicId },
      create: { clinicId, forceLocalMfa: action === 'force' },
      update: { forceLocalMfa: action === 'force' },
    });
    await event(tx, c, action === 'force' ? 'FORCE_ON' : 'FORCE_OFF');
    return { ok: true };
  }
  if (!target || target === c.id) return deny();
  const other = await tx.staffCredential.findFirst({
    where: { clinicId, id: target },
    include: { owner: { include: { memberships: true } } },
  });
  if (!other || other.owner?.status === 'DISABLED') return deny();
  const member = other.owner?.memberships.find((m) => m.clinicId === clinicId);
  const where = { id: target };
  let temporary: string | undefined;
  if (action === 'reset' || action === 'clear') {
    if (
      other.owner?.memberships.some((m) => m.clinicId !== clinicId) ||
      !session.verified ||
      input.code !== 'VERIFIED_LOSS'
    )
      return deny();
    if (
      member &&
      (await tx.assignment.count({
        where: { memberId: member.id, role: 'ADMIN', status: 'ACTIVE' },
      }))
    )
      return deny();
    if (action === 'reset') {
      temporary = opaque();
      await tx.staffCredential.update({
        where,
        data: {
          passwordHash: await hashPassword(temporary),
          confirmOwner: !!other.userId,
          temporaryUntil: new Date(Date.now() + 86400000),
        },
      });
    } else {
      await tx.staffCredential.update({
        where,
        data: { encryptedTotp: null, lastStep: null },
      });
      await tx.recoveryCode.deleteMany({ where: { credentialId: target } });
    }
  } else {
    if (!member || member.status !== 'ACTIVE' || !other.activatedAt)
      return deny();
    const memberId = member.id;
    const active = (
      await tx.assignment.findMany({
        where: { memberId, status: 'ACTIVE', role: { in: staff } },
      })
    ).map((a) => a.role);
    const paused = other.pausedRoles;
    if (action === 'pause' && active.length && !paused.length)
      await tx.staffCredential.update({ where, data: { pausedRoles: active } });
    else if (action === 'resume' && !active.length && paused.length)
      await tx.staffCredential.update({ where, data: { pausedRoles: [] } });
    else if (!(
      ['grant', 'remove'].includes(action) &&
      role &&
      staff.includes(role) &&
      !paused.length &&
      active.includes(role) === (action === 'remove')
    ))
      return deny();
    for (const r of action === 'pause'
      ? active
      : action === 'resume'
        ? paused
        : [role!]) {
      const grant = action === 'resume' || action === 'grant';
      if (grant)
        await tx.assignment.create({
          data: { memberId, clinicId, role: r, grantedBy: actorId },
        });
      else
        await tx.assignment.updateMany({
          where: { memberId, clinicId, role: r, status: 'ACTIVE' },
          data: {
            status: 'REVOKED',
            revokedBy: actorId,
            revokedAt: new Date(),
          },
        });
      await tx.roleEvent.create({
        data: {
          actorId,
          clinicId,
          memberId,
          role: r,
          action: grant ? 'GRANT' : 'REVOKE',
        },
      });
    }
    if (
      !(await tx.membership.count({
        where: {
          clinicId,
          status: 'ACTIVE',
          user: {
            status: 'ACTIVE',
            credential: {
              disabled: false,
              activatedAt: { not: null },
              clinicId,
            },
          },
          assignments: { some: { role: 'ADMIN', status: 'ACTIVE' } },
        },
      }))
    )
      throw new ConflictException();
  }
  await tx.webSession.deleteMany({ where: { credentialId: target } });
  await event(
    tx,
    c,
    action.toUpperCase(),
    true,
    target,
    temporary || action === 'clear' ? 'VERIFIED_LOSS' : undefined,
  );
  return { temporary };
}
