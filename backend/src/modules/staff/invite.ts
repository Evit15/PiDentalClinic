import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma, Role } from '../../generated/prisma/client.js';
import { normalize } from './security.js';
export type Tx = Prisma.TransactionClient;
export const staff: Role[] = ['ADMIN', 'DOCTOR', 'RECEPTIONIST', 'ASSISTANT'];
export async function invite(
  tx: Tx,
  clinicId: string,
  issuerId: string | null,
  username: string,
  name: string,
  intendedRole: Role,
  passwordHash: string,
) {
  if (!staff.includes(intendedRole) || !name.trim() || name.length > 120)
    throw new BadRequestException();
  const { id } = await tx.staffCredential.create({
    data: {
      clinicId,
      issuerId,
      username: normalize(username),
      name: name.trim(),
      intendedRole,
      passwordHash,
      temporaryUntil: new Date(Date.now() + 86400000),
    },
  });
  await tx.securityEvent.create({
    data: {
      clinicId,
      actorId: issuerId,
      targetId: id,
      action: issuerId ? 'INVITE' : 'BOOTSTRAP',
      success: true,
    },
  });
  return id;
}
export async function firstAdmin(
  tx: Tx,
  code: string,
  name: string,
  username: string,
  display: string,
  hash: string,
) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(31001)`;
  if (await tx.clinic.findUnique({ where: { code } }))
    throw new ConflictException();
  const clinic = await tx.clinic.create({ data: { code, name } });
  return invite(tx, clinic.id, null, username, display, 'ADMIN', hash);
}
