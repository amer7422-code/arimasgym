import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { canAccessBranch, type StaffContext } from '../auth/staff-scope';
import { fromDbDate, toDbDate } from '../common/dates';
import { fmt, ZERO } from '../common/money';
import { pageResult, pageWindow } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { earlyPayCap } from '../subscriptions/instalment-rules';
import { ACCOUNTS, LedgerService } from './ledger.service';
import type { PaymentAllocationReversalResponse, PaymentAllocationResult } from './finance.response';
import type { InvoiceDetailResponse, InvoicePageResponse, InvoiceSummaryResponse } from './invoices.response';
import type { ListInvoicesDto } from './invoices.dto';

type Tx = Prisma.TransactionClient;

type InvoiceWithTotals = Prisma.InvoiceGetPayload<{
  include: {
    member: { select: { id: true; memberNo: true; fullName: true; phone: true } };
    branch: { select: { id: true; code: true; name: true } };
    allocations: { where: { reversedAt: null }; select: { id: true; paymentId: true; amount: true; createdAt: true } };
    creditNotes: { select: { id: true; creditNoteNo: true; total: true; createdAt: true } };
  };
}>;

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async issueSubscriptionInvoice(
    tx: Tx,
    input: {
      branchId: string;
      branchCode: string;
      memberId: string;
      memberNo: number;
      subscriptionId: string;
      planName: string;
      currency: string;
      issueDate: string;
      listPrice: Prisma.Decimal;
      price: Prisma.Decimal;
      journalEntryId: string;
      createdById: string;
    },
  ) {
    if (input.price.isZero()) return null;
    const discount = input.listPrice.minus(input.price);
    if (discount.isNegative()) throw new BadRequestException('Invoice discount cannot be negative');
    const invoiceId = randomUUID();
    const invoiceNo = await this.nextNumber(tx, input.branchId, input.branchCode, 'invoice', 'INV');
    const date = toDbDate(input.issueDate);
    const invoice = await tx.invoice.create({
      data: {
        id: invoiceId,
        invoiceNo,
        branchId: input.branchId,
        memberId: input.memberId,
        source: 'SUBSCRIPTION_SALE',
        status: 'ISSUED',
        issueDate: date,
        dueDate: date,
        currency: input.currency,
        subtotal: input.listPrice,
        discountTotal: discount,
        taxTotal: ZERO,
        total: input.price,
        journalEntryId: input.journalEntryId,
        createdById: input.createdById,
        lines: {
          create: [{
            id: randomUUID(),
            lineNo: 1,
            kind: 'SUBSCRIPTION',
            description: input.planName,
            subscriptionId: input.subscriptionId,
            quantity: new Prisma.Decimal('1.000'),
            unitPrice: input.listPrice,
            discount,
            netAmount: input.price,
            taxRate: ZERO,
            taxAmount: ZERO,
            lineTotal: input.price,
            revenueAccount: ACCOUNTS.MEMBERSHIP_REVENUE,
          }],
        },
      },
    });
    await this.audit.record({
      action: 'INVOICE_ISSUED',
      entity: 'invoice',
      entityId: invoice.id,
      branchId: input.branchId,
      data: { invoiceNo, memberId: input.memberId, subscriptionId: input.subscriptionId, total: fmt(input.price), currency: input.currency },
    }, tx);
    await this.outbox.append(tx, {
      eventType: 'finance.invoice.issued', aggregateType: 'invoice', aggregateId: invoice.id,
      branchId: input.branchId, currency: input.currency,
      payload: { invoiceId: invoice.id, invoiceNo, memberId: input.memberId, branchId: input.branchId, total: fmt(input.price), currency: input.currency },
    });
    return invoice;
  }

  // Point of sale: the sale's invoice. Dr receivables (the member, or none for a walk-in), Cr store sales revenue.
  // Lines carry their share of the sale discount, so line totals add up to the invoice total.
  async issuePosInvoice(
    tx: Tx,
    input: {
      saleId: string;
      branchId: string;
      branchCode: string;
      memberId: string | null;
      currency: string;
      issueDate: string;
      subtotal: Prisma.Decimal;
      discountTotal: Prisma.Decimal;
      total: Prisma.Decimal;
      lines: { productId: string; description: string; quantity: Prisma.Decimal; unitPrice: Prisma.Decimal; net: Prisma.Decimal; discount: Prisma.Decimal; total: Prisma.Decimal }[];
      createdById: string;
    },
  ) {
    const invoiceId = randomUUID();
    const invoiceNo = await this.nextNumber(tx, input.branchId, input.branchCode, 'invoice', 'INV');
    const journalEntryId = await this.ledger.post(tx, {
      branchId: input.branchId,
      currency: input.currency,
      sourceType: 'INVOICE',
      sourceId: invoiceId,
      memo: `point-of-sale invoice ${invoiceNo}`,
      createdById: input.createdById,
      lines: [
        { account: ACCOUNTS.RECEIVABLES, memberId: input.memberId, debit: input.total },
        { account: ACCOUNTS.STORE_REVENUE, credit: input.total },
      ],
    });
    const date = toDbDate(input.issueDate);
    const invoice = await tx.invoice.create({
      data: {
        id: invoiceId,
        invoiceNo,
        branchId: input.branchId,
        memberId: input.memberId,
        posSaleId: input.saleId,
        source: 'POS_SALE',
        status: 'ISSUED',
        issueDate: date,
        dueDate: date,
        currency: input.currency,
        subtotal: input.subtotal,
        discountTotal: input.discountTotal,
        taxTotal: ZERO,
        total: input.total,
        journalEntryId,
        createdById: input.createdById,
        lines: {
          create: input.lines.map((line, index) => ({
            id: randomUUID(),
            lineNo: index + 1,
            kind: 'PRODUCT' as const,
            description: line.description,
            productId: line.productId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            discount: line.discount,
            netAmount: line.total,
            taxRate: ZERO,
            taxAmount: ZERO,
            lineTotal: line.total,
            revenueAccount: ACCOUNTS.STORE_REVENUE,
          })),
        },
      },
    });
    await this.audit.record({
      action: 'INVOICE_ISSUED',
      entity: 'invoice',
      entityId: invoice.id,
      branchId: input.branchId,
      data: { invoiceNo, memberId: input.memberId, posSaleId: input.saleId, total: fmt(input.total), currency: input.currency },
    }, tx);
    await this.outbox.append(tx, {
      eventType: 'finance.invoice.issued', aggregateType: 'invoice', aggregateId: invoice.id,
      branchId: input.branchId, currency: input.currency,
      payload: { invoiceId: invoice.id, invoiceNo, memberId: input.memberId, posSaleId: input.saleId, branchId: input.branchId, total: fmt(input.total), currency: input.currency },
    });
    return invoice;
  }

  // SRV-02: a paid service booking's invoice. Dr receivables (the member, or none for a walk-in), Cr service revenue
  // (4200, owner decision 8). One SERVICE line carrying the discount. SRV-03: with no booking, a service sold on its
  // own (source SERVICE_SALE; the member is required then).
  async issueServiceBookingInvoice(
    tx: Tx,
    input: {
      bookingId: string | null;
      branchId: string;
      branchCode: string;
      memberId: string | null;
      currency: string;
      issueDate: string;
      description: string;
      price: Prisma.Decimal;
      discount: Prisma.Decimal;
      total: Prisma.Decimal;
      createdById: string;
    },
  ) {
    if (!input.total.greaterThan(0)) throw new BadRequestException('A service booking invoice needs an amount');
    if (!input.bookingId && !input.memberId) throw new BadRequestException('A service sale needs a member');
    const invoiceId = randomUUID();
    const invoiceNo = await this.nextNumber(tx, input.branchId, input.branchCode, 'invoice', 'INV');
    const journalEntryId = await this.ledger.post(tx, {
      branchId: input.branchId,
      currency: input.currency,
      sourceType: 'INVOICE',
      sourceId: invoiceId,
      memo: `${input.bookingId ? 'service booking' : 'service sale'} invoice ${invoiceNo}`,
      createdById: input.createdById,
      lines: [
        { account: ACCOUNTS.RECEIVABLES, memberId: input.memberId, debit: input.total },
        { account: ACCOUNTS.SERVICE_REVENUE, credit: input.total },
      ],
    });
    const date = toDbDate(input.issueDate);
    const invoice = await tx.invoice.create({
      data: {
        id: invoiceId,
        invoiceNo,
        branchId: input.branchId,
        memberId: input.memberId,
        serviceBookingId: input.bookingId,
        source: input.bookingId ? 'SERVICE_BOOKING' : 'SERVICE_SALE',
        status: 'ISSUED',
        issueDate: date,
        dueDate: date,
        currency: input.currency,
        subtotal: input.price,
        discountTotal: input.discount,
        taxTotal: ZERO,
        total: input.total,
        journalEntryId,
        createdById: input.createdById,
        lines: {
          create: [{
            id: randomUUID(),
            lineNo: 1,
            kind: 'SERVICE',
            description: input.description,
            quantity: new Prisma.Decimal('1.000'),
            unitPrice: input.price,
            discount: input.discount,
            netAmount: input.total,
            taxRate: ZERO,
            taxAmount: ZERO,
            lineTotal: input.total,
            revenueAccount: ACCOUNTS.SERVICE_REVENUE,
          }],
        },
      },
    });
    await this.audit.record({
      action: 'INVOICE_ISSUED',
      entity: 'invoice',
      entityId: invoice.id,
      branchId: input.branchId,
      data: { invoiceNo, memberId: input.memberId, serviceBookingId: input.bookingId, total: fmt(input.total), currency: input.currency },
    }, tx);
    await this.outbox.append(tx, {
      eventType: 'finance.invoice.issued', aggregateType: 'invoice', aggregateId: invoice.id,
      branchId: input.branchId, currency: input.currency,
      payload: { invoiceId: invoice.id, invoiceNo, memberId: input.memberId, serviceBookingId: input.bookingId, branchId: input.branchId, total: fmt(input.total), currency: input.currency },
    });
    return invoice;
  }

  // SRV-02: cancelling a booking (or a no-show on an unpaid one) credits what is left of its invoice in one credit note
  // (Dr service revenue, Cr receivables) and releases payment allocations above what is left, so they can be refunded
  // or stay on the member's balance.
  async creditServiceBookingInvoice(tx: Tx, input: { invoiceId: string; reason: string; createdById: string }) {
    await tx.$queryRaw`SELECT 1 FROM "invoices" WHERE "id" = ${input.invoiceId}::uuid FOR UPDATE`;
    const invoice = await tx.invoice.findUniqueOrThrow({
      where: { id: input.invoiceId },
      include: { branch: true, lines: { include: { creditLines: true }, orderBy: { lineNo: 'asc' } } },
    });
    if (!invoice.serviceBookingId) throw new ConflictException('Only a service booking invoice can be credited this way');
    const paymentIds = await tx.paymentAllocation.findMany({
      where: { invoiceId: invoice.id, reversedAt: null }, select: { paymentId: true }, distinct: ['paymentId'],
    });
    for (const paymentId of paymentIds.map((row) => row.paymentId).sort()) {
      await tx.$queryRaw`SELECT 1 FROM "payments" WHERE "id" = ${paymentId}::uuid FOR UPDATE`;
    }
    const credits = invoice.lines
      .map((line) => ({ line, amount: line.lineTotal.minus(line.creditLines.reduce((sum, row) => sum.plus(row.amount), ZERO)) }))
      .filter((row) => row.amount.greaterThan(0));
    const amount = credits.reduce((sum, row) => sum.plus(row.amount), ZERO);
    if (!amount.greaterThan(0)) return null;

    const creditNoteId = randomUUID();
    const creditNoteNo = await this.nextNumber(tx, invoice.branchId, invoice.branch.code, 'credit_note', 'CN');
    const journalEntryId = await this.ledger.post(tx, {
      branchId: invoice.branchId,
      currency: invoice.currency,
      sourceType: 'CREDIT_NOTE',
      sourceId: creditNoteId,
      memo: `credit note for ${invoice.invoiceNo}: ${input.reason}`,
      createdById: input.createdById,
      lines: [
        { account: ACCOUNTS.SERVICE_REVENUE, debit: amount },
        { account: ACCOUNTS.RECEIVABLES, memberId: invoice.memberId, credit: amount },
      ],
    });
    const note = await tx.creditNote.create({
      data: {
        id: creditNoteId,
        creditNoteNo,
        invoiceId: invoice.id,
        reason: input.reason,
        total: amount,
        journalEntryId,
        createdById: input.createdById,
        lines: { create: credits.map((row) => ({ id: randomUUID(), invoiceLineId: row.line.id, amount: row.amount })) },
      },
    });
    const allCredits = await tx.creditNote.aggregate({ where: { invoiceId: invoice.id }, _sum: { total: true } });
    await this.releaseExcessAllocations(tx, invoice.id, invoice.total.minus(allCredits._sum.total ?? ZERO), input.createdById, note.id);
    await this.audit.record({
      action: 'CREDIT_NOTE_ISSUED',
      entity: 'credit_note',
      entityId: note.id,
      branchId: invoice.branchId,
      data: { creditNoteNo, invoiceId: invoice.id, serviceBookingId: invoice.serviceBookingId, amount: fmt(amount), reason: input.reason },
    }, tx);
    await this.outbox.append(tx, {
      eventType: 'finance.credit_note.issued', aggregateType: 'credit_note', aggregateId: note.id,
      branchId: invoice.branchId, currency: invoice.currency,
      payload: { creditNoteId: note.id, invoiceId: invoice.id, total: fmt(amount), currency: invoice.currency },
    });
    return { id: note.id, creditNoteNo, amount };
  }

  // Point of sale: credits every line of a sale's invoice in one credit note (Dr store revenue, Cr receivables)
  // and releases the sale payment's allocation, so the payment can then be refunded in full.
  async creditPosInvoice(tx: Tx, input: { invoiceId: string; reason: string; createdById: string }) {
    await tx.$queryRaw`SELECT 1 FROM "invoices" WHERE "id" = ${input.invoiceId}::uuid FOR UPDATE`;
    const invoice = await tx.invoice.findUniqueOrThrow({
      where: { id: input.invoiceId },
      include: { branch: true, lines: { include: { creditLines: true }, orderBy: { lineNo: 'asc' } } },
    });
    if (!invoice.posSaleId) throw new ConflictException('Only a point-of-sale invoice can be credited this way');
    const paymentIds = await tx.paymentAllocation.findMany({
      where: { invoiceId: invoice.id, reversedAt: null }, select: { paymentId: true }, distinct: ['paymentId'],
    });
    for (const paymentId of paymentIds.map((row) => row.paymentId).sort()) {
      await tx.$queryRaw`SELECT 1 FROM "payments" WHERE "id" = ${paymentId}::uuid FOR UPDATE`;
    }
    const credits = invoice.lines
      .map((line) => ({ line, amount: line.lineTotal.minus(line.creditLines.reduce((sum, row) => sum.plus(row.amount), ZERO)) }))
      .filter((row) => row.amount.greaterThan(0));
    const amount = credits.reduce((sum, row) => sum.plus(row.amount), ZERO);
    if (!amount.greaterThan(0)) throw new ConflictException('The invoice is already fully credited');

    const creditNoteId = randomUUID();
    const creditNoteNo = await this.nextNumber(tx, invoice.branchId, invoice.branch.code, 'credit_note', 'CN');
    const journalEntryId = await this.ledger.post(tx, {
      branchId: invoice.branchId,
      currency: invoice.currency,
      sourceType: 'CREDIT_NOTE',
      sourceId: creditNoteId,
      memo: `credit note for ${invoice.invoiceNo}: ${input.reason}`,
      createdById: input.createdById,
      lines: [
        { account: ACCOUNTS.STORE_REVENUE, debit: amount },
        { account: ACCOUNTS.RECEIVABLES, memberId: invoice.memberId, credit: amount },
      ],
    });
    const note = await tx.creditNote.create({
      data: {
        id: creditNoteId,
        creditNoteNo,
        invoiceId: invoice.id,
        reason: input.reason,
        total: amount,
        journalEntryId,
        createdById: input.createdById,
        lines: { create: credits.map((row) => ({ id: randomUUID(), invoiceLineId: row.line.id, amount: row.amount })) },
      },
    });
    const allCredits = await tx.creditNote.aggregate({ where: { invoiceId: invoice.id }, _sum: { total: true } });
    await this.releaseExcessAllocations(tx, invoice.id, invoice.total.minus(allCredits._sum.total ?? ZERO), input.createdById, note.id);
    await this.audit.record({
      action: 'CREDIT_NOTE_ISSUED',
      entity: 'credit_note',
      entityId: note.id,
      branchId: invoice.branchId,
      data: { creditNoteNo, invoiceId: invoice.id, posSaleId: invoice.posSaleId, amount: fmt(amount), reason: input.reason },
    }, tx);
    await this.outbox.append(tx, {
      eventType: 'finance.credit_note.issued', aggregateType: 'credit_note', aggregateId: note.id,
      branchId: invoice.branchId, currency: invoice.currency,
      payload: { creditNoteId: note.id, invoiceId: invoice.id, total: fmt(amount), currency: invoice.currency },
    });
    return { id: note.id, creditNoteNo, amount };
  }

  async allocatePayment(
    tx: Tx,
    staff: StaffContext,
    paymentId: string,
    targetInvoiceId?: string | null,
  ): Promise<PaymentAllocationResult> {
    const initialPayment = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!initialPayment || initialPayment.kind !== 'PAYMENT') throw new NotFoundException('Payment not found');
    const target = targetInvoiceId;
    let invoiceIds: string[];
    if (target) {
      const invoice = await tx.invoice.findUnique({ where: { id: target }, select: { id: true, memberId: true, currency: true, branchId: true, posSaleId: true } });
      if (!invoice || !canAccessBranch(staff, invoice.branchId)) throw new NotFoundException('Invoice not found');
      if (invoice.posSaleId !== initialPayment.posSaleId) {
        throw new ConflictException('A point-of-sale invoice is settled only by its own sale payment');
      }
      if (invoice.memberId !== initialPayment.memberId || invoice.currency !== initialPayment.currency) {
        throw new BadRequestException('Payment and invoice must belong to the same member and currency');
      }
      invoiceIds = [invoice.id];
    } else {
      if (initialPayment.posSaleId) throw new ConflictException('A point-of-sale payment is settled only against its own sale invoice');
      const candidates = await tx.invoice.findMany({
        where: {
          memberId: initialPayment.memberId,
          posSaleId: null,
          currency: initialPayment.currency,
          status: 'ISSUED',
          ...(staff.branchScope.kind === 'all' ? {} : { branchId: { in: staff.branchScope.branchIds } }),
        },
        orderBy: [{ dueDate: 'asc' }, { issueDate: 'asc' }, { invoiceNo: 'asc' }],
        select: { id: true },
        take: 500,
      });
      invoiceIds = candidates.map((row) => row.id);
    }

    // Lock every candidate invoice in deterministic order before the payment row.
    // Credit-note release follows the same invoice -> payment lock order.
    for (const invoiceId of [...new Set(invoiceIds)].sort()) {
      await tx.$queryRaw`SELECT 1 FROM "invoices" WHERE "id" = ${invoiceId}::uuid FOR UPDATE`;
    }
    await tx.$queryRaw`SELECT 1 FROM "payments" WHERE "id" = ${paymentId}::uuid FOR UPDATE`;
    const payment = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.kind !== 'PAYMENT') throw new NotFoundException('Payment not found');

    const [alreadyAllocated, alreadyRefunded] = await Promise.all([
      tx.paymentAllocation.aggregate({ where: { paymentId, reversedAt: null }, _sum: { amount: true } }),
      tx.payment.aggregate({ where: { refundOfId: paymentId, kind: 'REFUND' }, _sum: { amount: true } }),
    ]);
    let remaining = payment.amount
      .minus(alreadyAllocated._sum.amount ?? ZERO)
      .minus(alreadyRefunded._sum.amount ?? ZERO);
    if (!remaining.greaterThan(0)) {
      throw new ConflictException('Payment has no remaining amount available for allocation');
    }

    const created: { id: string; invoiceId: string; amount: Prisma.Decimal }[] = [];
    for (const invoiceId of invoiceIds) {
      if (!remaining.greaterThan(0)) break;
      const invoice = await tx.invoice.findUnique({
        where: { id: invoiceId },
        include: {
          allocations: { where: { reversedAt: null }, select: { amount: true } },
          creditNotes: { select: { total: true } },
        },
      });
      if (!invoice || !canAccessBranch(staff, invoice.branchId)) continue;
      if (invoice.memberId !== payment.memberId || invoice.currency !== payment.currency) continue;
      const allocated = invoice.allocations.reduce((sum, row) => sum.plus(row.amount), ZERO);
      const credited = invoice.creditNotes.reduce((sum, row) => sum.plus(row.total), ZERO);
      const outstanding = invoice.total.minus(credited).minus(allocated);
      if (!outstanding.greaterThan(0)) continue;
      // SUB-INST-01: with early payment off, an instalment sale settles no more than what is due by today. A payment
      // aimed at it is refused; spread over the member's invoices, the rest stays as credit.
      const cap = await earlyPayCap(tx, invoice.id);
      const open = cap === null ? outstanding : Prisma.Decimal.min(outstanding, cap);
      if (target && cap !== null && open.lessThan(outstanding) && remaining.greaterThan(open)) {
        throw new ConflictException(`Early payment of instalments is turned off: ${fmt(open)} is due now`);
      }
      if (!open.greaterThan(0)) continue;
      const amount = remaining.lessThan(open) ? remaining : open;
      const allocation = await tx.paymentAllocation.create({
        data: { id: randomUUID(), paymentId, invoiceId, amount, createdById: staff.userId },
        select: { id: true, invoiceId: true, amount: true },
      });
      created.push(allocation);
      remaining = remaining.minus(amount);
    }

    if (target && created.length === 0) throw new ConflictException('The selected invoice has no remaining balance');
    if (created.length) {
      await this.audit.record({
        action: 'PAYMENT_ALLOCATED',
        entity: 'payment',
        entityId: paymentId,
        branchId: payment.branchId,
        data: { allocations: created.map((row) => ({ invoiceId: row.invoiceId, amount: fmt(row.amount) })), unallocated: fmt(remaining), currency: payment.currency },
      }, tx);
      for (const row of created) {
        await this.outbox.append(tx, {
          eventType: 'finance.payment.allocation_created', aggregateType: 'payment', aggregateId: paymentId,
          branchId: payment.branchId, currency: payment.currency,
          payload: { allocationId: row.id, paymentId, invoiceId: row.invoiceId, amount: fmt(row.amount), currency: payment.currency },
        });
      }
    }
    return { allocations: created.map((row) => ({ id: row.id, invoiceId: row.invoiceId, amount: fmt(row.amount) })), unallocatedAmount: fmt(remaining), currency: payment.currency };
  }

  async reverseAllocation(staff: StaffContext, allocationId: string): Promise<PaymentAllocationReversalResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "payment_allocations" WHERE "id" = ${allocationId}::uuid FOR UPDATE`;
      const allocation = await tx.paymentAllocation.findUnique({
        where: { id: allocationId },
        include: { invoice: true, payment: true },
      });
      if (!allocation || !canAccessBranch(staff, allocation.invoice.branchId) || !canAccessBranch(staff, allocation.payment.branchId)) {
        throw new NotFoundException('Allocation not found');
      }
      if (allocation.reversedAt) throw new ConflictException('Allocation is already reversed');
      if (allocation.payment.posSaleId || allocation.invoice.posSaleId) {
        throw new ConflictException('A point-of-sale sale is undone by cancelling the sale');
      }
      const reversed = await tx.paymentAllocation.update({
        where: { id: allocationId },
        data: { reversedAt: new Date(), reversedById: staff.userId },
      });
      await this.audit.record({
        action: 'PAYMENT_ALLOCATION_REVERSED',
        entity: 'payment_allocation',
        entityId: allocationId,
        branchId: allocation.payment.branchId,
        data: { paymentId: allocation.paymentId, invoiceId: allocation.invoiceId, amount: fmt(allocation.amount) },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'finance.payment.allocation_reversed', aggregateType: 'payment', aggregateId: allocation.paymentId,
        branchId: allocation.payment.branchId, currency: allocation.payment.currency,
        payload: { allocationId, paymentId: allocation.paymentId, invoiceId: allocation.invoiceId, amount: fmt(allocation.amount), currency: allocation.payment.currency },
      });
      return { id: reversed.id, paymentId: reversed.paymentId, invoiceId: reversed.invoiceId, amount: fmt(reversed.amount), reversedAt: reversed.reversedAt };
    });
  }

  async creditSubscription(
    tx: Tx,
    // SUB-CANCEL-01: amount credits only part of the line (the unused part of a cancelled subscription); left out,
    // the whole remainder is credited as before.
    input: { subscriptionId: string; reason: string; createdById: string; amount?: Prisma.Decimal },
  ) {
    const line = await tx.invoiceLine.findFirst({
      where: { subscriptionId: input.subscriptionId },
      include: { invoice: { include: { branch: true } }, creditLines: true },
    });
    if (!line) return null; // Legacy subscription: caller keeps the historical journal-reversal path.
    await tx.$queryRaw`SELECT 1 FROM "invoices" WHERE "id" = ${line.invoiceId}::uuid FOR UPDATE`;
    const activeAllocationPayments = await tx.paymentAllocation.findMany({
      where: { invoiceId: line.invoiceId, reversedAt: null },
      select: { paymentId: true },
      distinct: ['paymentId'],
    });
    for (const paymentId of activeAllocationPayments.map((row) => row.paymentId).sort()) {
      await tx.$queryRaw`SELECT 1 FROM "payments" WHERE "id" = ${paymentId}::uuid FOR UPDATE`;
    }
    const fresh = await tx.invoiceLine.findUnique({
      where: { id: line.id },
      include: { invoice: { include: { branch: true } }, creditLines: true },
    });
    if (!fresh) throw new NotFoundException('Invoice line not found');
    if (!fresh.taxAmount.isZero()) throw new ConflictException('Tax-bearing credit notes require a configured tax-account policy');
    const alreadyCredited = fresh.creditLines.reduce((sum, row) => sum.plus(row.amount), ZERO);
    const remainder = fresh.lineTotal.minus(alreadyCredited);
    if (!remainder.greaterThan(0)) throw new ConflictException('Invoice line is already fully credited');
    const amount = input.amount === undefined ? remainder : Prisma.Decimal.min(remainder, input.amount);
    if (!amount.greaterThan(0)) throw new ConflictException('A credit note needs an amount above 0');

    const creditNoteId = randomUUID();
    const creditNoteNo = await this.nextNumber(tx, fresh.invoice.branchId, fresh.invoice.branch.code, 'credit_note', 'CN');
    const journalEntryId = await this.ledger.post(tx, {
      branchId: fresh.invoice.branchId,
      currency: fresh.invoice.currency,
      sourceType: 'CREDIT_NOTE',
      sourceId: creditNoteId,
      memo: `credit note for subscription ${input.subscriptionId}: ${input.reason}`,
      createdById: input.createdById,
      lines: [
        { account: fresh.revenueAccount, debit: amount },
        { account: ACCOUNTS.RECEIVABLES, memberId: fresh.invoice.memberId, credit: amount },
      ],
    });
    const note = await tx.creditNote.create({
      data: {
        id: creditNoteId,
        creditNoteNo,
        invoiceId: fresh.invoiceId,
        reason: input.reason,
        total: amount,
        journalEntryId,
        createdById: input.createdById,
        lines: { create: [{ id: randomUUID(), invoiceLineId: fresh.id, amount }] },
      },
    });

    const allCredits = await tx.creditNote.aggregate({ where: { invoiceId: fresh.invoiceId }, _sum: { total: true } });
    const available = fresh.invoice.total.minus(allCredits._sum.total ?? ZERO);
    await this.releaseExcessAllocations(tx, fresh.invoiceId, available, input.createdById, note.id);
    await this.audit.record({
      action: 'CREDIT_NOTE_ISSUED',
      entity: 'credit_note',
      entityId: note.id,
      branchId: fresh.invoice.branchId,
      data: { creditNoteNo, invoiceId: fresh.invoiceId, subscriptionId: input.subscriptionId, amount: fmt(amount), reason: input.reason },
    }, tx);
    await this.outbox.append(tx, {
      eventType: 'finance.credit_note.issued', aggregateType: 'credit_note', aggregateId: note.id,
      branchId: fresh.invoice.branchId, currency: fresh.invoice.currency,
      payload: { creditNoteId: note.id, invoiceId: fresh.invoiceId, total: fmt(amount), currency: fresh.invoice.currency },
    });
    return { id: note.id, creditNoteNo, invoiceId: fresh.invoiceId, amount: fmt(amount), currency: fresh.invoice.currency };
  }

  private async releaseExcessAllocations(tx: Tx, invoiceId: string, available: Prisma.Decimal, actorId: string, creditNoteId: string) {
    const rows = await tx.paymentAllocation.findMany({
      where: { invoiceId, reversedAt: null },
      include: { payment: { select: { branchId: true, currency: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    let allocated = rows.reduce((sum, row) => sum.plus(row.amount), ZERO);
    let excess = allocated.minus(available);
    if (!excess.greaterThan(0)) return;
    for (const row of rows) {
      if (!excess.greaterThan(0)) break;
      await tx.paymentAllocation.update({
        where: { id: row.id },
        data: { reversedAt: new Date(), reversedById: actorId },
      });
      const released = row.amount.lessThan(excess) ? row.amount : excess;
      const retained = row.amount.minus(released);
      if (retained.greaterThan(0)) {
        await tx.paymentAllocation.create({
          data: { id: randomUUID(), paymentId: row.paymentId, invoiceId: row.invoiceId, amount: retained, createdById: actorId },
        });
      }
      await this.audit.record({
        action: 'PAYMENT_ALLOCATION_RELEASED',
        entity: 'payment_allocation',
        entityId: row.id,
        branchId: row.payment.branchId,
        data: { paymentId: row.paymentId, invoiceId, creditNoteId, releasedAmount: fmt(released) },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'finance.payment.allocation_released', aggregateType: 'payment', aggregateId: row.paymentId,
        branchId: row.payment.branchId, currency: row.payment.currency,
        payload: { allocationId: row.id, paymentId: row.paymentId, invoiceId, creditNoteId, releasedAmount: fmt(released), currency: row.payment.currency },
      });
      excess = excess.minus(released);
      allocated = allocated.minus(released);
    }
    if (excess.greaterThan(0)) throw new ConflictException('Could not release excess invoice allocations');
  }

  async list(staff: StaffContext, input: ListInvoicesDto): Promise<InvoicePageResponse> {
    if (input.branchId && !canAccessBranch(staff, input.branchId)) throw new NotFoundException();
    const { page, pageSize, skip, take } = pageWindow(input);
    const where: Prisma.InvoiceWhereInput = {
      ...(input.branchId ? { branchId: input.branchId } : staff.branchScope.kind === 'all' ? {} : { branchId: { in: staff.branchScope.branchIds } }),
      ...(input.memberId ? { memberId: input.memberId } : {}),
      ...(input.from || input.to ? { issueDate: { ...(input.from ? { gte: toDbDate(input.from) } : {}), ...(input.to ? { lte: toDbDate(input.to) } : {}) } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.invoice.count({ where }),
      this.prisma.invoice.findMany({
        where,
        include: {
          member: { select: { id: true, memberNo: true, fullName: true, phone: true } },
          branch: { select: { id: true, code: true, name: true } },
          allocations: { where: { reversedAt: null }, select: { id: true, paymentId: true, amount: true, createdAt: true } },
          creditNotes: { select: { id: true, creditNoteNo: true, total: true, createdAt: true } },
        },
        orderBy: [{ issueDate: 'desc' }, { invoiceNo: 'desc' }],
        skip,
        take,
      }),
    ]);
    return pageResult(rows.map((row) => this.view(row)), total, page, pageSize);
  }

  async get(staff: StaffContext, id: string): Promise<InvoiceDetailResponse> {
    const row = await this.prisma.invoice.findUnique({
      where: { id },
      include: {
        member: { select: { id: true, memberNo: true, fullName: true, phone: true } },
        branch: { select: { id: true, code: true, name: true } },
        lines: { orderBy: { lineNo: 'asc' } },
        allocations: { where: { reversedAt: null }, include: { payment: { select: { id: true, receiptNo: true, amount: true, method: true, paidAt: true } } } },
        creditNotes: { include: { lines: true } },
      },
    });
    if (!row || !canAccessBranch(staff, row.branchId)) throw new NotFoundException();
    return {
      ...this.view(row as unknown as InvoiceWithTotals),
      lines: row.lines.map((line) => ({ id: line.id, lineNo: line.lineNo, kind: line.kind, description: line.description, quantity: fmt(line.quantity), unitPrice: fmt(line.unitPrice), discount: fmt(line.discount), netAmount: fmt(line.netAmount), taxCode: line.taxCode, taxRate: fmt(line.taxRate), taxAmount: fmt(line.taxAmount), lineTotal: fmt(line.lineTotal), revenueAccount: line.revenueAccount, subscriptionId: line.subscriptionId })),
      creditNotes: row.creditNotes.map((note) => ({ id: note.id, creditNoteNo: note.creditNoteNo, reason: note.reason, total: fmt(note.total), createdAt: note.createdAt, lines: note.lines.map((line) => ({ invoiceLineId: line.invoiceLineId, amount: fmt(line.amount) })) })),
      allocations: row.allocations.map((allocation) => ({ id: allocation.id, paymentId: allocation.paymentId, receiptNo: allocation.payment.receiptNo, amount: fmt(allocation.amount), method: allocation.payment.method, paidAt: allocation.payment.paidAt })),
    };
  }

  private view(row: InvoiceWithTotals): InvoiceSummaryResponse {
    const allocated = row.allocations.reduce((sum, allocation) => sum.plus(allocation.amount), ZERO);
    const credited = row.creditNotes.reduce((sum, note) => sum.plus(note.total), ZERO);
    const outstanding = row.total.minus(allocated).minus(credited);
    return {
      id: row.id,
      invoiceNo: row.invoiceNo,
      branchId: row.branchId,
      branch: row.branch,
      memberId: row.memberId,
      member: row.member,
      posSaleId: row.posSaleId,
      source: row.source,
      status: row.status,
      issueDate: fromDbDate(row.issueDate),
      dueDate: fromDbDate(row.dueDate),
      currency: row.currency,
      subtotal: fmt(row.subtotal),
      discountTotal: fmt(row.discountTotal),
      taxTotal: fmt(row.taxTotal),
      total: fmt(row.total),
      allocated: fmt(allocated),
      credited: fmt(credited),
      outstanding: fmt(outstanding),
      isSettled: outstanding.lessThanOrEqualTo(0),
    };
  }

  private async nextNumber(tx: Tx, branchId: string, branchCode: string, kind: string, prefix: string) {
    const rows = await tx.$queryRaw<{ n: number }[]>`
      INSERT INTO "branch_counters" ("branch_id", "kind", "next")
      VALUES (${branchId}::uuid, ${kind}, 2)
      ON CONFLICT ("branch_id", "kind") DO UPDATE SET "next" = "branch_counters"."next" + 1
      RETURNING "next" - 1 AS n`;
    return `${prefix}-${branchCode}-${String(rows[0].n).padStart(6, '0')}`;
  }
}
