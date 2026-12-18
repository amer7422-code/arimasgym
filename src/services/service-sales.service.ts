import { randomUUID } from 'crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, canAccessBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { fromDbDate, todayIn } from '../common/dates';
import { fmt, toMoney, ZERO } from '../common/money';
import { OutboxService } from '../events/outbox.service';
import { FinanceService } from '../finance/finance.service';
import { InvoicesService } from '../finance/invoices.service';
import { PrismaService } from '../prisma/prisma.service';
import type { SellFreezeDaysDto } from './bookings.dto';
import { servicePriceAt, ServicesService } from './services.service';

export interface ServiceSaleResponse {
  saleId: string;
  serviceName: string;
  freezeDaysAdded: number;
  maxFreezeDays: number;
  frozenDaysUsed: number;
  total: string;
  currency: string;
  invoiceNo: string | null;
}

// SRV-03 (owner decision 4): extra freeze days sold as a service. The days are added to the subscription's freeze
// allowance, the price is invoiced to service revenue (4200) and paid in full at the desk.
@Injectable()
export class ServiceSalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly services: ServicesService,
    private readonly finance: FinanceService,
    private readonly invoices: InvoicesService,
  ) {}

  async sellFreezeDays(actor: StaffContext, subscriptionId: string, dto: SellFreezeDaysDto): Promise<ServiceSaleResponse> {
    assertBranch(actor, dto.branchId);
    const first = await this.prisma.subscription.findUnique({ where: { id: subscriptionId }, select: { memberId: true, member: { select: { homeBranchId: true } } } });
    if (!first || !canAccessBranch(actor, first.member.homeBranchId)) throw new NotFoundException('Subscription not found');
    return this.prisma.$transaction(async (tx) => {
      const layout = await this.services.assertEnabled(tx);
      if (layout.buttons.freezeSale === 'HIDDEN') throw new ForbiddenException('Selling freeze days is turned off');
      if (layout.buttons.bookingSplitPayment === 'HIDDEN' && dto.payments.length > 1) throw new BadRequestException('Split payments are turned off');
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "members" WHERE "id" = CAST(${first.memberId} AS uuid) FOR UPDATE`);
      const [sub, branch, service] = await Promise.all([
        tx.subscription.findUnique({ where: { id: subscriptionId } }),
        tx.branch.findUnique({ where: { id: dto.branchId }, select: { id: true, code: true, currency: true, timezone: true, isActive: true } }),
        tx.service.findUnique({ where: { id: dto.serviceId }, include: { branchPrices: true } }),
      ]);
      if (!sub) throw new NotFoundException('Subscription not found');
      if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
      if (!service || (service.branchId !== null && service.branchId !== branch.id)) throw new NotFoundException('Service not found at this branch');
      if (!service.isActive) throw new ConflictException('This service is turned off');
      if (service.kind !== 'FREEZE_DAYS' || !service.freezeDays) throw new BadRequestException('This service does not add freeze days');
      const today = todayIn(branch.timezone);
      if (sub.status === 'CANCELLED' || fromDbDate(sub.endDate) < today) throw new ConflictException('NO_VALID_SUBSCRIPTION: the subscription has ended or was cancelled');

      const at = servicePriceAt(service, branch);
      if (!at) throw new ConflictException('NO_PRICE: this service has no price in this branch\'s currency');
      const price = at.price;
      let discount = ZERO;
      if (dto.discount) {
        discount = toMoney(dto.discount);
        if (discount.greaterThan(price)) throw new BadRequestException('The discount is more than the price');
        if (discount.greaterThan(0)) {
          if (layout.buttons.bookingDiscount === 'HIDDEN') throw new BadRequestException('Discounts are turned off');
          if (!hasPermission(actor, 'discount.apply', branch.id)) throw new ForbiddenException('You may not give discounts');
        }
      }
      const total = price.minus(discount);
      const paying = dto.payments.reduce((sum, p) => sum.plus(toMoney(p.amount)), ZERO);
      if (!paying.equals(total)) throw new BadRequestException('The payments must add up to the whole amount');

      const saleId = randomUUID();
      let invoiceId: string | null = null;
      let invoiceNo: string | null = null;
      if (total.greaterThan(0)) {
        const invoice = await this.invoices.issueServiceBookingInvoice(tx, {
          bookingId: null, branchId: branch.id, branchCode: branch.code, memberId: sub.memberId, currency: branch.currency,
          issueDate: today, description: `${service.name} +${service.freezeDays}`, price, discount, total, createdById: actor.userId,
        });
        invoiceId = invoice.id;
        invoiceNo = invoice.invoiceNo;
        for (const p of dto.payments) {
          const amount = toMoney(p.amount);
          if (!amount.greaterThan(0)) throw new BadRequestException('Each payment needs an amount');
          await this.finance.recordBookingPayment(tx, actor, {
            bookingId: null, bookingNo: `sale ${invoice.invoiceNo}`, branch, memberId: sub.memberId, invoiceId: invoice.id,
            amount, method: p.method, reference: p.reference,
          });
        }
      }
      const updated = await tx.subscription.update({
        where: { id: sub.id }, data: { maxFreezeDays: { increment: service.freezeDays } }, select: { maxFreezeDays: true, frozenDaysUsed: true },
      });
      await tx.serviceSale.create({
        data: {
          id: saleId, branchId: branch.id, serviceId: service.id, memberId: sub.memberId, subscriptionId: sub.id,
          freezeDaysAdded: service.freezeDays, price, discount, total, currency: branch.currency, invoiceId, createdById: actor.userId,
        },
      });
      await this.audit.record({
        action: 'SERVICE_SOLD', entity: 'service_sale', entityId: saleId, branchId: branch.id,
        data: { serviceId: service.id, memberId: sub.memberId, subscriptionId: sub.id, freezeDaysAdded: service.freezeDays, total: fmt(total), invoiceId },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'services.sale.created', aggregateType: 'service_sale', aggregateId: saleId, branchId: branch.id,
        payload: { saleId, memberId: sub.memberId, subscriptionId: sub.id, serviceId: service.id, freezeDaysAdded: service.freezeDays },
      });
      return {
        saleId, serviceName: service.name, freezeDaysAdded: service.freezeDays, maxFreezeDays: updated.maxFreezeDays,
        frozenDaysUsed: updated.frozenDaysUsed, total: fmt(total), currency: branch.currency, invoiceNo,
      };
    });
  }
}
