import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { ContractListQueryDto, CreateEmployeeContractDto, ContractVersionInputDto, TerminateEmployeeContractDto, UpdateEmployeeContractVersionDto } from './contracts.dto';
import { EmployeeContractsService } from './contracts.service';

@Controller('hr/contracts')
export class EmployeeContractsController {
  constructor(private readonly contracts: EmployeeContractsService) {}

  @Get()
  @RequirePermission('hr.contracts.read', { scope: 'org' })
  list(@CurrentStaff() actor: StaffContext, @Query() query: ContractListQueryDto) {
    return this.contracts.list(actor, query.status);
  }

  @Get(':id')
  @RequirePermission('hr.contracts.read', { scope: 'org' })
  get(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.contracts.get(actor, id);
  }

  @Get(':id/history')
  @RequirePermission('hr.contracts.read', { scope: 'org' })
  history(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.contracts.history(actor, id);
  }

  @Post()
  @RequirePermission('hr.contracts.create', { scope: 'org' })
  create(@CurrentStaff() actor: StaffContext, @Body() dto: CreateEmployeeContractDto) {
    return this.contracts.create(actor, dto);
  }

  @Post(':id/versions')
  @RequirePermission('hr.contracts.update', { scope: 'org' })
  createVersion(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ContractVersionInputDto) {
    return this.contracts.createVersion(actor, id, dto);
  }

  @Patch(':id/versions/:versionId')
  @RequirePermission('hr.contracts.update', { scope: 'org' })
  updateDraftVersion(
    @CurrentStaff() actor: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @Body() dto: UpdateEmployeeContractVersionDto,
  ) {
    return this.contracts.updateDraftVersion(actor, id, versionId, dto);
  }

  @Post(':id/versions/:versionId/submit')
  @RequirePermission('hr.contracts.submit', { scope: 'org' })
  submit(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string) {
    return this.contracts.submit(actor, id, versionId);
  }

  @Post(':id/versions/:versionId/approve')
  @RequirePermission('hr.contracts.approve', { scope: 'org' })
  approve(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string) {
    return this.contracts.approve(actor, id, versionId);
  }

  @Post(':id/terminate')
  @RequirePermission('hr.contracts.terminate', { scope: 'org' })
  terminate(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TerminateEmployeeContractDto) {
    return this.contracts.terminate(actor, id, dto);
  }
}
