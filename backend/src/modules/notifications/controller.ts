import {
  Body,
  Controller,
  Get,
  Module,
  Query,
  Req,
  UseGuards,
  Post,
  Put,
  Param,
  ParseUUIDPipe,
  NotFoundException,
  ServiceUnavailableException,
  type DynamicModule,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { Database } from '../../database/database.js';
import { AuthGuard, type AuthRequest } from '../auth/guard.js';
import { content } from './content.js';
import type { Prisma } from '../../generated/prisma/client.js';

class Scope {
  @ApiPropertyOptional() @IsOptional() @IsUUID() clinicId?: string;
}
class Page extends Scope {
  @ApiPropertyOptional() @IsOptional() @IsUUID() before?: string;
}
class Installation {
  @ApiProperty() @IsUUID('4') installation!: string;
}
class Device extends Installation {
  @ApiProperty({ writeOnly: true })
  @Matches(/^[a-zA-Z0-9_:.-]{20,4096}$/)
  token!: string;
}
const categories = ['appointments', 'reminders', 'access', 'queue'];
class Preference {
  @ApiProperty({ enum: categories }) @IsIn(categories) category!: string;
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @ApiProperty({ type: [Number] })
  @IsArray()
  @ArrayMaxSize(8)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(10080, { each: true })
  offsets!: number[];
}
function own(userId: string, clinicId?: string): Prisma.NotificationWhereInput {
  return {
    userId,
    clinicId,
    user: {
      status: 'ACTIVE',
      memberships: { none: { clinicId, status: { not: 'ACTIVE' } } },
    },
  };
}

@ApiTags('notifications')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('notifications')
export class NotificationController {
  constructor(private database: Database) {}
  private get db() {
    if (!this.database.client) throw new ServiceUnavailableException();
    return this.database.client;
  }
  @Get()
  list(@Req() req: AuthRequest, @Query() q: Page) {
    return this.db.$transaction(
      async (tx) => {
        const where = await scope(tx, req.user.id, q.clinicId);
        const cursor = q.before
          ? await tx.notification.findFirst({
              where: { ...where, id: q.before },
            })
          : null;
        if (q.before && !cursor) throw new NotFoundException();
        const rows = await tx.notification.findMany({
          where: {
            AND: [
              where,
              ...(cursor
                ? [
                    {
                      OR: [
                        { createdAt: { lt: cursor.createdAt } },
                        { createdAt: cursor.createdAt, id: { lt: cursor.id } },
                      ],
                    },
                  ]
                : []),
            ],
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 21,
        });
        return {
          items: rows.slice(0, 20).map(({ id, kind, createdAt, readAt }) => ({
            id,
            kind,
            ...content(kind),
            createdAt,
            readAt,
          })),
          next: rows.length > 20 ? rows[19].id : null,
          unread: await tx.notification.count({
            where: { ...where, readAt: null },
          }),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  @Get('unread')
  unread(@Req() req: AuthRequest, @Query() q: Scope) {
    return this.db.$transaction(async (tx) => ({
      unread: await tx.notification.count({
        where: { ...(await scope(tx, req.user.id, q.clinicId)), readAt: null },
      }),
    }));
  }
  @Post('read-all')
  all(@Req() req: AuthRequest, @Body() q: Scope) {
    return this.db.$transaction(async (tx) =>
      tx.notification.updateMany({
        where: { ...(await scope(tx, req.user.id, q.clinicId)), readAt: null },
        data: { readAt: new Date() },
      }),
    );
  }
  @Post(':id/read')
  read(
    @Req() req: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() q: Scope,
  ) {
    return this.db.$transaction(async (tx) => {
      const where = { ...(await scope(tx, req.user.id, q.clinicId)), id };
      if (!(await tx.notification.findFirst({ where })))
        throw new NotFoundException();
      await tx.notification.updateMany({
        where: { ...where, readAt: null },
        data: { readAt: new Date() },
      });
      return { read: true };
    });
  }
  @Get(':id/destination')
  async destination(
    @Req() req: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: Scope,
  ) {
    const [row] = await this.db.$queryRaw<
      {
        id: string;
        kind: string;
        clinicId: string;
        resourceId: string;
        audience: string;
      }[]
    >`SELECT n.id,n.kind,n.clinic_id "clinicId",coalesce(appointment_id,arrival_id,request_id) "resourceId",b.audience
 FROM notifications n CROSS JOIN LATERAL notice_audience(n.clinic_id,n.kind,coalesce(appointment_id,arrival_id,request_id)) b
 WHERE n.id=${id}::uuid AND n.user_id=${req.user.id}::uuid AND b.recipient=n.user_id
 AND (${q.clinicId ?? null}::uuid IS NULL OR n.clinic_id=${q.clinicId ?? null}::uuid)
 ORDER BY b.audience LIMIT 1`;
    if (!row) throw new NotFoundException();
    return { version: 1, ...row };
  }
  @Get('preferences')
  async preferences(@Req() req: AuthRequest) {
    const userId = req.user.id;
    const roles = await this.db.assignment.findMany({
      where: { status: 'ACTIVE', member: { userId, status: 'ACTIVE' } },
      select: { role: true },
    });
    const doctor = roles.some((r) => r.role === 'DOCTOR');
    const personal =
      (await this.db.patientAccess.count({
        where: {
          userId,
          status: 'ACTIVE',
          appointmentRead: true,
          request: { status: 'APPROVED', patient: { status: 'ACTIVE' } },
        },
      })) > 0;
    const prefs = await this.db.pushPreference.findMany({ where: { userId } });
    return categories
      .filter(
        (c) =>
          c === 'access' ||
          (c === 'queue'
            ? doctor
            : personal ||
              doctor ||
              (c === 'appointments' &&
                roles.some((r) => r.role === 'RECEPTIONIST'))),
      )
      .map((category) => {
        const p = prefs.find((r) => r.category === category);
        return {
          category,
          enabled: p?.enabled ?? true,
          offsets: p?.offsets ?? [],
          defaults:
            category === 'reminders'
              ? [...(personal ? [1440, 180] : []), ...(doctor ? [15] : [])]
              : [],
        };
      });
  }
  @Put('preferences')
  async update(@Req() req: AuthRequest, @Body() dto: Preference) {
    const userId = req.user.id,
      { category, enabled, offsets } = dto;
    if (
      (category !== 'reminders' && offsets.length) ||
      !(await this.preferences(req)).some((p) => p.category === category)
    )
      throw new BadRequestException();
    const sorted = [...offsets].sort((a, b) => b - a);
    await this.db
      .$executeRaw`INSERT INTO push_preferences(user_id,category,enabled,offsets,changed_at)
 VALUES(${userId}::uuid,${category},${enabled},${sorted}::integer[],CASE WHEN cardinality(${sorted}::integer[])=0 THEN '1970-01-01'::timestamptz ELSE now() END)
 ON CONFLICT(user_id,category) DO UPDATE SET enabled=excluded.enabled,offsets=excluded.offsets,
 changed_at=CASE WHEN push_preferences.offsets=excluded.offsets THEN push_preferences.changed_at ELSE now() END`;
    return { updated: true };
  }
  @Put('devices')
  register(@Req() req: AuthRequest, @Body() dto: Device) {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`LOCK TABLE push_devices IN SHARE ROW EXCLUSIVE MODE`;
      const userId = req.user.id,
        { installation, token } = dto;
      const same = await tx.pushDevice.findFirst({
        where: { installation, token, userId },
      });
      if (same)
        await tx.pushDevice.update({
          where: { id: same.id },
          data: { registeredAt: new Date() },
        });
      else {
        await tx.pushDevice.deleteMany({
          where: { OR: [{ installation }, { token }] },
        });
        await tx.pushDevice.create({ data: { installation, token, userId } });
      }
      return { registered: true };
    });
  }
  @Post('devices/remove')
  async remove(@Req() req: AuthRequest, @Body() dto: Installation) {
    await this.db.pushDevice.deleteMany({
      where: { installation: dto.installation, userId: req.user.id },
    });
    return { registered: false };
  }
}

async function scope(
  tx: Prisma.TransactionClient,
  userId: string,
  clinicId?: string,
): Promise<Prisma.NotificationWhereInput> {
  if (clinicId) return own(userId, clinicId);
  const blocked = await tx.membership.findMany({
    where: { userId, status: { not: 'ACTIVE' } },
    select: { clinicId: true },
  });
  return {
    userId,
    user: { status: 'ACTIVE' },
    clinicId: { notIn: blocked.map((m) => m.clinicId) },
  };
}
@Module({ controllers: [NotificationController] })
export class NotificationModule {
  static configure(auth: DynamicModule): DynamicModule {
    return { module: NotificationModule, imports: [auth] };
  }
}
