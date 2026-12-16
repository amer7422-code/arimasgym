import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { CounterCustomizationService } from './counter-customization.service';
import type { StaffContext } from '../auth/staff-scope';
import type { PrismaService } from '../prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import type { DashboardCustomizationService } from './dashboard-customization.service';

describe('CounterCustomizationService', () => {
  const owner = { userId: 'owner-1', roles: ['OWNER'] } as unknown as StaffContext;
  const receptionist = { userId: 'staff-1', roles: ['RECEPTIONIST'] } as unknown as StaffContext;
  const prisma = {
    $transaction: jest.fn(),
    counterCustomizationPreference: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
  };
  const audit = { record: jest.fn() };
  const dashboard = { getAccess: jest.fn() };
  let service: CounterCustomizationService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((callback: (tx: unknown) => Promise<unknown>) => callback(prisma));
    dashboard.getAccess.mockResolvedValue({ enabled: false, source: 'DEFAULT' });
    service = new CounterCustomizationService(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService,
      dashboard as unknown as DashboardCustomizationService,
    );
  });

  it('returns isolated defaults for a page when the user has no saved preferences', async () => {
    prisma.counterCustomizationPreference.findUnique.mockResolvedValue(null);
    await expect(service.get(receptionist, 'subscriptions')).resolves.toMatchObject({
      page: 'subscriptions',
      canCustomize: false,
      settings: { cards: expect.arrayContaining([
        expect.objectContaining({ key: 'active', visible: true }),
        expect.objectContaining({ key: 'expired', visible: true }),
      ]) },
    });
    expect(prisma.counterCustomizationPreference.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId_page: { userId: 'staff-1', page: 'subscriptions' } },
    }));
  });

  it('allows OWNER to save their own validated preferences and audits the change', async () => {
    const settings = { cards: [{ key: 'active', visible: true, color: 'blue', size: 'lg', sortOrder: 0, label: 'Current' }] };
    prisma.counterCustomizationPreference.upsert.mockResolvedValue({ settings, updatedAt: new Date('2026-12-16T00:00:00Z') });
    await expect(service.save(owner, { page: 'subscriptions', settings })).resolves.toMatchObject({
      page: 'subscriptions', canCustomize: true, settings,
    });
    expect(prisma.counterCustomizationPreference.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId_page: { userId: 'owner-1', page: 'subscriptions' } },
    }));
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
      action: 'COUNTER_CUSTOMIZATION_UPDATED',
      entityId: 'owner-1',
      data: { page: 'subscriptions', keys: ['active'] },
    }), prisma);
  });

  it('requires the existing customization access gate for non-owners', async () => {
    dashboard.getAccess.mockResolvedValue({ enabled: false, source: 'DEFAULT' });
    await expect(service.save(receptionist, {
      page: 'packages',
      settings: { cards: [{ key: 'total', visible: true, color: 'slate', size: 'md', sortOrder: 0 }] },
    })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects unknown or duplicate counter keys', async () => {
    dashboard.getAccess.mockResolvedValue({ enabled: true, source: 'ROLE' });
    await expect(service.save(receptionist, {
      page: 'subscriptions',
      settings: { cards: [{ key: 'ledgerBalance', visible: true, color: 'slate', size: 'md', sortOrder: 0 }] },
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('does not allow one user to overwrite another user preference', async () => {
    dashboard.getAccess.mockResolvedValue({ enabled: true, source: 'ROLE' });
    prisma.counterCustomizationPreference.upsert.mockResolvedValue({
      settings: { cards: [] }, updatedAt: new Date('2026-12-16T00:00:00Z'),
    });
    await service.save(receptionist, {
      page: 'packages',
      settings: { cards: [{ key: 'total', visible: false, color: 'rose', size: 'sm', sortOrder: 0 }] },
    });
    expect(prisma.counterCustomizationPreference.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId_page: { userId: 'staff-1', page: 'packages' } },
    }));
  });
});
