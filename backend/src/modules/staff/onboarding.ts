import { ConflictException } from '@nestjs/common';
import type { Identity } from '../auth/firebase.js';
import type { Tx } from './invite.js';
import { deny, event, rotate, type State } from './session.js';
import { allowed } from '../roles/service.js';

export async function link(tx: Tx, { c, session }: State, proof: Identity) {
  const { uid, projectId, email, displayName, avatarUrl } = proof;
  const identity = await tx.firebaseIdentity.findUnique({
    where: { projectId_uid: { uid, projectId } },
    include: { user: { include: { credential: true } } },
  });
  if (c.userId) {
    if (
      !c.confirmOwner ||
      identity?.userId !== c.userId ||
      identity.user.status !== 'ACTIVE'
    )
      return deny();
    await tx.staffCredential.update({
      where: { id: c.id },
      data: { confirmOwner: false },
    });
    await event(tx, c, 'OWNER_VERIFIED');
    return { cookie: await rotate(tx, c, session) };
  }
  if (
    identity &&
    (identity.user.status !== 'ACTIVE' || identity.user.credential)
  )
    throw new ConflictException();
  const userId =
    identity?.userId ??
    (
      await tx.user.create({
        data: {
          email,
          displayName,
          avatarUrl,
          identity: { create: { uid, projectId } },
        },
      })
    ).id;
  const member = await tx.membership.findUnique({
    where: { clinicId_userId: { clinicId: c.clinicId, userId } },
  });
  if (member && member.status !== 'ACTIVE') deny();
  await tx.staffCredential.update({ where: { id: c.id }, data: { userId } });
  await event(tx, c, 'LINK');
  return { cookie: await rotate(tx, c, session) };
}
export async function activate(tx: Tx, { c, session }: State) {
  const { clinicId, userId, issuerId, intendedRole: role } = c;
  if (!userId) throw new ConflictException();
  if (issuerId) {
    if (userId === issuerId) deny();
    await allowed(tx, { clinicId, actorId: issuerId }, ['ADMIN']);
  } else if (await tx.assignment.count({ where: { clinicId, role: 'ADMIN' } }))
    deny();
  const member = await tx.membership.upsert({
    where: { clinicId_userId: { clinicId, userId } },
    create: { clinicId, userId },
    update: {},
  });
  if (member.status !== 'ACTIVE') deny();
  const memberId = member.id,
    actorId = issuerId ?? userId;
  if (
    !(await tx.assignment.findFirst({
      where: { clinicId, memberId, role, status: 'ACTIVE' },
    }))
  ) {
    await tx.assignment.create({
      data: { clinicId, memberId, role, grantedBy: actorId },
    });
    await tx.roleEvent.create({
      data: {
        clinicId,
        memberId,
        actorId,
        action: issuerId ? 'GRANT' : 'BOOTSTRAP',
        role,
      },
    });
  }
  await tx.staffCredential.update({
    where: { id: c.id },
    data: { activatedAt: new Date() },
  });
  await event(tx, c, 'ACTIVATE');
  await tx.webSession.deleteMany({
    where: { credentialId: c.id, digest: { not: session.digest } },
  });
  return { cookie: await rotate(tx, c, session) };
}
