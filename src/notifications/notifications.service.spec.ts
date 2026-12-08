import { NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { StaffContext } from '../auth/staff-scope';

function staff(scope: StaffContext['branchScope']): StaffContext {
  return { userId: 'user-1', roles: ['BRANCH_MANAGER'], permissions: new Set(), branchScope: scope, grants: [] };
}

describe('NotificationsService authorization boundaries', () => {
  it('binds staff list to authenticated user, STAFF audience, and current branch scope', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);
    const prisma = {
      notificationRecipient: { findMany, count },
      $transaction: jest.fn().mockResolvedValue([[], 0]),
    } as unknown as PrismaService;
    const service = new NotificationsService(prisma);
    await service.listStaff(staff({ kind: 'some', branchIds: ['branch-a'] }), { page: 2, pageSize: 10, unreadOnly: true });
    const where = findMany.mock.calls[0][0].where;
    expect(where).toEqual(expect.objectContaining({
      userId: 'user-1',
      audience: 'STAFF',
      archivedAt: null,
      readAt: null,
      OR: [{ branchId: null }, { branchId: { in: ['branch-a'] } }],
    }));
    expect(findMany.mock.calls[0][0]).toEqual(expect.objectContaining({ skip: 10, take: 10 }));
  });

  it('does not add a client-controlled branch predicate for an all-branch staff scope', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      notificationRecipient: { findMany: findMany, count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn().mockResolvedValue([[], 0]),
    } as unknown as PrismaService;
    await new NotificationsService(prisma).listStaff(staff({ kind: 'all' }), {});
    const where = findMany.mock.calls[0][0].where;
    expect(where.userId).toBe('user-1');
    expect(where.audience).toBe('STAFF');
    expect(where.OR).toBeUndefined();
  });

  it('resolves member recipient ownership from the authenticated member record', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const memberFind = jest.fn().mockResolvedValue({ userId: 'member-user', status: 'ACTIVE' });
    const prisma = {
      member: { findUnique: memberFind },
      notificationRecipient: { findMany, count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn().mockResolvedValue([[], 0]),
    } as unknown as PrismaService;
    await new NotificationsService(prisma).listMember('member-id', {});
    expect(memberFind).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'member-id' } }));
    expect(findMany.mock.calls[0][0].where).toEqual(expect.objectContaining({
      userId: 'member-user', audience: 'MEMBER', archivedAt: null,
    }));
  });

  it('rejects a member without an active linked user', async () => {
    const prisma = {
      member: { findUnique: jest.fn().mockResolvedValue({ userId: null, status: 'ACTIVE' }) },
    } as unknown as PrismaService;
    await expect(new NotificationsService(prisma).unreadMember('member-id')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('scopes staff mutations by recipient id, authenticated user, audience and branch', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = { notificationRecipient: { updateMany } } as unknown as PrismaService;
    await new NotificationsService(prisma).markStaff(staff({ kind: 'some', branchIds: ['branch-a'] }), 'recipient-id', 'read');
    expect(updateMany.mock.calls[0][0].where).toEqual({
      id: 'recipient-id', userId: 'user-1', audience: 'STAFF',
      OR: [{ branchId: null }, { branchId: { in: ['branch-a'] } }],
    });
    expect(updateMany.mock.calls[0][0].data.readAt).toBeInstanceOf(Date);
  });

  it('returns not-found for a recipient outside the authenticated audience', async () => {
    const prisma = { notificationRecipient: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) } } as unknown as PrismaService;
    await expect(new NotificationsService(prisma).markStaff(staff({ kind: 'all' }), 'other-recipient', 'archive'))
      .rejects.toBeInstanceOf(NotFoundException);
  });
});
