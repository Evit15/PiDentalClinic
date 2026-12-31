import {
  Controller,
  Module,
  Body,
  Post,
  Param,
  ParseUUIDPipe,
  NotFoundException,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { IsOptional, IsUUID } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Database } from '../../database/database.js';
import { Prisma } from '../../generated/prisma/client.js';
import { Clinic, HomeGuard } from './workspace.js';
import { Reports, ReportQuery } from '../reports/controller.js';
import { type Context, allowed } from '../roles/service.js';
import { content } from '../notifications/content.js';

class StaffCursor {
  @ApiPropertyOptional() @IsOptional() @IsUUID() before?: string;
}
type Notice = {
  id: string;
  createdAt: Date;
  readAt: Date | null;
  kind: string;
  resourceId: string;
  date: string | null;
};
// One persisted row may also belong to a personal recipient. Never mutate
// those rows, even after a grant was revoked or the assigned doctor changed.
function scoped(c: Context) {
  return Prisma.sql`SELECT n.id,n.kind,n.read_at "readAt",n.created_at "createdAt",
 coalesce(n.appointment_id,n.request_id,n.arrival_id) "resourceId",
 to_char(w.arrived_at AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD') date
 FROM notifications n LEFT JOIN walk_in_arrivals w ON w.clinic_id=n.clinic_id AND w.id=n.arrival_id
 WHERE n.clinic_id=${c.clinicId}::uuid AND n.user_id=${c.actorId}::uuid
 AND (SELECT bool_and(a.audience IN ('desk','doctor','reviewer'))
 FROM notice_audience(n.clinic_id,n.kind,coalesce(n.appointment_id,n.request_id,n.arrival_id)) a
 WHERE a.recipient=n.user_id)
 AND NOT EXISTS (SELECT FROM appointments p JOIN patient_grants g ON g.clinic_id=p.clinic_id AND g.patient_id=p.patient_id
 WHERE n.kind IN ('confirmed','moved','cancelled','reminder') AND p.id=n.appointment_id AND p.clinic_id=n.clinic_id AND g.user_id=n.user_id
 AND g.appointment_read AND g.granted_at<=n.created_at AND (g.revoked_at IS NULL OR g.revoked_at>=n.created_at))`;
}
@Controller({ path: 'staff/workspace', version: '1' })
@UseGuards(HomeGuard)
class Dashboard {
  constructor(private db: Database) {}
  @Post('reports') async report(@Clinic() c: Context, @Body() q: ReportQuery) {
    const data = await new Reports(this.db).read({ clinic: c }, q);
    return { ...data, clinicId: c.clinicId };
  }
  private async run<T>(
    c: Context,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    if (!this.db.client) throw new ServiceUnavailableException();
    return this.db.client.$transaction(
      async (tx) => {
        await allowed(tx, c, ['ADMIN', 'RECEPTIONIST', 'DOCTOR']);
        return fn(tx);
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  private async get(tx: Prisma.TransactionClient, c: Context, id: string) {
    const [row] = await tx.$queryRaw<
      Notice[]
    >`${scoped(c)} AND n.id=${id}::uuid`;
    if (!row) throw new NotFoundException();
    return row;
  }
  private async count(tx: Prisma.TransactionClient, c: Context) {
    const [r] = await tx.$queryRaw<
      { unread: number }[]
    >`SELECT count(*)::int unread FROM (${scoped(c)} AND n.read_at IS NULL) inbox`;
    return r;
  }
  @Post('inbox/list') list(@Clinic() c: Context, @Body() q: StaffCursor) {
    return this.run(c, async (tx) => {
      const cursor = q.before ? await this.get(tx, c, q.before) : null;
      const rows = await tx.$queryRaw<
        Notice[]
      >`${scoped(c)} ${cursor ? Prisma.sql`AND (n.created_at,n.id)<(${cursor.createdAt},${cursor.id}::uuid)` : Prisma.empty}
 ORDER BY n.created_at DESC,n.id DESC LIMIT 21`;
      return {
        ...(await this.count(tx, c)),
        items: rows
          .slice(0, 20)
          .map(({ id, kind, createdAt, readAt }) => ({
            id,
            kind,
            createdAt,
            readAt,
            ...content(kind),
          })),
        next: rows.length > 20 ? rows[19].id : null,
      };
    });
  }
  @Post('inbox/unread') unread(@Clinic() c: Context) {
    return this.run(c, (tx) => this.count(tx, c));
  }
  @Post('inbox/read-all') all(@Clinic() c: Context) {
    return this.run(c, async (tx) => {
      const changed = await tx.$executeRaw(
        Prisma.sql`WITH inbox AS (${scoped(c)} AND n.read_at IS NULL) UPDATE notifications SET read_at=transaction_timestamp() WHERE id IN (SELECT id FROM inbox) AND read_at IS NULL`,
      );
      return { changed };
    });
  }
  @Post('inbox/:id/read') read(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.run(c, async (tx) => {
      await this.get(tx, c, id);
      return tx.notification.updateMany({
        where: { id, userId: c.actorId, clinicId: c.clinicId, readAt: null },
        data: { readAt: new Date() },
      });
    });
  }
  @Post('inbox/:id/destination') destination(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.run(c, async (tx) => {
      const { kind, resourceId, date } = await this.get(tx, c, id);
      return { kind, resourceId, date };
    });
  }
}
@Module({ controllers: [Dashboard], providers: [HomeGuard] })
export class DashboardModule {}
