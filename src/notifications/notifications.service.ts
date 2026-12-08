import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationAudience, type NotificationCategory, type Prisma } from '@prisma/client';
import type { StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';

export interface NotificationListQuery {
  page?: number;
  pageSize?: number;
  unreadOnly?: boolean;
  category?: NotificationCategory;
}

export interface NotificationPreferenceInput {
  category: NotificationCategory;
  enabled: boolean;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  private staffScope(staff: StaffContext): Prisma.NotificationRecipientWhereInput {
    return staff.branchScope.kind === 'all'
      ? {}
      : { OR: [{ branchId: null }, { branchId: { in: staff.branchScope.branchIds } }] };
  }

  async listStaff(staff: StaffContext, query: NotificationListQuery) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const where: Prisma.NotificationRecipientWhereInput = {
      userId: staff.userId,
      audience: NotificationAudience.STAFF,
      archivedAt: null,
      ...this.staffScope(staff),
      ...(query.unreadOnly ? { readAt: null } : {}),
      notification: { ...(query.category ? { category: query.category } : {}), OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.notificationRecipient.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize, take: pageSize,
        select: { id: true, readAt: true, archivedAt: true, createdAt: true, notification: {
          select: { id: true, notificationType: true, category: true, severity: true, locale: true, title: true, body: true, entityType: true, entityId: true, branchId: true, createdAt: true, expiresAt: true },
        } },
      }),
      this.prisma.notificationRecipient.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async listMember(memberId: string, query: NotificationListQuery) {
    const member = await this.prisma.member.findUnique({ where: { id: memberId }, select: { userId: true, status: true } });
    if (!member || member.status !== 'ACTIVE' || !member.userId) throw new NotFoundException();
    const where: Prisma.NotificationRecipientWhereInput = {
      userId: member.userId, audience: NotificationAudience.MEMBER, archivedAt: null,
      ...(query.unreadOnly ? { readAt: null } : {}),
      notification: { ...(query.category ? { category: query.category } : {}), OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    };
    const page = query.page ?? 1, pageSize = query.pageSize ?? 25;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.notificationRecipient.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize, take: pageSize,
        select: { id: true, readAt: true, archivedAt: true, createdAt: true, notification: {
          select: { id: true, notificationType: true, category: true, severity: true, locale: true, title: true, body: true, entityType: true, entityId: true, branchId: true, createdAt: true, expiresAt: true },
        } },
      }),
      this.prisma.notificationRecipient.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async unreadStaff(staff: StaffContext): Promise<{ count: number }> {
    const count = await this.prisma.notificationRecipient.count({ where: {
      userId: staff.userId, audience: NotificationAudience.STAFF, archivedAt: null, readAt: null, ...this.staffScope(staff), notification: { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    } });
    return { count };
  }

  async unreadMember(memberId: string): Promise<{ count: number }> {
    const member = await this.prisma.member.findUnique({ where: { id: memberId }, select: { userId: true, status: true } });
    if (!member || member.status !== 'ACTIVE' || !member.userId) throw new NotFoundException();
    const count = await this.prisma.notificationRecipient.count({ where: {
      userId: member.userId, audience: NotificationAudience.MEMBER, archivedAt: null, readAt: null, notification: { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    } });
    return { count };
  }

  async markStaff(staff: StaffContext, recipientId: string, action: 'read' | 'archive'): Promise<{ updated: boolean }> {
    const result = await this.prisma.notificationRecipient.updateMany({
      where: { id: recipientId, userId: staff.userId, audience: NotificationAudience.STAFF, ...this.staffScope(staff) },
      data: action === 'read' ? { readAt: new Date() } : { archivedAt: new Date() },
    });
    if (result.count !== 1) throw new NotFoundException();
    return { updated: true };
  }

  async markMember(memberId: string, recipientId: string, action: 'read' | 'archive'): Promise<{ updated: boolean }> {
    const member = await this.prisma.member.findUnique({ where: { id: memberId }, select: { userId: true, status: true } });
    if (!member || member.status !== 'ACTIVE' || !member.userId) throw new NotFoundException();
    const result = await this.prisma.notificationRecipient.updateMany({
      where: { id: recipientId, userId: member.userId, audience: NotificationAudience.MEMBER },
      data: action === 'read' ? { readAt: new Date() } : { archivedAt: new Date() },
    });
    if (result.count !== 1) throw new NotFoundException();
    return { updated: true };
  }

  async preferences(userId: string) {
    return this.prisma.notificationPreference.findMany({
      where: { userId, channel: 'IN_APP' }, orderBy: { category: 'asc' },
      select: { category: true, enabled: true, updatedAt: true },
    });
  }

  async setPreference(userId: string, input: NotificationPreferenceInput) {
    return this.prisma.notificationPreference.upsert({
      where: { userId_channel_category: { userId, channel: 'IN_APP', category: input.category } },
      create: { userId, channel: 'IN_APP', category: input.category, enabled: input.enabled },
      update: { enabled: input.enabled },
      select: { category: true, enabled: true, updatedAt: true },
    });
  }

  async memberPreferences(memberId: string) {
    const member = await this.prisma.member.findUnique({ where: { id: memberId }, select: { userId: true, status: true } });
    if (!member || member.status !== 'ACTIVE' || !member.userId) throw new NotFoundException();
    return this.preferences(member.userId);
  }

  async setMemberPreference(memberId: string, input: NotificationPreferenceInput) {
    const member = await this.prisma.member.findUnique({ where: { id: memberId }, select: { userId: true, status: true } });
    if (!member || member.status !== 'ACTIVE' || !member.userId) throw new NotFoundException();
    return this.setPreference(member.userId, input);
  }
}
