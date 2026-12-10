import { BadRequestException, NotFoundException } from '@nestjs/common';
import { MemberNotificationsService } from './member-notifications.service';
import type { PrismaService } from '../prisma/prisma.service';

const memberId = '00000000-0000-4000-8000-000000000001';
const notificationId = '00000000-0000-4000-8000-000000000002';
const createdAt = new Date('2026-12-10T10:00:00.000Z');

function setup() {
  const prisma = {
    memberNotification: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(3),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findFirst: jest.fn().mockResolvedValue({
        id: notificationId, category: 'MEMBERSHIP', contentKey: 'membership.subscription.sold',
        createdAt, readAt: new Date('2026-12-10T10:01:00.000Z'),
      }),
    },
  };
  return { prisma, service: new MemberNotificationsService(prisma as unknown as PrismaService) };
}

describe('MemberNotificationsService', () => {
  it('scopes list queries to the authenticated member and uses stable descending order', async () => {
    const { prisma, service } = setup();
    await service.list(memberId);
    expect(prisma.memberNotification.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { memberId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 21,
    }));
  });

  it('uses an opaque stable cursor without weakening member scoping', async () => {
    const { prisma, service } = setup();
    prisma.memberNotification.findMany
      .mockResolvedValueOnce([
        { id: notificationId, category: 'MEMBERSHIP', contentKey: 'membership.subscription.sold', createdAt, readAt: null },
        { id: '00000000-0000-4000-8000-000000000003', category: 'MEMBERSHIP', contentKey: 'membership.subscription.sold', createdAt: new Date(createdAt.getTime() - 1), readAt: null },
      ])
      .mockResolvedValueOnce([]);
    const first = await service.list(memberId, undefined, '1');
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).toBeTruthy();
    await service.list(memberId, first.nextCursor!, '1');
    expect(prisma.memberNotification.findFirst).toHaveBeenCalledWith({
      where: { id: notificationId, memberId },
      select: { id: true },
    });
    expect(prisma.memberNotification.findMany.mock.calls[1][0]).toEqual(expect.objectContaining({
      where: { memberId },
      cursor: { id: notificationId },
      skip: 1,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 2,
    }));
  });

  it('rejects a cursor anchor that is not owned by the authenticated member', async () => {
    const { prisma, service } = setup();
    const cursor = Buffer.from(JSON.stringify({ v: 1, id: notificationId })).toString('base64url');
    prisma.memberNotification.findFirst.mockResolvedValue(null);
    await expect(service.list(memberId, cursor, '1')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.memberNotification.findMany).not.toHaveBeenCalled();
  });

  it('rejects malformed cursors and out-of-range page sizes', async () => {
    const { service } = setup();
    await expect(service.list(memberId, 'not-a-cursor')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.list(memberId, undefined, '51')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.list(memberId, undefined, '1.5')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('counts only unread notifications belonging to the authenticated member', async () => {
    const { prisma, service } = setup();
    await expect(service.unreadCount(memberId)).resolves.toEqual({ count: 3 });
    expect(prisma.memberNotification.count).toHaveBeenCalledWith({ where: { memberId, readAt: null } });
  });

  it('marks one notification read using both notification and member identifiers', async () => {
    const { prisma, service } = setup();
    await service.markRead(memberId, notificationId);
    expect(prisma.memberNotification.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: notificationId, memberId, readAt: null },
      data: { readAt: expect.any(Date) },
    }));
    expect(prisma.memberNotification.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: notificationId, memberId },
    }));
  });

  it('does not reveal a notification owned by another member', async () => {
    const { prisma, service } = setup();
    prisma.memberNotification.findFirst.mockResolvedValue(null);
    await expect(service.markRead(memberId, notificationId)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('read-all changes only unread rows owned by the authenticated member', async () => {
    const { prisma, service } = setup();
    await expect(service.markAllRead(memberId)).resolves.toEqual({ updated: 1 });
    expect(prisma.memberNotification.updateMany).toHaveBeenCalledWith({
      where: { memberId, readAt: null },
      data: { readAt: expect.any(Date) },
    });
  });
});
