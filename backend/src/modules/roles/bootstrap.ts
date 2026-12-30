import type { PrismaClient } from '../../generated/prisma/client.js';
import { ConflictException, NotFoundException } from '@nestjs/common';

export function bootstrap(
  db: PrismaClient,
  userId: string,
  name: string,
  code = 'primary',
) {
  return db.$transaction(async (tx) => {
    // Serialize first setup even before a clinic row exists.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(31001)`;
    const user = await tx.user.findFirst({
      where: { id: userId, status: 'ACTIVE', identity: { isNot: null } },
    });
    if (!user) throw new NotFoundException();
    let clinic = await tx.clinic.findUnique({ where: { code } });
    if (clinic) {
      const event = await tx.roleEvent.findFirst({
        where: { clinicId: clinic.id, action: 'BOOTSTRAP', actorId: userId },
      });
      if (!event || clinic.name !== name) throw new ConflictException();
      return clinic.id;
    }
    clinic = await tx.clinic.create({ data: { code, name } });
    const clinicId = clinic.id;
    const member = await tx.membership.create({ data: { clinicId, userId } });
    await tx.assignment.create({
      data: { clinicId, memberId: member.id, role: 'ADMIN', grantedBy: userId },
    });
    await tx.roleEvent.create({
      data: {
        clinicId,
        actorId: userId,
        memberId: member.id,
        action: 'BOOTSTRAP',
        role: 'ADMIN',
      },
    });
    return clinicId;
  });
}
