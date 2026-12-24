import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { IsIn, IsOptional, IsUUID, Matches } from 'class-validator';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { MONEY_PATTERN } from '../common/money';
import type { EntrySettingsResponse } from './entry-settings';
import { EntrySettingsService } from './entry-settings.service';

export const DEBT_ENTRY_MODES = ['BLOCK', 'WARN', 'IGNORE'] as const;

export class EntrySettingsQueryDto {
  @IsUUID() branchId!: string;
}

export class UpdateEntrySettingsDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsIn(DEBT_ENTRY_MODES) debtMode?: (typeof DEBT_ENTRY_MODES)[number];
  // An amount in the branch currency, like "500.00": the member may owe up to this before the rule applies.
  @IsOptional() @Matches(MONEY_PATTERN, { message: 'debtAllowance looks like 500.00' }) debtAllowance?: string;
}

// SET-DEBT-06: the door's rule for members who owe money, per branch. membership.policy.manage is MIXED, so the
// routes are 'mixed'; the service only ever acts in one branch and checks that branch is in the caller's scope.
@Controller('entry-settings')
export class EntrySettingsController {
  constructor(private readonly settings: EntrySettingsService) {}

  @Get()
  @RequirePermission('membership.policy.manage', { scope: 'mixed' })
  get(@CurrentStaff() actor: StaffContext, @Query() q: EntrySettingsQueryDto): Promise<EntrySettingsResponse> {
    return this.settings.get(actor, q.branchId);
  }

  @Put()
  @RequirePermission('membership.policy.manage', { scope: 'mixed' })
  update(@CurrentStaff() actor: StaffContext, @Body() dto: UpdateEntrySettingsDto): Promise<EntrySettingsResponse> {
    return this.settings.update(actor, dto);
  }
}
