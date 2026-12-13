import { ForbiddenException } from '@nestjs/common';
import { DashboardCustomizationService } from './dashboard-customization.service';
import type { StaffContext } from '../auth/staff-scope';
import type { PrismaService } from '../prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';

describe('DashboardCustomizationService', () => {
  const owner = { userId: 'owner-1', roles: ['OWNER'] } as unknown as StaffContext;
  const receptionist = { userId: 'staff-1', roles: ['RECEPTIONIST'] } as unknown as StaffContext;
  const prisma = {
    $transaction: jest.fn(),
    dashboardCustomizationAccessSetting: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
    },
    user: { findUnique: jest.fn() },
    staffAssignment: { count: jest.fn() },
  };
  const audit = { record: jest.fn() };
  let service: DashboardCustomizationService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((callback: (tx: unknown) => Promise<unknown>) => callback(prisma));
    service = new DashboardCustomizationService(prisma as unknown as PrismaService, audit as unknown as AuditService);
  });

  it('denies customization by default when no employee or role setting exists', async () => {
    prisma.dashboardCustomizationAccessSetting.findUnique.mockResolvedValue(null);
    prisma.dashboardCustomizationAccessSetting.findMany.mockResolvedValue([]);
    await expect(service.getAccess(receptionist)).resolves.toEqual({ enabled: false, source: 'DEFAULT' });
  });

  it('allows customization when any assigned role is enabled', async () => {
    prisma.dashboardCustomizationAccessSetting.findUnique.mockResolvedValue(null);
    prisma.dashboardCustomizationAccessSetting.findMany.mockResolvedValue([{ enabled: true }]);
    await expect(service.getAccess(receptionist)).resolves.toEqual({ enabled: true, source: 'ROLE' });
  });

  it('lets an employee override the role setting in either direction', async () => {
    prisma.dashboardCustomizationAccessSetting.findUnique.mockResolvedValue({ enabled: false });
    await expect(service.getAccess(receptionist)).resolves.toEqual({ enabled: false, source: 'USER' });
  });

  it('restricts role and employee settings management to OWNER', async () => {
    await expect(service.getSettings(receptionist)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.setSetting(receptionist, { subjectType: 'ROLE', subjectKey: 'RECEPTIONIST', enabled: true })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('writes role access settings and records an audit event', async () => {
    prisma.dashboardCustomizationAccessSetting.upsert.mockResolvedValue({ subjectType: 'ROLE', subjectKey: 'RECEPTIONIST', enabled: true });
    await expect(service.setSetting(owner, { subjectType: 'ROLE', subjectKey: 'RECEPTIONIST', enabled: true }))
      .resolves.toEqual({ subjectType: 'ROLE', subjectKey: 'RECEPTIONIST', enabled: true });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
      action: 'DASHBOARD_CUSTOMIZATION_ACCESS_UPDATED',
      data: { subjectType: 'ROLE', subjectKey: 'RECEPTIONIST', enabled: true },
    }), prisma);
  });
});
