import { ConflictException } from '@nestjs/common';
import type { Tx } from './invite.js';

// Shell only. A previously linked administrator must still prove the same Google identity.
export async function recoverAdmin(
  tx: Tx,
  code: string,
  id: string,
  passwordHash: string,
) {
  const clinic = await tx.clinic.findUniqueOrThrow({ where: { code } });
  const clinicId = clinic.id;
  await tx.$queryRaw`SELECT id FROM clinics WHERE id=${clinicId}::uuid FOR UPDATE`;
  const c = await tx.staffCredential.findFirst({
    where: {
      id,
      clinicId,
      disabled: false,
      activatedAt: { not: null },
      owner: {
        status: 'ACTIVE',
        identity: { isNot: null },
        memberships: {
          some: {
            clinicId,
            status: 'ACTIVE',
            assignments: { some: { status: 'ACTIVE', role: 'ADMIN' } },
          },
        },
      },
    },
  });
  if (!c) throw new ConflictException();
  await tx.webSession.deleteMany({ where: { credentialId: id } });
  await tx.recoveryCode.deleteMany({ where: { credentialId: id } });
  await tx.staffCredential.update({
    where: { id },
    data: {
      passwordHash,
      temporaryUntil: new Date(Date.now() + 3600000),
      confirmOwner: true,
      lastStep: null,
      encryptedTotp: null,
    },
  });
  await tx.securityEvent.create({
    data: {
      clinicId,
      targetId: id,
      action: 'OPERATOR_RECOVERY',
      reason: 'VERIFIED_LOSS',
      success: true,
    },
  });
}
