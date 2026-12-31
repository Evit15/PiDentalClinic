import {
  BadRequestException,
  Controller,
  Get,
  Module,
  Query,
  Req,
  ServiceUnavailableException,
  UseGuards,
  type DynamicModule,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiParam,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
  ApiOkResponse,
} from '@nestjs/swagger';
import { IsIn, IsOptional, Matches, IsUUID } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { Database } from '../../database/database.js';
import { AuthGuard } from '../auth/guard.js';
import { ClinicGuard, RequireRoles } from '../roles/controller.js';
import { allowed, type Context } from '../roles/service.js';
import { activity, doctors, trends, windows } from './activity.js';
import { finance, balances, services, debt } from './finance.js';

const views = [
  'management',
  'outstanding',
  'operations',
  'finance',
  'services',
  'doctors',
  'personal',
] as const;
const periods = [
  'today',
  'yesterday',
  'seven',
  'month',
  'previous',
  'custom',
] as const;
export class ReportQuery {
  @ApiPropertyOptional({ enum: ['day', 'week'] })
  @IsOptional()
  @IsIn(['day', 'week'])
  grouping?: 'day' | 'week';
  @ApiPropertyOptional() @IsOptional() @IsUUID() doctorId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() serviceId?: string;

  @ApiProperty({ enum: views }) @IsIn(views) view!: (typeof views)[number];
  @ApiPropertyOptional({ enum: periods })
  @IsOptional()
  @IsIn(periods)
  period?: (typeof periods)[number];
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^20\d\d-\d\d-\d\d$/)
  from?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^20\d\d-\d\d-\d\d$/)
  to?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[1-9]\d{0,5}$/) page?: string;
}

export function range(q: ReportQuery, now: Date) {
  const period = q.period ?? (q.view === 'finance' ? 'month' : 'today');
  const local = new Date(+now + 7 * 3600000);
  const key = (d: Date) => d.toISOString().slice(0, 10);
  const month = (offset: number, day: number) =>
    key(
      new Date(
        Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + offset, day),
      ),
    );
  let from = key(local),
    to = from;
  if (period === 'custom') {
    if (!q.from || !q.to) throw new BadRequestException();
    from = q.from;
    to = q.to;
  } else if (q.from || q.to) throw new BadRequestException();
  if (period === 'yesterday') from = to = key(new Date(+local - 86400000));
  if (period === 'seven') from = key(new Date(+local - 6 * 86400000));
  if (period === 'month') {
    from = month(0, 1);
    to = month(1, 0);
  }
  if (period === 'previous') {
    from = month(-1, 1);
    to = month(0, 0);
  }
  const { day } = windows(from, to);
  const limit = Number(process.env.REPORT_MAX_DAYS ?? 366);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 366)
    throw new ServiceUnavailableException();
  if (+day.lt <= +day.gte || +day.lt - +day.gte > limit * 86400000)
    throw new BadRequestException();
  return { from, to, day };
}

@ApiTags('Reports')
@ApiBearerAuth()
@ApiParam({ name: 'clinicId' })
@Controller('clinics/:clinicId/reports')
@UseGuards(AuthGuard, ClinicGuard)
@RequireRoles('ADMIN', 'RECEPTIONIST', 'DOCTOR')
export class Reports {
  constructor(private database: Database) {}
  @Get()
  @ApiOkResponse({
    description:
      'Aggregate view by inclusive ICT dates. Monetary fields are decimal VND strings. Services, doctors and outstanding return 25 rows per page and more.',
  })
  read(@Req() req: { clinic: Context }, @Query() q: ReportQuery) {
    const c = req.clinic,
      view = q.view;
    if (!this.database.client) throw new ServiceUnavailableException();
    if (
      (q.doctorId && view !== 'doctors') ||
      (q.serviceId && view !== 'services')
    )
      throw new BadRequestException();
    if (
      q.page &&
      view !== 'services' &&
      view !== 'doctors' &&
      view !== 'outstanding'
    )
      throw new BadRequestException();
    return this.database.client.$transaction(
      async (tx) => {
        const member = await allowed(
          tx,
          c,
          view === 'personal'
            ? ['DOCTOR']
            : view === 'operations'
              ? ['ADMIN', 'RECEPTIONIST']
              : ['ADMIN'],
        );
        const [clock] = await tx.$queryRaw<
          { now: Date }[]
        >`SELECT transaction_timestamp() AS now`;
        const { from, to, day } = range(q, clock.now);
        const grouping = q.grouping ?? 'day';
        const filter = {
          clinic: c.clinicId,
          day,
          page: Number(q.page ?? 1),
          weekly: grouping === 'week',
          doctor: view === 'personal' ? member : q.doctorId,
          service: q.serviceId,
        };
        const project = async () => {
          switch (view) {
            case 'outstanding':
              return {
                ...(await balances(tx, c.clinicId)),
                ...(await debt(tx, c.clinicId, filter.page)),
              };
            case 'finance':
              return finance(tx, c.clinicId, day);
            case 'services':
              return {
                ...(await services(tx, filter)),
                trends: await trends(tx, filter, 'services'),
              };
            case 'doctors':
              return {
                ...(await doctors(tx, filter)),
                trends: await trends(tx, filter, 'doctors'),
                ...(q.doctorId
                  ? {
                      activity: await activity(
                        tx,
                        c.clinicId,
                        from,
                        to,
                        q.doctorId,
                      ),
                    }
                  : {}),
              };
            case 'personal':
              return {
                ...(await activity(tx, c.clinicId, from, to, member)),
                trends: await trends(tx, filter, 'personal'),
              };
            case 'management': {
              const staff = await doctors(tx, filter),
                usage = await services(tx, filter);
              return {
                operations: await activity(tx, c.clinicId, from, to),
                finance: await finance(tx, c.clinicId, day),
                doctors: staff.items.slice(0, 3),
                services: usage.items.slice(0, 3),
                trends: await trends(tx, filter, 'clinic'),
              };
            }
            case 'operations':
              return {
                ...(await activity(tx, c.clinicId, from, to)),
                trends: await trends(tx, filter, 'clinic'),
              };
          }
        };
        const result = await project();
        await tx.scheduleEvent.create({
          data: {
            ...c,
            entityId: c.clinicId,
            action: 'REPORT_READ',
            changedFields: [],
            requestId: randomUUID(),
            version: 1,
            detail: { view, from, to, page: q.page ?? '1' },
          },
        });
        return {
          view,
          from,
          to,
          period: q.period ?? (view === 'finance' ? 'month' : 'today'),
          startInclusive: day.gte,
          endExclusive: day.lt,
          timeZone: 'Asia/Ho_Chi_Minh',
          generatedAt: clock.now,
          grouping,
          ...result,
        };
      },
      { isolationLevel: 'RepeatableRead', timeout: 15000 },
    );
  }
}
@Module({ controllers: [Reports] })
export class ReportModule {
  static configure(auth: DynamicModule): DynamicModule {
    return { module: ReportModule, imports: [auth] };
  }
}
