import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Payment } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { assertBranch, canAccessBranch, type StaffContext } from '../auth/staff-scope';
import { toDbDate } from '../common/dates';
import { fmt, toMoney, ZERO } from '../common/money';
import { pageResult, pageWindow } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { InvoicesService } from './invoices.service';
import { assertMethod } from './payment-methods';
import type { CloseCashSessionDto, CollectPaymentDto, ListCashSessionsDto, ListPaymentsDto, OpenCashSessionDto, RefundDto } from './finance.dto';
import { ACCOUNTS, LedgerService, METHOD_ACCOUNT } from './ledger.service';
import type { CashSessionPageResponse, CashSessionResponse, PaymentCollectionResponse, PaymentDetailResponse, PaymentPageResponse, PaymentRefundResponse, PaymentAllocationResult, PaymentBaseResponse } from './finance.response';

const DAY_MS = 86_400_000;

function paymentView(p: Payment & { member?: { fullName: string; memberNo: number } | null; branch?: { code: string; name: string } | null }): PaymentBaseResponse {
  return {
    id: p.id,
    kind: p.kind,
    receiptNo: p.receiptNo,
    memberId: p.memberId,
    member: p.member ? { fullName: p.member.fullName, memberNo: p.member.memberNo } : undefined,
    posSaleId: p.posSaleId,
    subscriptionId: p.subscriptionId,
    branchId: p.branchId,
    branch: p.branch ? { code: p.branch.code, name: p.branch.name } : undefined,
    cashSessionId: p.cashSessionId,
    refundOfId: p.refundOfId,
    amount: fmt(p.amount),
    currency: p.currency,
    method: p.method,
    reference: p.reference,
    note: p.note,
    receivedById: p.receivedById,
    paidAt: p.paidAt,
  };
}

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly invoices: InvoicesService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  // ---------- Cash sessions (one open drawer per branch) ----------

  async openSession(staff: StaffContext, dto: OpenCashSessionDto): Promise<CashSessionResponse> {
    assertBranch(staff, dto.branchId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const branch = await tx.branch.findUnique({ where: { id: dto.branchId } });
        if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
        const session = await tx.cashSession.create({
          data: { branchId: dto.branchId, openMarker: 'OPEN', openingFloat: toMoney(dto.openingFloat), openedById: staff.userId },
        });
        await this.audit.record({ action: 'CASH_SESSION_OPENED', entity: 'cash_session', entityId: session.id, branchId: dto.branchId, data: { openingFloat: dto.openingFloat } }, tx);
        return this.sessionView(session);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This branch already has an open cash session');
      }
      throw error;
    }
  }

  // Expected cash = opening float + cash taken - cash refunded - cash salaries paid from this drawer
  // (HR-PAYROLL-05, only when the payroll settings say cash salaries come out of the open drawer) - cash expenses paid
  // from this drawer + cash of expenses returned to it (EXP-01; one returned to a later drawer counts there) + other
  // income taken in cash - other income given back (ACC-02, the same way round) - salary advances paid from this drawer +
  // those given back to it (ADV-01) + assets sold for cash - those sales taken back (FIN-PAGES-01).
  // Any difference is posted to cash over/short, so the ledger matches the drawer.
  async closeSession(staff: StaffContext, id: string, dto: CloseCashSessionDto): Promise<CashSessionResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "cash_sessions" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const session = await tx.cashSession.findUnique({ where: { id }, include: { branch: true } });
      if (!session || !canAccessBranch(staff, session.branchId)) throw new NotFoundException();
      if (session.closedAt) throw new ConflictException('Cash session is already closed');

      const sums = await tx.payment.groupBy({ by: ['kind'], where: { cashSessionId: id, method: 'CASH' }, _sum: { amount: true } });
      const taken = sums.find((s) => s.kind === 'PAYMENT')?._sum.amount ?? ZERO;
      const refunded = sums.find((s) => s.kind === 'REFUND')?._sum.amount ?? ZERO;
      const salaries = await tx.payrollSlip.aggregate({ where: { cashSessionId: id }, _sum: { net: true } });
      const spent = await tx.expense.aggregate({ where: { cashSessionId: id }, _sum: { amount: true } });
      const returned = await tx.expense.aggregate({ where: { reversalCashSessionId: id }, _sum: { amount: true } });
      const earned = await tx.otherIncome.aggregate({ where: { cashSessionId: id }, _sum: { amount: true } });
      const givenBack = await tx.otherIncome.aggregate({ where: { reversalCashSessionId: id }, _sum: { amount: true } });
      const advanced = await tx.salaryAdvance.aggregate({ where: { cashSessionId: id }, _sum: { amount: true } });
      const repaid = await tx.salaryAdvance.aggregate({ where: { returnCashSessionId: id }, _sum: { amount: true } });
      const assetsSold = await tx.assetDisposal.aggregate({ where: { cashSessionId: id }, _sum: { amount: true } });
      const assetsBack = await tx.assetDisposal.aggregate({ where: { reversalCashSessionId: id }, _sum: { amount: true } });
      const expected = session.openingFloat.plus(taken).minus(refunded).minus(salaries._sum.net ?? ZERO)
        .minus(spent._sum.amount ?? ZERO).plus(returned._sum.amount ?? ZERO)
        .plus(earned._sum.amount ?? ZERO).minus(givenBack._sum.amount ?? ZERO)
        .minus(advanced._sum.amount ?? ZERO).plus(repaid._sum.amount ?? ZERO)
        .plus(assetsSold._sum.amount ?? ZERO).minus(assetsBack._sum.amount ?? ZERO);
      const counted = toMoney(dto.countedCash);
      const difference = counted.minus(expected);

      if (!difference.isZero()) {
        const abs = difference.abs();
        await this.ledger.post(tx, {
          branchId: session.branchId,
          currency: session.branch.currency,
          sourceType: 'CASH_OVER_SHORT',
          sourceId: id,
          memo: difference.isNegative() ? 'cash short at close' : 'cash over at close',
          createdById: staff.userId,
          lines: difference.isNegative()
            ? [{ account: ACCOUNTS.CASH_OVER_SHORT, debit: abs }, { account: ACCOUNTS.CASH, credit: abs }]
            : [{ account: ACCOUNTS.CASH, debit: abs }, { account: ACCOUNTS.CASH_OVER_SHORT, credit: abs }],
        });
      }
      const closed = await tx.cashSession.update({
        where: { id },
        data: { openMarker: null, expectedCash: expected, countedCash: counted, difference, closedById: staff.userId, closedAt: new Date(), closingNote: dto.note },
      });
      await this.audit.record(
        { action: 'CASH_SESSION_CLOSED', entity: 'cash_session', entityId: id, branchId: session.branchId, data: { expected: fmt(expected), counted: fmt(counted), difference: fmt(difference) } },
        tx,
      );
      await this.outbox.append(tx, {
        eventType: 'finance.cash_session.closed', aggregateType: 'cash_session', aggregateId: id,
        branchId: session.branchId, currency: session.branch.currency,
        payload: { cashSessionId: id, branchId: session.branchId, countedCash: fmt(counted), expectedCash: fmt(expected), difference: fmt(difference), currency: session.branch.currency },
      });
      return this.sessionView(closed);
    });
  }

  async listSessions(staff: StaffContext, dto: ListCashSessionsDto): Promise<CashSessionPageResponse> {
    if (dto.branchId) assertBranch(staff, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const where: Prisma.CashSessionWhereInput = {
      ...(dto.branchId ? { branchId: dto.branchId } : staff.branchScope.kind === 'all' ? {} : { branchId: { in: staff.branchScope.branchIds } }),
      ...(dto.open === 'true' ? { closedAt: null } : {}),
    };
    const [total, sessions] = await Promise.all([
      this.prisma.cashSession.count({ where }),
      this.prisma.cashSession.findMany({ where, orderBy: { openedAt: 'desc' }, skip, take }),
    ]);
    return pageResult(sessions.map((s) => this.sessionView(s)), total, page, pageSize);
  }

  private sessionView(s: Prisma.CashSessionGetPayload<object>): CashSessionResponse {
    return {
      id: s.id,
      branchId: s.branchId,
      isOpen: s.closedAt === null,
      openingFloat: fmt(s.openingFloat),
      openedById: s.openedById,
      openedAt: s.openedAt,
      expectedCash: s.expectedCash ? fmt(s.expectedCash) : null,
      countedCash: s.countedCash ? fmt(s.countedCash) : null,
      difference: s.difference ? fmt(s.difference) : null,
      closedById: s.closedById,
      closedAt: s.closedAt,
      closingNote: s.closingNote,
    };
  }

  // ---------- Payments and refunds ----------

  // Dr cash/card/bank/wallet, Cr member receivables. Cash needs an open drawer.
  // MEM-ADD-001: `db` lets the add-member flow take the payment inside its own transaction.
  async collect(staff: StaffContext, dto: CollectPaymentDto, db?: Prisma.TransactionClient): Promise<PaymentCollectionResponse> {
    assertBranch(staff, dto.branchId);
    const amount = toMoney(dto.amount);
    if (amount.isZero()) throw new BadRequestException('amount must be greater than zero');
    const run = async (tx: Prisma.TransactionClient): Promise<PaymentCollectionResponse> => {
      let targetInvoiceId = dto.invoiceId;
      const [branch, member] = await Promise.all([
        tx.branch.findUnique({ where: { id: dto.branchId } }),
        tx.member.findUnique({ where: { id: dto.memberId }, select: { id: true, fullName: true, memberNo: true, homeBranchId: true } }),
      ]);
      if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
      if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException('Member not found');
      await assertMethod(tx, branch.id, dto.method, dto.reference);
      if (dto.subscriptionId) {
        const sub = await tx.subscription.findUnique({
          where: { id: dto.subscriptionId },
          select: { memberId: true, currency: true, soldAtBranchId: true },
        });
        if (!sub || sub.memberId !== member.id) throw new BadRequestException('Subscription does not belong to this member');
        if (!canAccessBranch(staff, sub.soldAtBranchId)) throw new NotFoundException('Subscription not found');
        if (sub.currency !== branch.currency) {
          throw new BadRequestException('Subscription currency must match the collecting branch currency');
        }
        if (dto.invoiceId) {
          const invoice = await tx.invoice.findUnique({
            where: { id: dto.invoiceId },
            select: { memberId: true, currency: true, branchId: true, lines: { select: { subscriptionId: true } } },
          });
          if (!invoice || !canAccessBranch(staff, invoice.branchId)) throw new NotFoundException('Invoice not found');
          if (
            invoice.memberId !== member.id ||
            invoice.currency !== branch.currency ||
            !invoice.lines.some((line) => line.subscriptionId === dto.subscriptionId)
          ) {
            throw new BadRequestException('Invoice must belong to the selected subscription, member and collecting currency');
          }
        } else {
          // A subscription-linked payment targets that subscription's invoice only.
          // It must not silently FIFO-allocate to another subscription's invoice.
          const subscriptionInvoice = await tx.invoice.findFirst({
            where: {
              memberId: member.id,
              currency: branch.currency,
              status: 'ISSUED',
              lines: { some: { subscriptionId: dto.subscriptionId } },
            },
            orderBy: [{ issueDate: 'asc' }, { invoiceNo: 'asc' }],
            select: { id: true },
          });
          targetInvoiceId = subscriptionInvoice?.id;
        }
      }
      const session =
        dto.method === 'CASH' ? await this.lockOpenCashSession(tx, branch.id) : null;
      if (dto.method === 'CASH' && !session) throw new ConflictException('Open a cash session at this branch before taking cash');

      const paymentId = randomUUID();
      const entryId = await this.ledger.post(tx, {
        branchId: branch.id,
        currency: branch.currency,
        sourceType: 'PAYMENT',
        sourceId: paymentId,
        memo: `payment ${dto.method} from member ${member.memberNo}`,
        createdById: staff.userId,
        lines: [
          { account: METHOD_ACCOUNT[dto.method], debit: amount },
          { account: ACCOUNTS.RECEIVABLES, memberId: member.id, credit: amount },
        ],
      });
      const payment = await tx.payment.create({
        data: {
          id: paymentId,
          kind: 'PAYMENT',
          receiptNo: await this.ledger.nextReceiptNo(tx, branch.id, branch.code),
          memberId: member.id,
          subscriptionId: dto.subscriptionId ?? null,
          branchId: branch.id,
          cashSessionId: session?.id ?? null,
          journalEntryId: entryId,
          amount,
          currency: branch.currency,
          method: dto.method,
          reference: dto.reference,
          note: dto.note,
          receivedById: staff.userId,
        },
        include: { member: { select: { fullName: true, memberNo: true } }, branch: { select: { code: true, name: true } } },
      });
      const allocation = targetInvoiceId
        ? await this.invoices.allocatePayment(tx, staff, payment.id, targetInvoiceId)
        : dto.subscriptionId
          ? { allocations: [], unallocatedAmount: fmt(amount), currency: branch.currency }
          : await this.invoices.allocatePayment(tx, staff, payment.id);
      await this.audit.record(
        { action: 'PAYMENT_COLLECTED', entity: 'payment', entityId: payment.id, branchId: branch.id, data: { amount: fmt(amount), method: dto.method, receiptNo: payment.receiptNo, invoiceId: targetInvoiceId ?? null } },
        tx,
      );
      await this.outbox.append(tx, {
        eventType: 'finance.payment.collected', aggregateType: 'payment', aggregateId: payment.id,
        branchId: branch.id, currency: branch.currency,
        payload: { paymentId: payment.id, memberId: member.id, branchId: branch.id, amount: fmt(amount), currency: branch.currency, method: dto.method },
      });
      return { ...paymentView(payment), ...allocation, memberBalance: fmt(await this.ledger.memberBalance(member.id, branch.currency, tx)), memberBalanceCurrency: branch.currency };
    };
    return db ? run(db) : this.prisma.$transaction(run);
  }

  // Dr member receivables, Cr the original method. Never more than what is left to refund.
  async refund(staff: StaffContext, paymentId: string, dto: RefundDto): Promise<PaymentRefundResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "payments" WHERE "id" = ${paymentId}::uuid FOR UPDATE`;
      const original = await tx.payment.findUnique({ where: { id: paymentId }, include: { branch: true } });
      if (!original || !canAccessBranch(staff, original.branchId)) throw new NotFoundException();
      if (original.kind !== 'PAYMENT') throw new BadRequestException('Only a payment can be refunded');
      if (original.posSaleId || !original.memberId) throw new ConflictException('A point-of-sale payment is refunded by cancelling the sale');
      const memberId = original.memberId;

      const refundable = await this.refundable(tx, original);
      const amount = dto.amount ? toMoney(dto.amount) : refundable;
      if (amount.isZero() || amount.greaterThan(refundable)) {
        throw new ConflictException(`Refund must be between 0.01 and ${fmt(refundable)}`);
      }
      const refund = await this.postRefund(tx, staff, original, amount, dto.reason);
      return { ...paymentView(refund), memberBalance: fmt(await this.ledger.memberBalance(memberId, original.currency, tx)), memberBalanceCurrency: original.currency };
    });
  }

  async allocate(staff: StaffContext, paymentId: string, invoiceId?: string): Promise<PaymentAllocationResult> {
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: paymentId }, select: { id: true, branchId: true, posSaleId: true } });
      if (!payment || !canAccessBranch(staff, payment.branchId)) throw new NotFoundException('Payment not found');
      if (payment.posSaleId) throw new ConflictException('A point-of-sale payment is settled only against its own sale invoice');
      return this.invoices.allocatePayment(tx, staff, paymentId, invoiceId);
    });
  }

  // ---------- Point of sale (called inside the sale's transaction by PosService) ----------

  // The sale payment: Dr the method account, Cr receivables (member or walk-in), allocated in full to the
  // sale invoice. Cash needs an open drawer, so it is counted when the drawer closes.
  async recordPosPayment(
    tx: Prisma.TransactionClient,
    staff: StaffContext,
    input: {
      saleId: string;
      branch: { id: string; code: string; currency: string };
      memberId: string | null;
      invoiceId: string;
      amount: Prisma.Decimal;
      method: Payment['method'];
      reference?: string;
    },
  ): Promise<Payment> {
    await assertMethod(tx, input.branch.id, input.method, input.reference);
    const session = input.method === 'CASH' ? await this.lockOpenCashSession(tx, input.branch.id) : null;
    if (input.method === 'CASH' && !session) throw new ConflictException('Open a cash session at this branch before taking cash');
    const paymentId = randomUUID();
    const entryId = await this.ledger.post(tx, {
      branchId: input.branch.id,
      currency: input.branch.currency,
      sourceType: 'PAYMENT',
      sourceId: paymentId,
      memo: `point-of-sale payment ${input.method}`,
      createdById: staff.userId,
      lines: [
        { account: METHOD_ACCOUNT[input.method], debit: input.amount },
        { account: ACCOUNTS.RECEIVABLES, memberId: input.memberId, credit: input.amount },
      ],
    });
    const payment = await tx.payment.create({
      data: {
        id: paymentId,
        kind: 'PAYMENT',
        receiptNo: await this.ledger.nextReceiptNo(tx, input.branch.id, input.branch.code),
        memberId: input.memberId,
        posSaleId: input.saleId,
        branchId: input.branch.id,
        cashSessionId: session?.id ?? null,
        journalEntryId: entryId,
        amount: input.amount,
        currency: input.branch.currency,
        method: input.method,
        reference: input.reference,
        receivedById: staff.userId,
      },
    });
    const allocation = await this.invoices.allocatePayment(tx, staff, payment.id, input.invoiceId);
    if (allocation.unallocatedAmount !== '0.00') throw new ConflictException('The sale payment must settle its invoice exactly');
    await this.audit.record(
      { action: 'PAYMENT_COLLECTED', entity: 'payment', entityId: payment.id, branchId: input.branch.id, data: { amount: fmt(input.amount), method: input.method, receiptNo: payment.receiptNo, invoiceId: input.invoiceId, posSaleId: input.saleId } },
      tx,
    );
    await this.outbox.append(tx, {
      eventType: 'finance.payment.collected', aggregateType: 'payment', aggregateId: payment.id,
      branchId: input.branch.id, currency: input.branch.currency,
      payload: { paymentId: payment.id, memberId: input.memberId, posSaleId: input.saleId, branchId: input.branch.id, amount: fmt(input.amount), currency: input.branch.currency, method: input.method },
    });
    return payment;
  }

  // SRV-02: money for a service booking, allocated to the booking's invoice. Cash needs an open cash session. The member
  // is null for a walk-in (the payment then carries the booking instead).
  async recordBookingPayment(
    tx: Prisma.TransactionClient,
    staff: StaffContext,
    input: {
      bookingId: string | null;
      // The booking number, or a label for a service sold on its own (SRV-03).
      bookingNo: string;
      branch: { id: string; code: string; currency: string };
      memberId: string | null;
      invoiceId: string;
      amount: Prisma.Decimal;
      method: Payment['method'];
      reference?: string;
    },
  ): Promise<Payment> {
    await assertMethod(tx, input.branch.id, input.method, input.reference);
    const session = input.method === 'CASH' ? await this.lockOpenCashSession(tx, input.branch.id) : null;
    if (input.method === 'CASH' && !session) throw new ConflictException('Open a cash session at this branch before taking cash');
    const paymentId = randomUUID();
    const entryId = await this.ledger.post(tx, {
      branchId: input.branch.id,
      currency: input.branch.currency,
      sourceType: 'PAYMENT',
      sourceId: paymentId,
      memo: `service ${input.bookingNo} payment ${input.method}`,
      createdById: staff.userId,
      lines: [
        { account: METHOD_ACCOUNT[input.method], debit: input.amount },
        { account: ACCOUNTS.RECEIVABLES, memberId: input.memberId, credit: input.amount },
      ],
    });
    const payment = await tx.payment.create({
      data: {
        id: paymentId,
        kind: 'PAYMENT',
        receiptNo: await this.ledger.nextReceiptNo(tx, input.branch.id, input.branch.code),
        memberId: input.memberId,
        serviceBookingId: input.bookingId,
        branchId: input.branch.id,
        cashSessionId: session?.id ?? null,
        journalEntryId: entryId,
        amount: input.amount,
        currency: input.branch.currency,
        method: input.method,
        reference: input.reference,
        receivedById: staff.userId,
      },
    });
    const allocation = await this.invoices.allocatePayment(tx, staff, payment.id, input.invoiceId);
    if (allocation.unallocatedAmount !== '0.00') throw new ConflictException('The amount is more than what is left on the booking');
    await this.audit.record(
      { action: 'PAYMENT_COLLECTED', entity: 'payment', entityId: payment.id, branchId: input.branch.id, data: { amount: fmt(input.amount), method: input.method, receiptNo: payment.receiptNo, invoiceId: input.invoiceId, serviceBookingId: input.bookingId } },
      tx,
    );
    await this.outbox.append(tx, {
      eventType: 'finance.payment.collected', aggregateType: 'payment', aggregateId: payment.id,
      branchId: input.branch.id, currency: input.branch.currency,
      payload: { paymentId: payment.id, memberId: input.memberId, serviceBookingId: input.bookingId, branchId: input.branch.id, amount: fmt(input.amount), currency: input.branch.currency, method: input.method },
    });
    return payment;
  }

  // SRV-02: after a cancelled booking's credit note released its allocation, what is left of one of its payments goes
  // back the same way it came. Returns null when nothing is left to refund.
  async refundBookingPayment(
    tx: Prisma.TransactionClient,
    staff: StaffContext,
    input: { paymentId: string; reason: string },
  ): Promise<Payment | null> {
    await tx.$queryRaw`SELECT 1 FROM "payments" WHERE "id" = ${input.paymentId}::uuid FOR UPDATE`;
    const original = await tx.payment.findUniqueOrThrow({ where: { id: input.paymentId }, include: { branch: true } });
    if (original.kind !== 'PAYMENT' || !original.serviceBookingId) throw new ConflictException('Not a service booking payment');
    const refundable = await this.refundable(tx, original);
    if (!refundable.greaterThan(0)) return null;
    return this.postRefund(tx, staff, original, refundable, input.reason);
  }

  // Cancelling a sale: after its credit note released the allocation, the whole payment goes back the same way.
  async refundPosPayment(
    tx: Prisma.TransactionClient,
    staff: StaffContext,
    input: { paymentId: string; reason: string; reference?: string },
  ): Promise<Payment> {
    await tx.$queryRaw`SELECT 1 FROM "payments" WHERE "id" = ${input.paymentId}::uuid FOR UPDATE`;
    const original = await tx.payment.findUniqueOrThrow({ where: { id: input.paymentId }, include: { branch: true } });
    if (original.kind !== 'PAYMENT' || !original.posSaleId) throw new ConflictException('Not a point-of-sale payment');
    const refundable = await this.refundable(tx, original);
    if (!refundable.equals(original.amount)) throw new ConflictException('The sale payment is not fully refundable');
    return this.postRefund(tx, staff, original, refundable, input.reason, input.reference);
  }

  private async refundable(tx: Prisma.TransactionClient, original: Payment): Promise<Prisma.Decimal> {
    const [already, allocated] = await Promise.all([
      tx.payment.aggregate({ where: { refundOfId: original.id, kind: 'REFUND' }, _sum: { amount: true } }),
      tx.paymentAllocation.aggregate({ where: { paymentId: original.id, reversedAt: null }, _sum: { amount: true } }),
    ]);
    return original.amount.minus(already._sum.amount ?? ZERO).minus(allocated._sum.amount ?? ZERO);
  }

  // The branch's open cash session, locked FOR SHARE for the rest of the transaction. closeSession locks the
  // session FOR UPDATE before it totals the drawer, so the two never interleave:
  // - if a close is in progress, this waits for it and then finds no open session (READ COMMITTED re-checks
  //   closed_at on the committed row), so the cash is refused instead of landing in a closed drawer;
  // - if this comes first, the close waits for this transaction and then counts its cash.
  // FOR SHARE lets cash payments in the same branch run side by side.
  private async lockOpenCashSession(tx: Prisma.TransactionClient, branchId: string): Promise<{ id: string } | null> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "cash_sessions" WHERE "branch_id" = ${branchId}::uuid AND "closed_at" IS NULL FOR SHARE`;
    return rows[0] ?? null;
  }

  // The one refund writer: Dr receivables (the payment's member, or none for a walk-in sale), Cr the original method.
  private async postRefund(
    tx: Prisma.TransactionClient,
    staff: StaffContext,
    original: Payment & { branch: { code: string } },
    amount: Prisma.Decimal,
    reason: string,
    reference?: string,
  ): Promise<Payment> {
    const session =
      original.method === 'CASH' ? await this.lockOpenCashSession(tx, original.branchId) : null;
    if (original.method === 'CASH' && !session) throw new ConflictException('Open a cash session at this branch before refunding cash');

    const refundId = randomUUID();
    const entryId = await this.ledger.post(tx, {
      branchId: original.branchId,
      currency: original.currency,
      sourceType: 'REFUND',
      sourceId: refundId,
      memo: `refund of ${original.receiptNo}: ${reason}`,
      createdById: staff.userId,
      lines: [
        { account: ACCOUNTS.RECEIVABLES, memberId: original.memberId, debit: amount },
        { account: METHOD_ACCOUNT[original.method], credit: amount },
      ],
    });
    const refund = await tx.payment.create({
      data: {
        id: refundId,
        kind: 'REFUND',
        receiptNo: await this.ledger.nextReceiptNo(tx, original.branchId, original.branch.code),
        memberId: original.memberId,
        posSaleId: original.posSaleId,
        // SRV-02: a walk-in booking's refund has no member either.
        serviceBookingId: original.serviceBookingId,
        subscriptionId: original.subscriptionId,
        branchId: original.branchId,
        cashSessionId: session?.id ?? null,
        refundOfId: original.id,
        journalEntryId: entryId,
        amount,
        currency: original.currency,
        method: original.method,
        reference,
        note: reason,
        receivedById: staff.userId,
      },
    });
    await this.audit.record(
      { action: 'PAYMENT_REFUNDED', entity: 'payment', entityId: refund.id, branchId: original.branchId, data: { of: original.id, amount: fmt(amount), reason, ...(original.posSaleId ? { posSaleId: original.posSaleId } : {}) } },
      tx,
    );
    await this.outbox.append(tx, {
      eventType: 'finance.payment.refunded', aggregateType: 'payment', aggregateId: original.id,
      branchId: original.branchId, currency: original.currency,
      payload: { refundPaymentId: refund.id, originalPaymentId: original.id, memberId: original.memberId, branchId: original.branchId, amount: fmt(amount), currency: original.currency },
    });
    return refund;
  }

  async listPayments(staff: StaffContext, dto: ListPaymentsDto): Promise<PaymentPageResponse> {
    if (dto.branchId) assertBranch(staff, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const where: Prisma.PaymentWhereInput = {
      ...(dto.branchId ? { branchId: dto.branchId } : staff.branchScope.kind === 'all' ? {} : { branchId: { in: staff.branchScope.branchIds } }),
      ...(dto.memberId ? { memberId: dto.memberId } : {}),
      ...(dto.from || dto.to
        ? { paidAt: { ...(dto.from ? { gte: toDbDate(dto.from) } : {}), ...(dto.to ? { lt: new Date(toDbDate(dto.to).getTime() + DAY_MS) } : {}) } }
        : {}),
    };
    const [total, payments] = await Promise.all([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({
        where,
        include: { member: { select: { fullName: true, memberNo: true } }, branch: { select: { code: true, name: true } } },
        orderBy: { paidAt: 'desc' },
        skip,
        take,
      }),
    ]);
    return pageResult(payments.map(paymentView), total, page, pageSize);
  }

  async getPayment(staff: StaffContext, id: string): Promise<PaymentDetailResponse> {
    const p = await this.prisma.payment.findUnique({
      where: { id },
      include: {
        member: { select: { fullName: true, memberNo: true } },
        branch: { select: { code: true, name: true } },
        refunds: true,
        allocations: {
          where: { reversedAt: null },
          include: { invoice: { select: { id: true, invoiceNo: true, currency: true } } },
        },
      },
    });
    if (!p || !canAccessBranch(staff, p.branchId)) throw new NotFoundException();
    const allocated = p.allocations.reduce((sum, allocation) => sum.plus(allocation.amount), ZERO);
    const refunded = p.refunds.reduce((sum, refund) => sum.plus(refund.amount), ZERO);
    const unallocated = p.kind === 'PAYMENT' ? p.amount.minus(allocated).minus(refunded) : ZERO;
    return {
      ...paymentView(p),
      unallocatedAmount: fmt(unallocated),
      unallocatedCurrency: p.currency,
      refunds: p.refunds.map((r) => paymentView(r)),
      allocations: p.allocations.map((a) => ({
        id: a.id,
        invoiceId: a.invoiceId,
        invoiceNo: a.invoice.invoiceNo,
        amount: fmt(a.amount),
        currency: a.invoice.currency,
      })),
    };
  }
}
