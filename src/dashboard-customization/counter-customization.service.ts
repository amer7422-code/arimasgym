import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import { DashboardCustomizationService } from './dashboard-customization.service';
import type { CounterPage, SetCounterCustomizationDto } from './counter-customization.dto';
import { isDateString } from '../common/dates';

const KEYS: Record<CounterPage, string[]> = {
  subscriptions: ['total', 'active', 'upcoming', 'frozen', 'expired', 'cancelled'],
  packages: ['total', 'active', 'inactive', 'archived', 'inApp', 'averagePrice', 'sold', 'activeSubscriptions', 'activeMembers', 'remainingSessions', 'seatsLeft'],
};
const COLORS = ['slate', 'blue', 'cyan', 'teal', 'green', 'amber', 'orange', 'rose', 'violet'];
const SIZES = ['sm', 'md', 'lg'];
const SHAPES = ['rounded-xl', 'rounded-2xl', 'rounded-3xl', 'rounded-full'];
const PERIODS = ['all', 'today', '7d', '30d', '90d', 'custom'];

type CounterSettings = { cards: CounterSetting[]; period: string; dataScope: string; periodFrom?: string; periodTo?: string };

type CounterSetting = {
  key: string;
  visible: boolean;
  label?: string;
  color: string;
  size: string;
  shape: string;
  sortOrder: number;
};

@Injectable()
export class CounterCustomizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly dashboardCustomization: DashboardCustomizationService,
  ) {}

  async get(staff: StaffContext, page: CounterPage) {
    const row = await this.prisma.counterCustomizationPreference.findUnique({
      where: { userId_page: { userId: staff.userId, page } },
      select: { settings: true, updatedAt: true },
    });
    return { page, settings: row?.settings ?? this.defaults(page), updatedAt: row?.updatedAt.toISOString() ?? null,
      canCustomize: await this.canCustomize(staff) };
  }

  async save(staff: StaffContext, dto: SetCounterCustomizationDto) {
    if (!(await this.canCustomize(staff))) throw new ForbiddenException('Counter customization is not enabled for this account');
    const settings = this.validate(dto.page, dto.settings);
    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.counterCustomizationPreference.upsert({
        where: { userId_page: { userId: staff.userId, page: dto.page } },
        create: { userId: staff.userId, page: dto.page, settings: settings as unknown as Prisma.InputJsonValue },
        update: { settings: settings as unknown as Prisma.InputJsonValue },
        select: { settings: true, updatedAt: true },
      });
      await this.audit.record({
        action: 'COUNTER_CUSTOMIZATION_UPDATED',
        entity: 'counter_customization',
        entityId: staff.userId,
        data: { page: dto.page, keys: settings.cards.map((card) => card.key) },
      }, tx);
      return row;
    });
    return { page: dto.page, settings: saved.settings, updatedAt: saved.updatedAt.toISOString(), canCustomize: true };
  }

  private async canCustomize(staff: StaffContext): Promise<boolean> {
    if (staff.roles.includes('OWNER')) return true;
    return (await this.dashboardCustomization.getAccess(staff)).enabled;
  }

  private defaults(page: CounterPage) {
    return { cards: KEYS[page].map((key, sortOrder) => ({
      key, visible: true, color: 'slate', size: 'md', shape: 'rounded-2xl', sortOrder,
    })), period: 'all', dataScope: 'currentBranch' };
  }

  private validate(page: CounterPage, value: Record<string, unknown>): CounterSettings {
    if (!value || typeof value !== 'object' || !Array.isArray(value.cards) || value.cards.length > KEYS[page].length) {
      throw new BadRequestException('Invalid counter settings');
    }
    const seen = new Set<string>();
    const seenOrders = new Set<number>();
    const cards = value.cards.map((raw) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new BadRequestException('Invalid counter card');
      const card = raw as Record<string, unknown>;
      const key = card.key;
      if (typeof key !== 'string' || !KEYS[page].includes(key) || seen.has(key)) throw new BadRequestException('Unknown or duplicate counter key');
      seen.add(key);
      if (typeof card.visible !== 'boolean') throw new BadRequestException('Counter visibility must be boolean');
      const color = typeof card.color === 'string' ? card.color : 'slate';
      const size = typeof card.size === 'string' ? card.size : 'md';
      const shape = typeof card.shape === 'string' ? card.shape : 'rounded-2xl';
      if (!COLORS.includes(color) || !SIZES.includes(size) || !SHAPES.includes(shape)) throw new BadRequestException('Invalid counter appearance');
      const sortOrder = Number(card.sortOrder);
      if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder >= KEYS[page].length || seenOrders.has(sortOrder)) throw new BadRequestException('Invalid or duplicate counter order');
      seenOrders.add(sortOrder);
      const label = card.label;
      if (label !== undefined && (typeof label !== 'string' || label.trim().length > 40)) throw new BadRequestException('Counter label must be 40 characters or fewer');
      return {
        key, visible: card.visible, color, size, shape, sortOrder,
        ...(typeof label === 'string' && label.trim() ? { label: label.trim() } : {}),
      };
    });
    const period = typeof value.period === 'string' ? value.period : 'all';
    const dataScope = typeof value.dataScope === 'string' ? value.dataScope : 'currentBranch';
    if (!PERIODS.includes(period)) throw new BadRequestException('Invalid counter period');
    if (!['currentBranch', 'accessibleBranches'].includes(dataScope)) throw new BadRequestException('Invalid counter data scope');
    const periodFrom = value.periodFrom;
    const periodTo = value.periodTo;
    if (periodFrom !== undefined && (typeof periodFrom !== 'string' || !isDateString(periodFrom))) throw new BadRequestException('Invalid periodFrom');
    if (periodTo !== undefined && (typeof periodTo !== 'string' || !isDateString(periodTo))) throw new BadRequestException('Invalid periodTo');
    if (period === 'custom' && (typeof periodFrom !== 'string' || typeof periodTo !== 'string' || periodFrom > periodTo)) {
      throw new BadRequestException('Custom period requires a valid periodFrom and periodTo range');
    }
    return {
      cards: cards.sort((a, b) => a.sortOrder - b.sortOrder),
      period,
      dataScope,
      ...(typeof periodFrom === 'string' ? { periodFrom } : {}),
      ...(typeof periodTo === 'string' ? { periodTo } : {}),
    };
  }
}
