import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import {
  BranchQueryDto, CreateServiceCategoryDto, CreateServiceDto, RecordServiceUseDto, ReverseServiceUseDto, ServicesQueryDto, SetPlanServicesDto,
  SetServiceBranchPriceDto, UpdateServiceCategoryDto, UpdateServiceDto, UpdateServiceSettingsDto,
} from './services.dto';
import { ServiceUsesService, type MemberServiceBalancesResponse, type ServiceUseResponse } from './service-uses.service';
import { ServicesService, type PlanServicesResponse, type ServiceCategoryResponse, type ServiceResponse, type ServiceSettingsResponse, type ServicesSummaryResponse } from './services.service';

// SRV-01: services, their categories and settings, services included in packages, and their use at the desk.

@Controller('service-settings')
export class ServiceSettingsController {
  constructor(private readonly services: ServicesService) {}

  // Every staff screen reads the switch and the form layout to know what to show.
  @Get()
  get(): Promise<ServiceSettingsResponse> { return this.services.settings(); }

  @Put() @RequirePermission('service.settings.manage', { scope: 'org' })
  update(@CurrentStaff() actor: StaffContext, @Body() dto: UpdateServiceSettingsDto): Promise<ServiceSettingsResponse> {
    return this.services.updateSettings(actor, dto);
  }
}

@Controller('service-categories')
export class ServiceCategoriesController {
  constructor(private readonly services: ServicesService) {}

  @Get() @RequirePermission('service.read', { scope: 'branch' })
  list(@Query('includeInactive') includeInactive?: string): Promise<ServiceCategoryResponse[]> {
    return this.services.listCategories(includeInactive === 'true');
  }

  // Categories are the same for every branch: service.manage for all branches (the owner by default).
  @Post() @RequirePermission('service.manage', { scope: 'mixed' })
  create(@CurrentStaff() actor: StaffContext, @Body() dto: CreateServiceCategoryDto): Promise<ServiceCategoryResponse> {
    return this.services.createCategory(actor, dto);
  }

  @Patch(':id') @RequirePermission('service.manage', { scope: 'mixed' })
  update(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateServiceCategoryDto): Promise<ServiceCategoryResponse> {
    return this.services.updateCategory(actor, id, dto);
  }
}

@Controller('services')
export class ServicesController {
  constructor(private readonly services: ServicesService) {}

  // A branch's services: its own and those for every branch.
  @Get() @RequirePermission('service.read', { scope: 'branch' })
  list(@CurrentStaff() actor: StaffContext, @Query() q: ServicesQueryDto): Promise<ServiceResponse[]> {
    return this.services.list(actor, q);
  }

  // The dashboard card and the quick actions.
  @Get('summary') @RequirePermission('service.read', { scope: 'branch' })
  summary(@CurrentStaff() actor: StaffContext, @Query() q: BranchQueryDto): Promise<ServicesSummaryResponse> {
    return this.services.summary(actor, q.branchId);
  }

  @Get(':id') @RequirePermission('service.read', { scope: 'branch' })
  get(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Query('branchId') branchId?: string): Promise<ServiceResponse> {
    return this.services.get(actor, id, branchId);
  }

  @Post() @RequirePermission('service.manage', { scope: 'mixed' })
  create(@CurrentStaff() actor: StaffContext, @Body() dto: CreateServiceDto): Promise<ServiceResponse> {
    return this.services.create(actor, dto);
  }

  @Patch(':id') @RequirePermission('service.manage', { scope: 'mixed' })
  update(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateServiceDto): Promise<ServiceResponse> {
    return this.services.update(actor, id, dto);
  }

  // The price of a service for every branch at one branch, in that branch's currency (owner only).
  @Put(':id/branch-prices/:branchId') @RequirePermission('service.manage', { scope: 'mixed' })
  setBranchPrice(
    @CurrentStaff() actor: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: SetServiceBranchPriceDto,
  ): Promise<ServiceResponse> {
    return this.services.setBranchPrice(actor, id, branchId, dto.price);
  }

  @Delete(':id/branch-prices/:branchId') @RequirePermission('service.manage', { scope: 'mixed' }) @HttpCode(HttpStatus.NO_CONTENT)
  async removeBranchPrice(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Param('branchId', ParseUUIDPipe) branchId: string): Promise<void> {
    await this.services.removeBranchPrice(actor, id, branchId);
  }
}

@Controller('plans')
export class PlanServicesController {
  constructor(private readonly services: ServicesService) {}

  // Shown wherever the package is (any staff account, like the package list).
  @Get(':id/services')
  list(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<PlanServicesResponse> {
    return this.services.planServices(actor, id);
  }

  @Put(':id/services') @RequirePermission('plan.manage', { scope: 'mixed' })
  set(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetPlanServicesDto): Promise<PlanServicesResponse> {
    return this.services.setPlanServices(actor, id, dto);
  }
}

@Controller()
export class ServiceUsesController {
  constructor(private readonly uses: ServiceUsesService) {}

  @Get('members/:id/service-balances') @RequirePermission('service.read', { scope: 'branch' })
  balances(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Query() q: BranchQueryDto): Promise<MemberServiceBalancesResponse> {
    return this.uses.memberBalances(actor, id, q.branchId);
  }

  @Post('subscriptions/:id/service-uses') @Idempotent() @RequirePermission('service.redeem', { scope: 'branch' })
  record(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RecordServiceUseDto): Promise<ServiceUseResponse & { remaining: number }> {
    return this.uses.record(actor, id, dto);
  }

  @Post('service-uses/:id/reverse') @HttpCode(HttpStatus.OK) @RequirePermission('service.reverse', { scope: 'branch' })
  reverse(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReverseServiceUseDto): Promise<ServiceUseResponse & { remaining: number }> {
    return this.uses.reverse(actor, id, dto);
  }
}
