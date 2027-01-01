import {
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type {
  PrismaClient,
  StaffCredential,
  WebSession,
} from '../../generated/prisma/client.js';
import { digest, opaque } from './security.js';
import { staff, type Tx } from './invite.js';

export const deny = () => {
  throw new ForbiddenException();
};
// Preserve existing DEV session hashes. Domain-separate production sessions.
function sessionDigest(raw: string) {
  return digest(
    process.env.APP_ENV === 'production' ? 'production:' + raw : raw,
  );
}
export function browser(req: Request) {
  const origin = process.env.STAFF_ORIGIN;
  const dev =
    ((process.env.APP_ENV ?? process.env.NODE_ENV) === 'development' &&
      origin === 'http://localhost:5173') ||
    (process.env.NODE_ENV === 'test' && origin === 'http://127.0.0.1:5173');
  if (
    !origin ||
    (!dev && !/^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(origin)) ||
    req.headers.origin !== origin ||
    req.headers['x-pidental'] !== 'admin' ||
    !req.is('application/json')
  )
    deny();
  const name = dev
    ? 'pi_local'
    : process.env.APP_ENV === 'production'
      ? '__Host-pi_prod'
      : '__Host-pi_staff';
  const raw =
    req.headers.cookie
      ?.split(/;\s*/)
      .find((c) => c.startsWith(name + '='))
      ?.slice(name.length + 1) ?? '';
  return {
    id: sessionDigest(raw),
    set: (res: Response, value: string) =>
      res.cookie(name, value, {
        httpOnly: true,
        secure: !dev,
        path: '/',
        sameSite: 'strict',
        maxAge: value ? 28800000 : 0,
      }),
  };
}
export async function limit(db: PrismaClient, key: string, max: number) {
  const id = digest(key);
  const [r] = await db.$queryRaw<
    { attempts: number }[]
  >`INSERT INTO auth_throttle AS t(key,until,attempts) VALUES (${id},now()+interval '10 minutes',1)
ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN t.until<=now() THEN 1 ELSE t.attempts+1 END,until=CASE WHEN t.until<=now() THEN excluded.until ELSE t.until END RETURNING attempts`;
  if (r.attempts > max) throw new HttpException('Rate limited', 429);
}
export function event(
  tx: Tx,
  c: StaffCredential,
  action: string,
  success = true,
  targetId = c.id,
  reason?: string,
) {
  return tx.securityEvent.create({
    data: {
      clinicId: c.clinicId,
      actorId: c.userId,
      targetId,
      action,
      success,
      reason,
    },
  });
}
export async function rotate(
  tx: Tx,
  c: StaffCredential,
  old?: WebSession,
  verified = false,
) {
  if (old) await tx.webSession.delete({ where: { digest: old.digest } });
  const cookie = opaque();
  await tx.webSession.create({
    data: {
      digest: sessionDigest(cookie),
      credentialId: c.id,
      started: old?.started,
      verified: verified ? new Date() : old?.verified,
    },
  });
  return cookie;
}
export async function load(tx: Tx, id: string) {
  const ref = await tx.webSession.findUnique({
    where: { digest: id },
    include: { credential: true },
  });
  if (!ref) throw new UnauthorizedException();
  await tx.$queryRaw`SELECT id FROM clinics WHERE id=${ref.credential.clinicId}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM staff_credentials WHERE id=${ref.credentialId}::uuid FOR UPDATE`;
  const session = await tx.webSession.findUnique({ where: { digest: id } });
  if (
    !session ||
    Date.now() - session.started.getTime() > 28800000 ||
    Date.now() - session.seen.getTime() > 900000
  )
    throw new UnauthorizedException();
  await tx.webSession.update({
    where: { digest: id },
    data: { seen: new Date() },
  });
  const c = await tx.staffCredential.findUniqueOrThrow({
    where: { id: session.credentialId },
    include: {
      clinic: { include: { policy: true } },
      owner: {
        include: {
          memberships: {
            where: {
              status: 'ACTIVE',
              assignments: { some: { status: 'ACTIVE', role: { in: staff } } },
            },
            include: {
              clinic: { include: { policy: true } },
              assignments: { where: { status: 'ACTIVE' } },
            },
          },
        },
      },
    },
  });
  const home = c.owner?.memberships.find((m) => m.clinicId === c.clinicId);
  if (
    c.disabled ||
    (c.owner && c.owner.status !== 'ACTIVE') ||
    (c.activatedAt && !home) ||
    (c.temporaryUntil && c.temporaryUntil.getTime() < Date.now())
  )
    deny();
  const force =
    c.clinic.policy?.forceLocalMfa ||
    !!c.owner?.memberships.some((m) => m.clinic.policy?.forceLocalMfa);
  const stage =
    c.encryptedTotp && !session.verified
      ? 'challenge'
      : c.temporaryUntil
        ? 'password'
        : !c.userId || c.confirmOwner
          ? 'link'
          : force && !c.encryptedTotp
            ? 'enroll'
            : !c.activatedAt
              ? 'activate'
              : 'active';
  const admin =
    stage === 'active' && !!home?.assignments.some((a) => a.role === 'ADMIN');
  const recent = Date.now() - session.started.getTime() < 300000;
  return { c, session, stage, admin, recent };
}
export type State = Awaited<ReturnType<typeof load>>;
