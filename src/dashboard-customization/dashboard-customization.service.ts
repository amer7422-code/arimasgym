import { ForbiddenException, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { StaffContext } from '../auth/staff-scope';
import type { StaffRole } from '@prisma/client';
import type { SetDashboardCustomizationAccessDto } from './dashboard-customization.dto';

const ROLES: StaffRole[] = ['OWNER', 'BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'TRAINER', 'KIOSK'];

@Injectable()
export class DashboardCustomizationService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async getAccess(staff: StaffContext): Promise<{ enabled: boolean; source: 'USER' | 'ROLE' | 'DEFAULT' }> {
    const personal = await this.prisma.dashboardCustomizationAccessSetting.findUnique({
      where: { subjectType_subjectKey: { subjectType: 'USER', subjectKey: staff.userId } },
      select: { enabled: true },
    });
    if (personal) return { enabled: personal.enabled, source: 'USER' };

    const roleSettings = await this.prisma.dashboardCustomizationAccessSetting.findMany({
      where: { subjectType: 'ROLE', subjectKey: { in: staff.roles } },
      select: { enabled: true },
    });
    return roleSettings.some((setting) => setting.enabled)
      ? { enabled: true, source: 'ROLE' }
      : { enabled: false, source: roleSettings.length ? 'ROLE' : 'DEFAULT' };
  }

  async getSettings(staff: StaffContext) {
    this.assertOwner(staff);
    const rows = await this.prisma.dashboardCustomizationAccessSetting.findMany({
      orderBy: [{ subjectType: 'asc' }, { subjectKey: 'asc' }],
      select: { subjectType: true, subjectKey: true, enabled: true, updatedAt: true },
    });
    return {
      roles: ROLES.map((role) => ({
        role,
        enabled: rows.find((row) => row.subjectType === 'ROLE' && row.subjectKey === role)?.enabled ?? false,
      })),
      staffOverrides: rows.filter((row) => row.subjectType === 'USER').map((row) => ({
        userId: row.subjectKey,
        enabled: row.enabled,
        updatedAt: row.updatedAt.toISOString(),
      })),
    };
  }

  async setSetting(staff: StaffContext, dto: SetDashboardCustomizationAccessDto) {
    this.assertOwner(staff);
    const key = dto.subjectKey.trim();
    if (dto.subjectType === 'ROLE' && !ROLES.includes(key as StaffRole)) {
      throw new BadRequestException('Unknown staff role');
    }
    if (dto.subjectType === 'USER') {
      if (!/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(key)) throw new BadRequestException('Invalid staff user id');
      const user = await this.prisma.user.findUnique({ where: { id: key }, select: { id: true, fullName: true, phone: true } });
      if (!user) throw new NotFoundException('Staff member not found');
      const hasAssignments = await this.prisma.staffAssignment.count({ where: { userId: key } });
      if (!hasAssignments) throw new NotFoundException('Staff member not found');
    }
    return this.prisma.$transaction(async (tx) => {
      const saved = await tx.dashboardCustomizationAccessSetting.upsert({
        where: { subjectType_subjectKey: { subjectType: dto.subjectType, subjectKey: key } },
        create: { subjectType: dto.subjectType, subjectKey: key, enabled: dto.enabled, updatedById: staff.userId },
        update: { enabled: dto.enabled, updatedById: staff.userId },
        select: { subjectType: true, subjectKey: true, enabled: true },
      });
      await this.audit.record({
        action: 'DASHBOARD_CUSTOMIZATION_ACCESS_UPDATED',
        entity: 'dashboard_customization_access',
        entityId: saved.subjectKey,
        data: { subjectType: saved.subjectType, subjectKey: saved.subjectKey, enabled: saved.enabled },
      }, tx);
      return saved;
    });
  }

  async deleteSetting(staff: StaffContext, subjectType: 'ROLE' | 'USER', subjectKey: string) {
    this.assertOwner(staff);
    if (subjectType !== 'ROLE' && subjectType !== 'USER') throw new BadRequestException('Unknown subject type');
    const key = subjectKey.trim();
    if (subjectType === 'ROLE' && !ROLES.includes(key as StaffRole)) throw new BadRequestException('Unknown staff role');
    if (subjectType === 'USER' && !/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(key)) throw new BadRequestException('Invalid staff user id');
    await this.prisma.$transaction(async (tx) => {
      const deleted = await tx.dashboardCustomizationAccessSetting.deleteMany({
        where: { subjectType, subjectKey: key },
      });
      if (deleted.count) {
        await this.audit.record({
          action: 'DASHBOARD_CUSTOMIZATION_ACCESS_RESET',
          entity: 'dashboard_customization_access',
          entityId: key,
          data: { subjectType, subjectKey: key },
        }, tx);
      }
    });
    return { ok: true };
  }

  private assertOwner(staff: StaffContext): void {
    if (!staff.roles.includes('OWNER')) throw new ForbiddenException('Only the owner can manage dashboard customization access');
  }
}
