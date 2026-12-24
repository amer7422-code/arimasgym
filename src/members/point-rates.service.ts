import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { StaffContext } from '../auth/staff-scope';
import { toMoney } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import type { CreatePointRateDto, UpdatePointRateDto } from './members.dto';
import type { PointRateResponse, PointRatesResponse } from './members.response';

// SUB-POINTS-01, matched to the owner's picture («استبدال خصم النقاط بالسعر»): "N points = an amount" of one currency.
// A sale takes points off its price at the active rate of its own currency, so a branch that sells in another currency
// gets no points discount until the owner adds a rate for it. One rate a currency is active: turning one on turns the
// others of that currency off.

const fmt = (value: Prisma.Decimal) => value.toFixed(2);

@Injectable()
export class PointRatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private view(rate: { id: string; currency: string; amount: Prisma.Decimal; points: number; isActive: boolean; updatedAt: Date }): PointRateResponse {
    return { id: rate.id, currency: rate.currency, amount: fmt(rate.amount), points: rate.points, isActive: rate.isActive, updatedAt: rate.updatedAt.toISOString() };
  }

  async list(): Promise<PointRatesResponse> {
    const [rates, branches] = await Promise.all([
      this.prisma.pointDiscountRate.findMany({ orderBy: [{ currency: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.branch.findMany({ where: { isActive: true }, select: { currency: true }, distinct: ['currency'], orderBy: { currency: 'asc' } }),
    ]);
    return { rates: rates.map((rate) => this.view(rate)), currencies: branches.map((b) => b.currency.trim()) };
  }

  async create(staff: StaffContext, dto: CreatePointRateDto): Promise<PointRateResponse> {
    const isActive = dto.isActive ?? true;
    const rate = await this.prisma.$transaction(async (tx) => {
      if (isActive) await tx.pointDiscountRate.updateMany({ where: { currency: dto.currency, isActive: true }, data: { isActive: false } });
      const made = await tx.pointDiscountRate.create({ data: { currency: dto.currency, amount: toMoney(dto.amount), points: dto.points, isActive } });
      await this.audit.record({
        action: 'POINT_RATE_CREATED', entity: 'point_discount_rate', entityId: made.id, branchId: null, actorUserId: staff.userId,
        data: { currency: made.currency, amount: fmt(made.amount), points: made.points, isActive },
      }, tx);
      return made;
    });
    return this.view(rate);
  }

  async update(staff: StaffContext, id: string, dto: UpdatePointRateDto): Promise<PointRateResponse> {
    const rate = await this.prisma.$transaction(async (tx) => {
      const current = await tx.pointDiscountRate.findUnique({ where: { id } });
      if (!current) throw new NotFoundException();
      if (dto.amount !== undefined && !toMoney(dto.amount).greaterThan(0)) throw new ConflictException('The amount must be above 0');
      if (dto.isActive === true && !current.isActive) {
        await tx.pointDiscountRate.updateMany({ where: { currency: current.currency, isActive: true, id: { not: id } }, data: { isActive: false } });
      }
      const changed = await tx.pointDiscountRate.update({
        where: { id },
        data: {
          ...(dto.amount !== undefined ? { amount: toMoney(dto.amount) } : {}),
          ...(dto.points !== undefined ? { points: dto.points } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.audit.record({
        action: 'POINT_RATE_UPDATED', entity: 'point_discount_rate', entityId: id, branchId: null, actorUserId: staff.userId,
        data: {
          before: { amount: fmt(current.amount), points: current.points, isActive: current.isActive },
          after: { amount: fmt(changed.amount), points: changed.points, isActive: changed.isActive },
        },
      }, tx);
      return changed;
    });
    return this.view(rate);
  }

  async remove(staff: StaffContext, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.pointDiscountRate.findUnique({ where: { id } });
      if (!current) throw new NotFoundException();
      await tx.pointDiscountRate.delete({ where: { id } });
      await this.audit.record({
        action: 'POINT_RATE_DELETED', entity: 'point_discount_rate', entityId: id, branchId: null, actorUserId: staff.userId,
        data: { currency: current.currency, amount: fmt(current.amount), points: current.points },
      }, tx);
    });
  }
}
