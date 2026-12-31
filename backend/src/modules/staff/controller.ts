import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Post,
  Req,
  Res,
  HttpCode,
  UnauthorizedException,
  ServiceUnavailableException,
  ConflictException,
} from '@nestjs/common';
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  IsUUID,
  IsInt,
  Min,
  Max,
} from 'class-validator';
import type { Request, Response } from 'express';
import { Secret } from 'otpauth';
import { Database } from '../../database/database.js';
import { FirebaseVerifier } from '../auth/firebase.js';
import type { Role } from '../../generated/prisma/client.js';
import {
  browser,
  deny,
  event,
  limit,
  load,
  rotate,
  type State,
} from './session.js';
import {
  digest,
  opaque,
  hashPassword,
  matches,
  factor,
  seal,
  openSecret,
  step,
} from './security.js';
import { invite, staff, type Tx } from './invite.js';
import { activate, link } from './onboarding.js';
import { administration } from './manage.js';

class StaffCommand {
  @ApiProperty() @IsString() @MaxLength(32) action!: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  username?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(512)
  password?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) code?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(8192)
  proof?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(staff) role?: Role;
  @ApiPropertyOptional() @IsOptional() @IsUUID() target?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  page?: number;
}
export type Input = StaffCommand;
type Result = { cookie?: string; data?: unknown; failed?: boolean };

@Controller({ path: 'staff', version: '1' })
export class StaffController {
  constructor(
    private readonly database: Database,
    private readonly firebase: FirebaseVerifier,
  ) {}
  @Post()
  @HttpCode(200)
  async execute(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() input: StaffCommand,
  ) {
    const client = browser(req),
      db = this.database.client;
    if (!db) throw new ServiceUnavailableException();
    const { action } = input;
    let result: Result;
    if (action === 'login') {
      if (!process.env.STAFF_TOTP_KEY?.match(/^[a-f0-9]{64}$/i))
        throw new ServiceUnavailableException();
      const username = (input.username ?? '').trim().toLowerCase();
      await limit(db, 'ip/' + req.ip, 60);
      await limit(db, 'login/' + username, 10);
      const row = await db.staffCredential.findUnique({ where: { username } });
      const valid = await matches(input.password ?? '', row?.passwordHash);
      result = await db.$transaction(async (tx) => {
        if (row)
          await tx.$queryRaw`SELECT id FROM staff_credentials WHERE id=${row.id}::uuid FOR UPDATE`;
        const c = await tx.staffCredential.findUnique({
          where: { username },
          include: {
            owner: {
              include: {
                memberships: {
                  where: {
                    status: 'ACTIVE',
                    assignments: {
                      some: { role: { in: staff }, status: 'ACTIVE' },
                    },
                  },
                  select: { clinicId: true },
                },
              },
            },
          },
        });
        if (
          !valid ||
          !c ||
          row?.passwordHash !== c.passwordHash ||
          c.disabled ||
          (c.owner && c.owner.status !== 'ACTIVE') ||
          (c.activatedAt &&
            !c.owner?.memberships.some((m) => m.clinicId === c.clinicId)) ||
          (c.temporaryUntil && c.temporaryUntil.getTime() < Date.now())
        ) {
          await tx.securityEvent.create({
            data: {
              clinicId: c?.clinicId,
              targetId: c?.id,
              action: 'LOGIN',
              success: false,
            },
          });
          return { failed: true };
        }
        await tx.webSession.deleteMany({ where: { digest: client.id } });
        await event(tx, c, 'LOGIN');
        return { cookie: await rotate(tx, c) };
      });
    } else {
      if (['challenge', 'confirm', 'link'].includes(action)) {
        const ref = await db.webSession.findUnique({
          where: { digest: client.id },
        });
        if (!ref) throw new UnauthorizedException();
        await limit(db, 'proof/' + action + '/' + ref.credentialId, 10);
      }
      const proof =
        action === 'link' ? await this.verify(client.id, input) : undefined;
      try {
        result = await db.$transaction(
          async (tx) => {
            if (action === 'logout') {
              const row = await tx.webSession.findUnique({
                where: { digest: client.id },
                include: { credential: true },
              });
              if (row) {
                await tx.webSession.delete({ where: { digest: client.id } });
                await event(tx, row.credential, 'LOGOUT');
              }
              return { cookie: '' };
            }
            const state = await load(tx, client.id);
            const { stage, c, session, recent, admin } = state;
            if (action === 'status')
              return {
                data: {
                  stage,
                  admin,
                  recent,
                  lifetimeMs: Math.max(
                    0,
                    28800000 - (Date.now() - session.started.getTime()),
                  ),
                  businessRoles:
                    stage === 'active'
                      ? (c.owner?.memberships
                          .find((m) => m.clinicId === c.clinicId)
                          ?.assignments.map((a) => a.role)
                          .filter((r) =>
                            ['ADMIN', 'RECEPTIONIST', 'DOCTOR'].includes(r),
                          ) ?? [])
                      : [],
                  username: c.username,
                  clinic: c.clinic.name,
                  force: c.clinic.policy?.forceLocalMfa ?? false,
                  enrolled: !!c.encryptedTotp,
                },
              };
            if (action === 'password' && stage === 'password') {
              if (await matches(input.password ?? '', c.passwordHash))
                throw new ConflictException();
              const passwordHash = await hashPassword(input.password ?? '');
              await tx.staffCredential.update({
                where: { id: c.id },
                data: { passwordHash, temporaryUntil: null },
              });
              await tx.webSession.deleteMany({
                where: { credentialId: c.id, digest: { not: client.id } },
              });
              await event(tx, c, 'PASSWORD_CHANGE');
              return { cookie: await rotate(tx, c, session) };
            }
            if (stage === 'link' && recent) {
              if (action === 'begin') {
                const nonce = opaque();
                await tx.webSession.update({
                  where: { digest: client.id },
                  data: { linkStarted: new Date(), linkNonce: digest(nonce) },
                });
                return { data: { nonce } };
              }
              if (
                action === 'link' &&
                proof &&
                session.linkNonce === digest(input.code ?? '') &&
                session.linkStarted &&
                Date.now() - session.linkStarted.getTime() < 120000
              )
                return link(tx, state, proof);
            }
            if (stage === 'activate' && action === 'activate')
              return activate(tx, state);
            if (['enroll', 'confirm', 'challenge', 'codes'].includes(action))
              return this.mfa(tx, state, input);
            if (stage !== 'active') return deny();
            if (action === 'revoke') {
              await tx.webSession.deleteMany({
                where: { credentialId: c.id, digest: { not: client.id } },
              });
              await event(tx, c, 'REVOKE_OTHERS');
              return {};
            }
            if (!admin) return deny();
            if (action === 'invite' && recent && input.role) {
              const temporary = opaque();
              await invite(
                tx,
                c.clinicId,
                c.userId,
                input.username ?? '',
                input.name ?? '',
                input.role,
                await hashPassword(temporary),
              );
              return { data: { temporary } };
            }
            return { data: await administration(tx, state, input) };
          },
          { timeout: 10000 },
        );
      } catch (error) {
        if (action === 'link') await this.rejected(client.id);
        if ((error as { code?: string }).code === 'P2002')
          throw new ConflictException();
        throw error;
      }
    }
    if (result.failed) throw new UnauthorizedException();
    if (result.cookie !== undefined) client.set(res, result.cookie);
    return result.data ?? { ok: true };
  }
  private async rejected(id: string) {
    const db = this.database.client!;
    await db.$transaction(async (tx) => {
      const row = await tx.webSession.findUnique({
        where: { digest: id },
        include: { credential: true },
      });
      if (row) {
        await tx.webSession.updateMany({
          where: { digest: id },
          data: { linkNonce: null, linkStarted: null },
        });
        await event(tx, row.credential, 'LINK', false);
      }
    });
  }
  private async verify(id: string, input: StaffCommand) {
    const s = await this.database.client!.webSession.findUnique({
      where: { digest: id },
    });
    if (
      !s?.linkStarted ||
      s.linkNonce !== digest(input.code ?? '') ||
      Date.now() - s.linkStarted.getTime() > 120000
    )
      return deny();
    try {
      return await this.firebase.verify(input.proof ?? '', s.linkStarted);
    } catch (error) {
      await this.rejected(id);
      throw error;
    }
  }
  private async mfa(
    tx: Tx,
    { stage, c, session, recent }: State,
    { action, code = '' }: StaffCommand,
  ): Promise<Result> {
    const id = c.id,
      where = { digest: session.digest };
    const setup =
      recent && ['active', 'enroll'].includes(stage) && !c.encryptedTotp;
    if (action === 'enroll' && setup) {
      const secret = new Secret({ size: 20 });
      await tx.webSession.update({
        where,
        data: {
          enrollment: seal(secret, id),
          enrollmentUntil: new Date(Date.now() + 300000),
        },
      });
      return {
        data: {
          uri: factor(secret, c.username).toString(),
          manual: secret.base32,
        },
      };
    }
    if (
      action === 'confirm' &&
      setup &&
      session.enrollment &&
      session.enrollmentUntil &&
      session.enrollmentUntil.getTime() > Date.now()
    ) {
      const lastStep = step(openSecret(session.enrollment, id), code, null);
      if (lastStep === null) {
        await event(tx, c, 'ENROLL', false);
        return { failed: true };
      }
      await tx.staffCredential.update({
        where: { id },
        data: { encryptedTotp: session.enrollment, lastStep },
      });
      await tx.webSession.deleteMany({
        where: { credentialId: id, digest: { not: session.digest } },
      });
      await event(tx, c, 'ENROLL');
    } else if (
      action === 'challenge' &&
      stage === 'challenge' &&
      c.encryptedTotp
    ) {
      const lastStep = step(openSecret(c.encryptedTotp, id), code, c.lastStep);
      if (lastStep !== null)
        await tx.staffCredential.update({ where: { id }, data: { lastStep } });
      else if (
        (
          await tx.recoveryCode.deleteMany({
            where: { credentialId: id, digest: digest(code) },
          })
        ).count === 1
      )
        await event(tx, c, 'RECOVERY_USE');
      else {
        await event(tx, c, 'CHALLENGE', false);
        return { failed: true };
      }
      await event(tx, c, 'CHALLENGE');
      return { cookie: await rotate(tx, c, session, true) };
    } else if (!(
      action === 'codes' &&
      stage === 'active' &&
      recent &&
      session.verified
    ))
      return deny();
    const codes = Array.from({ length: 10 }, () => opaque().slice(0, 22));
    await tx.recoveryCode.deleteMany({ where: { credentialId: id } });
    await tx.recoveryCode.createMany({
      data: codes.map((value) => ({ credentialId: id, digest: digest(value) })),
    });
    await event(tx, c, 'RECOVERY_GENERATE');
    return { cookie: await rotate(tx, c, session, true), data: { codes } };
  }
}
