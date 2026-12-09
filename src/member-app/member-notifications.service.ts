import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface MemberNotificationItem {
  id: string;
  category: 'MEMBERSHIP';
  contentKey: 'membership.subscription.sold';
  createdAt: Date;
  readAt: Date | null;
}

export interface MemberNotificationsPage {
  items: MemberNotificationItem[];
  nextCursor: string | null;
}

interface NotificationCursor {
  createdAt: Date;
  id: string;
}

function encodeCursor(item: { createdAt: Date; id: string }): string {
  return Buffer.from(JSON.stringify({ v: 1, createdAt: item.createdAt.toISOString(), id: item.id })).toString('base64url');
}

function decodeCursor(value: string | undefined): NotificationCursor | undefined {
  if (value === undefined) return undefined;
  if (!value || value.length > 512 || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new BadRequestException('cursor is invalid');
  }
  try {
    const decoded = Buffer.from(value, 'base64url').toString('utf8');
    if (Buffer.from(decoded).toString('base64url') !== value) throw new Error('Non-canonical cursor');
    const parsed: unknown = JSON.parse(decoded);
    if (!parsed || typeof parsed !== 'object') throw new Error('Invalid cursor');
    const cursor = parsed as Record<string, unknown>;
    if (cursor.v !== 1 || typeof cursor.createdAt !== 'string' || typeof cursor.id !== 'string' || !UUID_PATTERN.test(cursor.id)) {
      throw new Error('Invalid cursor');
    }
    const createdAt = new Date(cursor.createdAt);
    if (!Number.isFinite(createdAt.getTime()) || createdAt.toISOString() !== cursor.createdAt) throw new Error('Invalid cursor date');
    return { createdAt, id: cursor.id };
  } catch {
    throw new BadRequestException('cursor is invalid');
  }
}

function mapItem(row: {
  id: string;
  category: string;
  contentKey: string;
  createdAt: Date;
  readAt: Date | null;
}): MemberNotificationItem {
  // Database CHECK constraints restrict these fields to the approved first-slice values.
  return {
    id: row.id,
    category: row.category as 'MEMBERSHIP',
    contentKey: row.contentKey as 'membership.subscription.sold',
    createdAt: row.createdAt,
    readAt: row.readAt,
  };
}

@Injectable()
export class MemberNotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(memberId: string, cursorValue?: string, limitValue?: string): Promise<MemberNotificationsPage> {
    const cursor = decodeCursor(cursorValue);
    const limit = this.parseLimit(limitValue);
    const where: Prisma.MemberNotificationWhereInput = { memberId };
    if (cursor) {
      where.OR = [
        { createdAt: { lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, id: { lt: cursor.id } },
      ];
    }

    const rows = await this.prisma.memberNotification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: { id: true, category: true, contentKey: true, createdAt: true, readAt: true },
    });
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: pageRows.map(mapItem),
      nextCursor: hasMore && pageRows.length ? encodeCursor(pageRows[pageRows.length - 1]) : null,
    };
  }

  async unreadCount(memberId: string): Promise<{ count: number }> {
    const count = await this.prisma.memberNotification.count({ where: { memberId, readAt: null } });
    return { count };
  }

  async markRead(memberId: string, notificationId: string): Promise<MemberNotificationItem> {
    await this.prisma.memberNotification.updateMany({
      where: { id: notificationId, memberId, readAt: null },
      data: { readAt: new Date() },
    });
    const row = await this.prisma.memberNotification.findFirst({
      where: { id: notificationId, memberId },
      select: { id: true, category: true, contentKey: true, createdAt: true, readAt: true },
    });
    if (!row) throw new NotFoundException('Notification not found');
    return mapItem(row);
  }

  async markAllRead(memberId: string): Promise<{ updated: number }> {
    const result = await this.prisma.memberNotification.updateMany({
      where: { memberId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  private parseLimit(value?: string): number {
    if (value === undefined) return DEFAULT_PAGE_SIZE;
    if (!/^\d{1,2}$/.test(value)) throw new BadRequestException('limit must be an integer between 1 and 50');
    const limit = Number(value);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE) {
      throw new BadRequestException('limit must be an integer between 1 and 50');
    }
    return limit;
  }
}
