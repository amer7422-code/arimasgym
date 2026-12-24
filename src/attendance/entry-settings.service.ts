import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, type StaffContext } from '../auth/staff-scope';
import { toMoney } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import { loadEntrySettings, toEntrySettingsResponse, type EntrySettingsResponse } from './entry-settings';
import type { UpdateEntrySettingsDto } from './entry-settings.controller';

// SET-DEBT-06: Settings → Reception and sales → Entry rule for members who owe money. Per branch, because the
// allowance is an amount in the branch's own currency. Read and written by holders of membership.policy.manage in
// that branch; the door reads it on every check-in (AttendanceService.checkIn).
@Injectable()
export class EntrySettingsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async get(actor: StaffContext, branchId: string): Promise<EntrySettingsResponse> {
    assertBranch(actor, branchId);
    const branch = await this.branch(this.prisma, branchId);
    return toEntrySettingsResponse(branch.id, branch.currency, await loadEntrySettings(this.prisma, branch.id));
  }

  async update(actor: StaffContext, dto: UpdateEntrySettingsDto): Promise<EntrySettingsResponse> {
    assertBranch(actor, dto.branchId);
    return this.prisma.$transaction(async (tx) => {
      const branch = await this.branch(tx, dto.branchId);
      const before = toEntrySettingsResponse(branch.id, branch.currency, await loadEntrySettings(tx, branch.id));
      const data = {
        ...(dto.debtMode !== undefined ? { debtMode: dto.debtMode } : {}),
        ...(dto.debtAllowance !== undefined ? { debtAllowance: toMoney(dto.debtAllowance) } : {}),
        updatedById: actor.userId,
      };
      await tx.memberEntrySettings.upsert({ where: { branchId: branch.id }, create: { branchId: branch.id, ...data }, update: data });
      const after = toEntrySettingsResponse(branch.id, branch.currency, await loadEntrySettings(tx, branch.id));
      await this.audit.record({
        action: 'MEMBER_ENTRY_SETTINGS_UPDATED', entity: 'branch', entityId: branch.id, branchId: branch.id,
        data: {
          before: { debtMode: before.debtMode, debtAllowance: before.debtAllowance },
          after: { debtMode: after.debtMode, debtAllowance: after.debtAllowance },
          currency: branch.currency,
        },
      }, tx);
      return after;
    });
  }

  private async branch(db: Pick<Prisma.TransactionClient, 'branch'>, branchId: string): Promise<{ id: string; currency: string }> {
    const branch = await db.branch.findUnique({ where: { id: branchId }, select: { id: true, currency: true } });
    if (!branch) throw new NotFoundException('Branch not found');
    return branch;
  }
}
