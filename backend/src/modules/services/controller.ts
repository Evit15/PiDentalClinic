import {
  Controller,
  Module,
  Get,
  Post,
  Patch,
  Body,
  Query,
  Req,
  Param,
  ParseUUIDPipe,
  UseGuards,
  HttpCode,
  type DynamicModule,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiParam,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiProperty as Field,
  ApiOkResponse,
  ApiCreatedResponse,
} from '@nestjs/swagger';
import { AuthGuard } from '../auth/guard.js';
import { ClinicGuard, RequireRoles } from '../roles/controller.js';
import type { Context } from '../roles/service.js';
import { Page, Revision } from '../patients/dto.js';
import {
  CategoryFields,
  CategoryEdit,
  NewService,
  ServiceEdit,
  CatalogQuery,
  ServiceQuery,
  ServiceFields,
} from './dto.js';
import { CatalogService, editors, readers } from './service.js';
type Request = { clinic: Context };
class ServiceView extends ServiceFields {
  @Field() id!: string;
  @Field() version!: number;
  @Field() status!: string;
  @Field() categoryName!: string;
  @Field() serviceCode!: string;
}
class CategoryView extends CategoryFields {
  @Field() id!: string;
  @Field() version!: number;
  @Field() status!: string;
}
class PriceView {
  @Field({ type: String, nullable: true }) previousPrice!: string | null;
  @Field() newPrice!: string;
  @Field() changedAt!: Date;
  @Field() changedBy!: string;
  @Field() currency!: string;
}
class CatalogAudit {
  @Field() entityId!: string;
  @Field() actorId!: string;
  @Field() action!: string;
  @Field() occurredAt!: Date;
  @Field() requestId!: string;
  @Field({ type: [String] }) changedFields!: string[];
  @Field({ type: String, nullable: true }) previousPrice!: string | null;
  @Field({ type: String, nullable: true }) newPrice!: string | null;
}
class CatalogPage {
  @Field() page!: number;
  @Field() hasMore!: boolean;
}
class Services extends CatalogPage {
  @Field({ type: [ServiceView] }) items!: ServiceView[];
}
class Categories extends CatalogPage {
  @Field({ type: [CategoryView] }) items!: CategoryView[];
}
class Prices extends CatalogPage {
  @Field({ type: [PriceView] }) items!: PriceView[];
}
class Events extends CatalogPage {
  @Field({ type: [CatalogAudit] }) items!: CatalogAudit[];
}
@ApiTags('service catalog')
@ApiBearerAuth()
@ApiParam({ name: 'clinicId', type: String, format: 'uuid' })
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@ApiBadRequestResponse()
@ApiNotFoundResponse()
@ApiConflictResponse({
  description: 'Duplicate, stale version or blocked archive',
})
@Controller({ path: 'clinics/:clinicId', version: '1' })
@UseGuards(AuthGuard, ClinicGuard)
class CatalogController {
  constructor(private readonly service: CatalogService) {}
  @Get('service-categories')
  @RequireRoles(...readers)
  @ApiOperation({
    summary: 'List category · staff, archived entries require Admin or Doctor',
  })
  @ApiOkResponse({ type: Categories })
  listCategory(@Req() r: Request, @Query() d: CatalogQuery) {
    return this.service.list(r.clinic, 'SERVICE_CATEGORY', d);
  }
  @Post('service-categories')
  @RequireRoles(...editors)
  @ApiOperation({ summary: 'Create category · Admin or Doctor' })
  @ApiCreatedResponse({ type: CategoryView })
  createCategory(@Req() r: Request, @Body() d: CategoryFields) {
    return this.service.saveCategory(r.clinic, d);
  }
  @Get('service-categories/:id')
  @RequireRoles(...readers)
  @ApiOperation({
    summary:
      'Detail category · staff, archived entries require Admin or Doctor',
  })
  @ApiOkResponse({ type: CategoryView })
  detailCategory(@Req() r: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.detail(r.clinic, 'SERVICE_CATEGORY', id);
  }
  @Patch('service-categories/:id')
  @RequireRoles(...editors)
  @ApiOperation({ summary: 'Edit category · Admin or Doctor' })
  @ApiOkResponse({ type: CategoryView })
  editCategory(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() d: CategoryEdit,
  ) {
    return this.service.saveCategory(r.clinic, d, id);
  }
  @Post('service-categories/:id/archive')
  @RequireRoles('ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Archive category · Admin only' })
  @ApiOkResponse({ type: CategoryView })
  archiveCategory(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() d: Revision,
  ) {
    return this.service.status(
      r.clinic,
      'SERVICE_CATEGORY',
      id,
      d.version,
      'ARCHIVED',
    );
  }
  @Post('service-categories/:id/restore')
  @RequireRoles('ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore category · Admin only' })
  @ApiOkResponse({ type: CategoryView })
  restoreCategory(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() d: Revision,
  ) {
    return this.service.status(
      r.clinic,
      'SERVICE_CATEGORY',
      id,
      d.version,
      'ACTIVE',
    );
  }
  @Get('service-categories/:id/audit-logs')
  @RequireRoles('ADMIN')
  @ApiOperation({ summary: 'Audit category · Admin only' })
  @ApiOkResponse({ type: Events })
  auditCategory(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() d: Page,
  ) {
    return this.service.audit(r.clinic, 'SERVICE_CATEGORY', id, d);
  }
  @Get('services')
  @RequireRoles(...readers)
  @ApiOperation({
    summary: 'List service · staff, archived entries require Admin or Doctor',
  })
  @ApiOkResponse({ type: Services })
  listService(@Req() r: Request, @Query() d: ServiceQuery) {
    return this.service.list(r.clinic, 'SERVICE', d);
  }
  @Post('services')
  @RequireRoles(...editors)
  @ApiOperation({ summary: 'Create service · Admin or Doctor' })
  @ApiCreatedResponse({ type: ServiceView })
  createService(@Req() r: Request, @Body() d: NewService) {
    return this.service.saveService(r.clinic, d);
  }
  @Get('services/:id')
  @RequireRoles(...readers)
  @ApiOperation({
    summary: 'Detail service · staff, archived entries require Admin or Doctor',
  })
  @ApiOkResponse({ type: ServiceView })
  detailService(@Req() r: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.detail(r.clinic, 'SERVICE', id);
  }
  @Patch('services/:id')
  @RequireRoles(...editors)
  @ApiOperation({ summary: 'Edit service · Admin or Doctor' })
  @ApiOkResponse({ type: ServiceView })
  editService(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() d: ServiceEdit,
  ) {
    return this.service.saveService(r.clinic, d, id);
  }
  @Post('services/:id/archive')
  @RequireRoles('ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Archive service · Admin only' })
  @ApiOkResponse({ type: ServiceView })
  archiveService(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() d: Revision,
  ) {
    return this.service.status(r.clinic, 'SERVICE', id, d.version, 'ARCHIVED');
  }
  @Post('services/:id/restore')
  @RequireRoles('ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore service · Admin only' })
  @ApiOkResponse({ type: ServiceView })
  restoreService(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() d: Revision,
  ) {
    return this.service.status(r.clinic, 'SERVICE', id, d.version, 'ACTIVE');
  }
  @Get('services/:id/audit-logs')
  @RequireRoles('ADMIN')
  @ApiOperation({ summary: 'Audit service · Admin only' })
  @ApiOkResponse({ type: Events })
  auditService(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() d: Page,
  ) {
    return this.service.audit(r.clinic, 'SERVICE', id, d);
  }
  @Get('services/:id/price-history')
  @RequireRoles(...editors)
  @ApiOperation({ summary: 'Prices service · Admin or Doctor' })
  @ApiOkResponse({ type: Prices })
  pricesService(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() d: Page,
  ) {
    return this.service.prices(r.clinic, id, d);
  }
}
@Module({ controllers: [CatalogController], providers: [CatalogService] })
export class CatalogModule {
  static configure(auth: DynamicModule): DynamicModule {
    return { module: CatalogModule, imports: [auth] };
  }
}
