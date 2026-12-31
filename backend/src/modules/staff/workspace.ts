import {
  Body,
  Controller,
  Post,
  UseGuards,
  Injectable,
  type CanActivate,
  type ExecutionContext,
  ServiceUnavailableException,
  BadRequestException,
  Param,
  ParseUUIDPipe,
  createParamDecorator,
  Module,
} from '@nestjs/common';
import type { Request } from 'express';
import { Database } from '../../database/database.js';
import { browser, deny, load } from './session.js';
import { PatientService } from '../patients/service.js';
import { PatientAccessService } from '../patient-access/service.js';
import { CatalogService } from '../services/service.js';
import { RolesService, type Context } from '../roles/service.js';
import {
  Search as MemberSearch,
  Page as MemberPage,
  Add,
  Grant,
  Status,
} from '../roles/controller.js';
import {
  Fields,
  Registration,
  Edit,
  Search,
  Revision,
  Page,
} from '../patients/dto.js';
import {
  Filters,
  Approval,
  Withdrawal,
  Question,
  Rejection,
} from '../patient-access/dto.js';
import {
  CategoryFields,
  CategoryEdit,
  NewService,
  ServiceEdit,
  CatalogQuery,
  ServiceQuery,
} from '../services/dto.js';

type Scoped = Request & { home: Context; recent: boolean };
export const Clinic = createParamDecorator(
  (sensitive: unknown, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest<Scoped>();
    if (sensitive && !req.recent) return deny();
    return req.home;
  },
);

@Injectable()
export class HomeGuard implements CanActivate {
  constructor(private readonly database: Database) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Scoped>();
    const { id } = browser(req);
    if (
      req.headers.authorization !== undefined ||
      req.headers['x-clinic-id'] !== undefined ||
      Object.keys(req.query).length
    )
      throw new BadRequestException();
    const db = this.database.client;
    if (!db) throw new ServiceUnavailableException();
    req.home = await db.$transaction(async (tx) => {
      const { stage, c, recent } = await load(tx, id);
      if (stage !== 'active' || !c.userId || !c.activatedAt) return deny();
      req.recent = recent;
      const roles = c.owner?.memberships
        .find((m) => m.clinicId === c.clinicId)
        ?.assignments.map((a) => a.role)
        .filter((r) => ['ADMIN', 'RECEPTIONIST', 'DOCTOR'].includes(r));
      if (!roles?.length) return deny();
      return {
        actorId: c.userId,
        clinicId: c.clinicId,
      };
    });
    return true;
  }
}
@Controller({ path: 'staff/workspace', version: '1' })
@UseGuards(HomeGuard)
class WorkspaceController {
  constructor(
    private patients: PatientService,
    private access: PatientAccessService,
    private catalog: CatalogService,
    private members: RolesService,
  ) {}
  @Post('patients/list') patientsList(@Clinic() c: Context, @Body() b: Search) {
    return this.patients.list(c, b);
  }
  @Post('patients/create') patientsCreate(
    @Clinic() c: Context,
    @Body() b: Registration,
  ) {
    return this.patients.create(c, b);
  }
  @Post('patients/duplicates') patientsDuplicates(
    @Clinic() c: Context,
    @Body() b: Fields,
  ) {
    return this.patients.duplicates(c, b);
  }
  @Post('patients/:id/detail') patientsDetail(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.patients.get(c, id);
  }
  @Post('patients/:id/edit') patientsEdit(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Edit,
  ) {
    return this.patients.edit(c, id, b);
  }
  @Post('patients/:id/archive') patientsArchive(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Revision,
  ) {
    return this.patients.archive(c, id, b.version, true);
  }
  @Post('patients/:id/restore') patientsRestore(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Revision,
  ) {
    return this.patients.archive(c, id, b.version, false);
  }
  @Post('patients/:id/history') patientsHistory(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Page,
  ) {
    return this.patients.history(c, id, b);
  }
  @Post('access/list') accessList(@Clinic() c: Context, @Body() b: Filters) {
    return this.access.requests(c.actorId, b, c.clinicId);
  }
  @Post('access/:id/detail') accessDetail(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.access.requests(c.actorId, new Filters(), c.clinicId, id);
  }
  @Post('access/:id/events') accessEvents(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Page,
  ) {
    return this.access.history(c, id, b);
  }
  @Post('access/:id/grants') accessGrants(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Page,
  ) {
    return this.access.grants(c, id, b);
  }
  @Post('access/:id/revoke') accessRevoke(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Withdrawal,
  ) {
    return this.access.revoke(c.actorId, id, {
      clinicId: c.clinicId,
      reason: b.reason,
    });
  }
  @Post('access/:id/expire') accessExpire(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.access.decide(c.actorId, id, 'expire', c.clinicId);
  }
  @Post('access/:id/approve') accessApprove(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Approval,
  ) {
    return this.access.decide(c.actorId, id, b, c.clinicId);
  }
  @Post('access/:id/question') accessQuestion(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Question,
  ) {
    return this.access.decide(c.actorId, id, b, c.clinicId);
  }
  @Post('access/:id/reject') accessReject(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Rejection,
  ) {
    return this.access.decide(c.actorId, id, b, c.clinicId);
  }
  @Post('categories/list') categoriesList(
    @Clinic() c: Context,
    @Body() b: CatalogQuery,
  ) {
    return this.catalog.list(c, 'SERVICE_CATEGORY', b);
  }
  @Post('categories/create') categoriesCreate(
    @Clinic() c: Context,
    @Body() b: CategoryFields,
  ) {
    return this.catalog.saveCategory(c, b);
  }
  @Post('categories/:id/detail') categoriesDetail(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.catalog.detail(c, 'SERVICE_CATEGORY', id);
  }
  @Post('categories/:id/edit') categoriesEdit(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: CategoryEdit,
  ) {
    return this.catalog.saveCategory(c, b, id);
  }
  @Post('categories/:id/archive') categoriesArchive(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Revision,
  ) {
    return this.catalog.status(
      c,
      'SERVICE_CATEGORY',
      id,
      b.version,
      'ARCHIVED',
    );
  }
  @Post('categories/:id/restore') categoriesRestore(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Revision,
  ) {
    return this.catalog.status(c, 'SERVICE_CATEGORY', id, b.version, 'ACTIVE');
  }
  @Post('categories/:id/history') categoriesHistory(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Page,
  ) {
    return this.catalog.audit(c, 'SERVICE_CATEGORY', id, b);
  }
  @Post('services/list') servicesList(
    @Clinic() c: Context,
    @Body() b: ServiceQuery,
  ) {
    return this.catalog.list(c, 'SERVICE', b);
  }
  @Post('services/create') servicesCreate(
    @Clinic() c: Context,
    @Body() b: NewService,
  ) {
    return this.catalog.saveService(c, b);
  }
  @Post('services/:id/detail') servicesDetail(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.catalog.detail(c, 'SERVICE', id);
  }
  @Post('services/:id/edit') servicesEdit(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: ServiceEdit,
  ) {
    return this.catalog.saveService(c, b, id);
  }
  @Post('services/:id/archive') servicesArchive(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Revision,
  ) {
    return this.catalog.status(c, 'SERVICE', id, b.version, 'ARCHIVED');
  }
  @Post('services/:id/restore') servicesRestore(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Revision,
  ) {
    return this.catalog.status(c, 'SERVICE', id, b.version, 'ACTIVE');
  }
  @Post('services/:id/history') servicesHistory(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Page,
  ) {
    return this.catalog.audit(c, 'SERVICE', id, b);
  }
  @Post('services/:id/prices') servicesPrices(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Page,
  ) {
    return this.catalog.prices(c, id, b);
  }
  @Post('members/list') membersList(
    @Clinic() c: Context,
    @Body() b: MemberSearch,
  ) {
    return this.members.list(c, b.page, b.search);
  }
  @Post('members/history') membersHistory(
    @Clinic() c: Context,
    @Body() b: MemberPage,
  ) {
    return this.members.list(c, b.page, '', true);
  }
  @Post('members/add') membersAdd(
    @Clinic('recent') c: Context,
    @Body() b: Add,
  ) {
    return this.members.change(c, { userId: b.userId });
  }
  @Post('members/:id/detail') membersDetail(
    @Clinic() c: Context,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.members.detail(c, id);
  }
  @Post('members/:id/status') membersStatus(
    @Clinic('recent') c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Status,
  ) {
    return this.members.change(c, { memberId: id, status: b.status });
  }
  @Post('members/:id/grant') membersGrant(
    @Clinic('recent') c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Grant,
  ) {
    return this.members.change(c, { memberId: id, role: b.role, grant: true });
  }
  @Post('members/:id/revoke') membersRevoke(
    @Clinic('recent') c: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: Grant,
  ) {
    return this.members.change(c, { memberId: id, role: b.role, grant: false });
  }
}
@Module({
  controllers: [WorkspaceController],
  providers: [
    HomeGuard,
    PatientService,
    PatientAccessService,
    CatalogService,
    RolesService,
  ],
})
export class WorkspaceModule {}
