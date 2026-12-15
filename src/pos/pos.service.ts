import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { CatalogStatus, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { assertBranch, canAccessBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { formatQuantity } from '../catalog/inventory.rules';
import { InventoryService } from '../catalog/inventory.service';
import { addDays, localMidnightUtc, todayIn } from '../common/dates';
import { fmt, toMoney } from '../common/money';
import { pageWindow } from '../common/pagination';
import { OutboxService } from '../events/outbox.service';
import { FinanceService } from '../finance/finance.service';
import { InvoicesService } from '../finance/invoices.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CancelSaleDto, CreateHeldOrderDto, CreateSaleDto, SaleListQueryDto } from './pos.dto';
import type { PosHeldOrderClaimResponse, PosHeldOrderListResponse, PosHeldOrderResponse, PosSaleAttemptResolution, PosSalePageResponse, PosSaleResponse, PosSaleSummaryResponse } from './pos.response';
import { mergeItems, priceSale } from './pos.rules';

type Tx = Prisma.TransactionClient;

const SALE_TX = { timeout: 20_000, maxWait: 10_000 } as const;

const saleInclude = {
  member: { select: { id: true, memberNo: true, fullName: true } },
  invoice: {
    include: {
      lines: { orderBy: { lineNo: 'asc' as const } },
      creditNotes: { select: { creditNoteNo: true }, orderBy: { createdAt: 'asc' as const } },
    },
  },
  payments: { orderBy: { paidAt: 'asc' as const } },
} satisfies Prisma.PosSaleInclude;

type SaleRow = Prisma.PosSaleGetPayload<{ include: typeof saleInclude }>;
type HeldOrderPayload = {
  lines: { productId: string; name: string; quantity: string }[];
  member: { id: string; memberNo: number; fullName: string } | null;
  discount: { type: 'AMOUNT' | 'PERCENT'; value: string } | null;
  method: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'MOBILE_WALLET';
  reference: string;
};

// The parts of a hold request that define the cart, in a stable form, so a retry can be told apart
// from a different cart sent with the same id. Line order and display names do not matter.
function holdSignature(lines: { productId: string; quantity: string }[], memberId: string | null, discount: { type: string; value: string } | null, method: string, reference: string): string {
  const sorted = [...lines].map((line) => [line.productId, line.quantity]).sort((a, b) => a[0].localeCompare(b[0]));
  return JSON.stringify([sorted, memberId, discount ? [discount.type, discount.value] : null, method, method === 'CASH' ? '' : reference]);
}

function heldOrderSignature(payload: HeldOrderPayload): string {
  return holdSignature(payload.lines, payload.member?.id ?? null, payload.discount, payload.method, payload.reference);
}

function requestSignature(items: { productId: string; quantity: Prisma.Decimal }[], dto: CreateHeldOrderDto): string {
  return holdSignature(
    items.map((item) => ({ productId: item.productId, quantity: formatQuantity(item.quantity) })),
    dto.memberId ?? null,
    dto.discount ? { type: dto.discount.type, value: fmt(toMoney(dto.discount.value)) } : null,
    dto.method,
    dto.reference ?? '',
  );
}

// The member a sale is made for. A cashier without member.read never receives the id of a member saved
// on a held order, so they ask to keep that member (keepHeldMember) and the server reads it from the
// held order being completed. Sending a member id and keepHeldMember together is ambiguous and refused.
export function saleMemberIdFor(
  dto: { memberId?: string; keepHeldMember?: boolean; heldOrderId?: string },
  heldOrderMemberId: string | null,
): string | null {
  if (!dto.keepHeldMember) return dto.memberId ?? null;
  if (dto.memberId) throw new BadRequestException('Send memberId or keepHeldMember, not both');
  if (!dto.heldOrderId) throw new BadRequestException('keepHeldMember needs the heldOrderId of the recovered cart');
  return heldOrderMemberId;
}

function heldOrderMemberId(payload: Prisma.JsonValue): string | null {
  return (payload as unknown as HeldOrderPayload | null)?.member?.id ?? null;
}

const MAX_HELD_ORDERS_PER_BRANCH = 20;
const HELD_ORDER_CLAIM_MS = 2 * 60 * 1000;
const HELD_ORDER_TOMBSTONE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;


// The point of sale owns pos_sales only. Money goes through FinanceService / InvoicesService (and so
// LedgerService), stock through InventoryService, all inside one transaction: a sale either happens
// completely (invoice, payment, stock) or not at all, and a cancellation likewise.
@Injectable()
export class PosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly finance: FinanceService,
    private readonly invoices: InvoicesService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  // The Idempotency-Key is stored on the sale, unique per cashier, inside the sale transaction. The HTTP
  // idempotency layer forgets a key when a request fails, even after the sale committed (for example when
  // reading the result back fails); a retry with the same key then finds this sale here and returns it,
  // so a sale is never made twice.
  async create(staff: StaffContext, dto: CreateSaleDto, idempotencyKey: string): Promise<PosSaleResponse> {
    assertBranch(staff, dto.branchId);
    if (dto.discount && !hasPermission(staff, 'pos.discount', dto.branchId)) {
      throw new ForbiddenException('A discount needs pos.discount in this branch');
    }
    const items = mergeItems(dto.items.map((item) => ({ productId: item.productId, quantity: new Prisma.Decimal(item.quantity) })));
    if (items.some((item) => !item.quantity.greaterThan(0))) throw new BadRequestException('Every quantity must be greater than zero');

    const earlier = await this.saleForKey(staff, idempotencyKey);
    if (earlier) return this.replay(staff, earlier, dto, items);

    let result: { id: string; replayed: boolean };
    try {
      result = await this.sell(staff, dto, items, idempotencyKey);
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
      const raced = await this.saleForKey(staff, idempotencyKey);
      if (!raced) throw error;
      return this.replay(staff, raced, dto, items);
    }
    return result.replayed ? this.replay(staff, result, dto, items) : this.get(staff, result.id);
  }

  // One lock per sale attempt (cashier + Idempotency-Key), held until the transaction ends. The sale and
  // the settling request both take it as their first statement, inside the transaction that does the work,
  // so neither can see the other half done.
  private async lockAttempt(tx: Tx, cashierId: string, idempotencyKey: string): Promise<void> {
    const name = `pos-sale-attempt:${cashierId}:${idempotencyKey}`;
    await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${name}, 0))) AS "attempt_lock"`;
  }

  // Settles a sale attempt whose result the screen does not know (lost response, refused retry, reload).
  // It waits for any request of the same attempt that is still running, then:
  // - if the attempt made a sale, returns it (SOLD);
  // - otherwise records the key as settled (NOT_SOLD). A sale with that key is refused from then on, so a
  //   request that arrives late can never sell after the screen was told it did not.
  // mode 'own': the cashier's own attempt, needing only access to the branch (not pos.sell, which may have
  // been removed since the attempt). mode 'manager': another cashier's attempt, needing pos.cancel there.
  async resolveAttempt(
    actor: StaffContext,
    input: { cashierId: string; idempotencyKey: string; branchId: string },
    mode: 'own' | 'manager',
  ): Promise<PosSaleAttemptResolution> {
    if (!canAccessBranch(actor, input.branchId)) throw new ForbiddenException('No access to this branch');
    return this.prisma.$transaction(async (tx) => {
      await this.lockAttempt(tx, input.cashierId, input.idempotencyKey);
      const where = { cashierId_idempotencyKey: { cashierId: input.cashierId, idempotencyKey: input.idempotencyKey } };
      const sale = await tx.posSale.findUnique({ where, include: saleInclude });
      if (sale) {
        if (sale.branchId !== input.branchId) throw new UnprocessableEntityException('This sale attempt belongs to another branch');
        await this.audit.record({
          action: 'POS_SALE_ATTEMPT_RESOLVED',
          entity: 'pos_sale',
          entityId: sale.id,
          branchId: sale.branchId,
          data: { outcome: 'SOLD', cashierId: input.cashierId, idempotencyKey: input.idempotencyKey, mode },
        }, tx);
        return { outcome: 'SOLD', sale: this.summary(sale, await this.userNames([sale.cashierId])) };
      }
      const settled = await tx.posSaleAttemptVoid.findUnique({ where });
      if (settled) {
        if (settled.branchId !== input.branchId) throw new UnprocessableEntityException('This sale attempt belongs to another branch');
        return { outcome: 'NOT_SOLD', sale: null };
      }
      await tx.posSaleAttemptVoid.create({
        data: { cashierId: input.cashierId, idempotencyKey: input.idempotencyKey, branchId: input.branchId, voidedById: actor.userId },
      });
      await this.audit.record({
        action: 'POS_SALE_ATTEMPT_VOIDED',
        entity: 'pos_sale_attempt',
        branchId: input.branchId,
        data: { outcome: 'NOT_SOLD', cashierId: input.cashierId, idempotencyKey: input.idempotencyKey, mode },
      }, tx);
      return { outcome: 'NOT_SOLD', sale: null };
    }, SALE_TX);
  }

  private saleForKey(staff: StaffContext, idempotencyKey: string) {
    return this.prisma.posSale.findUnique({
      where: { cashierId_idempotencyKey: { cashierId: staff.userId, idempotencyKey } },
      select: { id: true },
    });
  }

  // The same key must describe the same sale; reusing it for a different cart is refused (422), as the
  // HTTP idempotency layer does while it still has the key.
  private async replay(
    staff: StaffContext,
    earlier: { id: string },
    dto: CreateSaleDto,
    items: { productId: string; quantity: Prisma.Decimal }[],
  ): Promise<PosSaleResponse> {
    const sale = await this.get(staff, earlier.id);
    const source = await this.prisma.posSale.findUnique({ where: { id: earlier.id }, select: { heldOrderId: true } });
    const heldOrder = dto.keepHeldMember && dto.heldOrderId
      ? await this.prisma.posHeldOrder.findUnique({ where: { id: dto.heldOrderId }, select: { payload: true } })
      : null;
    const asked = {
      branchId: dto.branchId,
      heldOrderId: dto.heldOrderId ?? null,
      memberId: saleMemberIdFor(dto, heldOrder ? heldOrderMemberId(heldOrder.payload) : null),
      method: dto.method,
      reference: dto.reference ?? null,
      discount: dto.discount ? `${dto.discount.type}:${fmt(toMoney(dto.discount.value))}` : null,
      items: items.map((item) => `${item.productId}:${formatQuantity(item.quantity)}`).sort(),
    };
    const stored = {
      branchId: sale.branchId,
      heldOrderId: source?.heldOrderId ?? null,
      memberId: sale.member?.id ?? null,
      method: sale.method,
      reference: sale.reference ?? null,
      discount: sale.discount ? `${sale.discount.type}:${sale.discount.value}` : null,
      items: sale.lines.map((line) => `${line.productId}:${line.quantity}`).sort(),
    };
    if (JSON.stringify(asked) !== JSON.stringify(stored)) {
      throw new UnprocessableEntityException('This Idempotency-Key was already used for a different sale');
    }
    return sale;
  }

  private async sell(
    staff: StaffContext,
    dto: CreateSaleDto,
    items: { productId: string; quantity: Prisma.Decimal }[],
    idempotencyKey: string,
  ): Promise<{ id: string; replayed: boolean }> {
    return this.prisma.$transaction(async (tx) => {
      // First, under the attempt's lock: a settled attempt never sells, and a committed one is returned.
      await this.lockAttempt(tx, staff.userId, idempotencyKey);
      const attempt = { cashierId_idempotencyKey: { cashierId: staff.userId, idempotencyKey } };
      if (await tx.posSaleAttemptVoid.findUnique({ where: attempt, select: { cashierId: true } })) {
        throw new ConflictException('This sale attempt was settled as not sold; start a new sale');
      }
      const already = await tx.posSale.findUnique({ where: attempt, select: { id: true } });
      if (already) return { id: already.id, replayed: true };

      let recoveryOrder: { id: string; claimToken: string | null; claimedById: string | null; memberId: string | null } | null = null;
      if (dto.heldOrderId || dto.heldOrderClaimToken) {
        if (!dto.heldOrderId || !dto.heldOrderClaimToken) throw new BadRequestException('Both heldOrderId and heldOrderClaimToken are required');
        await this.lockHeldOrder(tx, dto.heldOrderId);
        const candidate = await tx.posHeldOrder.findFirst({ where: { id: dto.heldOrderId, branchId: dto.branchId } });
        if (!candidate || !candidate.consumedAt || candidate.finalizedAt || candidate.claimToken !== dto.heldOrderClaimToken || candidate.claimedById !== staff.userId) {
          throw new ConflictException('This recovered cart is no longer available; reload held orders');
        }
        recoveryOrder = { id: candidate.id, claimToken: candidate.claimToken, claimedById: candidate.claimedById, memberId: heldOrderMemberId(candidate.payload) };
      }

      const branch = await tx.branch.findUnique({ where: { id: dto.branchId } });
      if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
      const memberId = saleMemberIdFor(dto, recoveryOrder?.memberId ?? null);
      const member = memberId ? await this.saleMember(tx, staff, memberId) : null;

      const products = await tx.product.findMany({
        where: { id: { in: items.map((item) => item.productId) } },
        select: { id: true, branchId: true, name: true, price: true, currency: true, status: true, showInPos: true },
      });
      const byId = new Map(products.map((product) => [product.id, product]));
      for (const item of items) {
        const product = byId.get(item.productId);
        if (!product || product.branchId !== branch.id) throw new NotFoundException('Product not found in this branch');
        if (product.status !== CatalogStatus.ACTIVE || !product.showInPos) throw new ConflictException(`${product.name} is not for sale at the point of sale`);
        if (product.currency !== branch.currency) throw new ConflictException(`${product.name} is priced in another currency`);
      }

      let totals;
      try {
        totals = priceSale(
          items.map((item) => ({ ...item, unitPrice: (byId.get(item.productId) as { price: Prisma.Decimal }).price })),
          dto.discount ? { type: dto.discount.type, value: toMoney(dto.discount.value) } : null,
        );
      } catch (error) {
        if (error instanceof RangeError) throw new BadRequestException(error.message);
        throw error;
      }

      const id = randomUUID();
      await tx.posSale.create({
        data: {
          id,
          branchId: branch.id,
          channel: 'IN_BRANCH',
          memberId: member?.id ?? null,
          discountType: dto.discount?.type ?? null,
          discountValue: dto.discount ? toMoney(dto.discount.value) : null,
          cashierId: staff.userId,
          idempotencyKey,
          heldOrderId: recoveryOrder?.id ?? null,
        },
      });
      const names = new Map(products.map((product) => [product.id, product.name]));
      await this.inventory.recordSale(tx, {
        branchId: branch.id,
        saleId: id,
        actorUserId: staff.userId,
        items: items.map((item) => ({ productId: item.productId, quantity: item.quantity, name: names.get(item.productId) ?? '' })),
      });
      const invoice = await this.invoices.issuePosInvoice(tx, {
        saleId: id,
        branchId: branch.id,
        branchCode: branch.code,
        memberId: member?.id ?? null,
        currency: branch.currency,
        issueDate: todayIn(branch.timezone),
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        total: totals.total,
        lines: totals.lines.map((line) => ({ ...line, description: names.get(line.productId) ?? '' })),
        createdById: staff.userId,
      });
      const payment = await this.finance.recordPosPayment(tx, staff, {
        saleId: id,
        branch: { id: branch.id, code: branch.code, currency: branch.currency },
        memberId: member?.id ?? null,
        invoiceId: invoice.id,
        amount: totals.total,
        method: dto.method,
        reference: dto.reference,
      });
      await this.audit.record({
        action: 'POS_SALE_COMPLETED',
        entity: 'pos_sale',
        entityId: id,
        branchId: branch.id,
        data: {
          invoiceNo: invoice.invoiceNo, receiptNo: payment.receiptNo, memberId: member?.id ?? null, method: dto.method,
          total: fmt(totals.total), discountTotal: fmt(totals.discountTotal), currency: branch.currency,
          heldOrderId: recoveryOrder?.id ?? null,
          items: totals.lines.map((line) => ({ productId: line.productId, quantity: formatQuantity(line.quantity), total: fmt(line.total) })),
        },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'pos.sale.completed', aggregateType: 'pos_sale', aggregateId: id,
        branchId: branch.id, currency: branch.currency,
        payload: { saleId: id, invoiceId: invoice.id, paymentId: payment.id, memberId: member?.id ?? null, branchId: branch.id, total: fmt(totals.total), currency: branch.currency },
      });
      // Finalize the recovered cart in the same transaction as the sale, so a second device cannot restore it.
      if (recoveryOrder) {
        await tx.posHeldOrder.update({
          where: { id: recoveryOrder.id },
          data: { finalizedAt: new Date(), finalizedStatus: 'SOLD', finalizedById: staff.userId },
        });
      }
      return { id, replayed: false };
    }, SALE_TX);
  }

  // The staff member first gives the money back outside the system (cash from the drawer, or a card,
  // bank or wallet refund) and then records it here: the request must confirm that (refundConfirmed)
  // and may carry the external refund reference. The cancellation key is stored with the cancellation,
  // so a retry after any failure returns the cancelled sale instead of a conflict, and never refunds twice.
  async cancel(staff: StaffContext, id: string, dto: CancelSaleDto, idempotencyKey: string): Promise<PosSaleResponse> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "pos_sales" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const sale = await tx.posSale.findUnique({ where: { id }, include: { invoice: true, payments: true, branch: true } });
      if (!sale || !canAccessBranch(staff, sale.branchId)) throw new NotFoundException('Sale not found');
      if (sale.status !== 'COMPLETED') {
        if (sale.cancelIdempotencyKey === idempotencyKey && sale.cancelledById === staff.userId) {
          // A retry must describe the same cancellation, as for a sale.
          const originalRefund = sale.payments.find((payment) => payment.kind === 'REFUND');
          if (sale.cancelReason !== dto.reason || (originalRefund?.reference ?? null) !== (dto.refundReference ?? null)) {
            throw new UnprocessableEntityException('This Idempotency-Key was already used for a different cancellation');
          }
          return;
        }
        throw new ConflictException('The sale is already cancelled');
      }
      const payment = sale.payments.find((row) => row.kind === 'PAYMENT');
      if (!sale.invoice || !payment) throw new ConflictException('The sale has no invoice or payment to reverse');

      const credit = await this.invoices.creditPosInvoice(tx, { invoiceId: sale.invoice.id, reason: dto.reason, createdById: staff.userId });
      const refund = await this.finance.refundPosPayment(tx, staff, { paymentId: payment.id, reason: dto.reason, reference: dto.refundReference });
      await this.inventory.reverseSale(tx, { branchId: sale.branchId, saleId: sale.id, actorUserId: staff.userId, note: dto.reason });
      await tx.posSale.update({
        where: { id },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledById: staff.userId, cancelReason: dto.reason, cancelIdempotencyKey: idempotencyKey },
      });
      await this.audit.record({
        action: 'POS_SALE_CANCELLED',
        entity: 'pos_sale',
        entityId: id,
        branchId: sale.branchId,
        data: {
          invoiceNo: sale.invoice.invoiceNo, creditNoteNo: credit.creditNoteNo, refundReceiptNo: refund.receiptNo, amount: fmt(credit.amount),
          reason: dto.reason, refundMethod: payment.method, refundConfirmed: true, refundReference: dto.refundReference ?? null,
        },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'pos.sale.cancelled', aggregateType: 'pos_sale', aggregateId: id,
        branchId: sale.branchId, currency: sale.branch.currency,
        payload: { saleId: id, creditNoteId: credit.id, refundPaymentId: refund.id, branchId: sale.branchId, amount: fmt(credit.amount), currency: sale.branch.currency },
      });
    }, SALE_TX);
    return this.get(staff, id);
  }


  // Held carts are branch-shared operational records. Claims are leases, not sales or reservations.
  private async lockHeldOrder(tx: Tx, id: string): Promise<void> {
    await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${'pos-held-order:' + id}, 0))) AS "held_order_lock"`;
  }

  async listHeldOrders(staff: StaffContext, branchId: string): Promise<PosHeldOrderListResponse> {
    assertBranch(staff, branchId);
    const retentionCutoff = new Date(Date.now() - HELD_ORDER_TOMBSTONE_RETENTION_MS);
    await this.prisma.posHeldOrder.deleteMany({ where: { branchId, consumedAt: { lt: retentionCutoff } } });
    const rows = await this.prisma.posHeldOrder.findMany({
      // Confirmed carts remain visible as recovery candidates until a sale or explicit discard finalizes them.
      where: { branchId, finalizedAt: null },
      // Null consumedAt rows (the 20 active holds) sort first; include every unfinalized recovery tombstone.
      orderBy: [{ consumedAt: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
    });
    const names = await this.userNames(rows.map((row) => row.heldById));
    return { orders: rows.map((row) => this.heldOrderResponse(staff, row, names.get(row.heldById) ?? null)) };
  }

  async createHeldOrder(staff: StaffContext, dto: CreateHeldOrderDto): Promise<PosHeldOrderResponse> {
    assertBranch(staff, dto.branchId);
    if (dto.discount && !hasPermission(staff, 'pos.discount', dto.branchId)) {
      throw new ForbiddenException('A discount needs pos.discount in this branch');
    }
    const items = mergeItems(dto.lines.map((line) => ({ productId: line.productId, quantity: new Prisma.Decimal(line.quantity) })));
    if (items.some((item) => !item.quantity.greaterThan(0))) throw new BadRequestException('Every quantity must be greater than zero');

    const row = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${'pos-held-orders:' + dto.branchId}, 0))) AS "held_order_lock"`;
      const existing = await tx.posHeldOrder.findUnique({ where: { id: dto.id } });
      if (existing) {
        if (existing.branchId !== dto.branchId || existing.heldById !== staff.userId) {
          throw new ConflictException('This held-order id is already in use');
        }
        // A retry after a lost response resends the same id and content and gets the saved order back.
        // The same id with different content is a different request, not a retry.
        if (heldOrderSignature(existing.payload as unknown as HeldOrderPayload) !== requestSignature(items, dto)) {
          throw new ConflictException('This held-order id was already used for a different cart');
        }
        return existing;
      }
      const branch = await tx.branch.findFirst({ where: { id: dto.branchId, isActive: true }, select: { id: true, currency: true } });
      if (!branch) throw new BadRequestException('Unknown or inactive branch');
      const retentionCutoff = new Date(Date.now() - HELD_ORDER_TOMBSTONE_RETENTION_MS);
      await tx.posHeldOrder.deleteMany({ where: { branchId: dto.branchId, consumedAt: { lt: retentionCutoff } } });
      const count = await tx.posHeldOrder.count({ where: { branchId: dto.branchId, consumedAt: null } });
      if (count >= MAX_HELD_ORDERS_PER_BRANCH) throw new ConflictException('This branch has reached its held-order limit');

      const products = await tx.product.findMany({
        where: { id: { in: items.map((item) => item.productId) } },
        select: { id: true, branchId: true, name: true, price: true, currency: true, status: true, showInPos: true },
      });
      const byId = new Map(products.map((product) => [product.id, product]));
      const lines = items.map((item) => {
        const product = byId.get(item.productId);
        if (!product || product.branchId !== dto.branchId) throw new NotFoundException('Product not found in this branch');
        if (product.status !== CatalogStatus.ACTIVE || !product.showInPos) throw new ConflictException(`${product.name} is not for sale at the point of sale`);
        if (product.currency !== branch.currency) throw new ConflictException(`${product.name} is priced in another currency`);
        return { productId: item.productId, name: product.name, quantity: formatQuantity(item.quantity) };
      });

      try {
        priceSale(
          items.map((item) => ({ ...item, unitPrice: (byId.get(item.productId) as { price: Prisma.Decimal }).price })),
          dto.discount ? { type: dto.discount.type, value: toMoney(dto.discount.value) } : null,
        );
      } catch (error) {
        if (error instanceof RangeError) throw new BadRequestException(error.message);
        throw error;
      }

      let member: HeldOrderPayload['member'] = null;
      if (dto.memberId) {
        const found = await tx.member.findUnique({
          where: { id: dto.memberId },
          select: { id: true, memberNo: true, fullName: true, homeBranchId: true, status: true },
        });
        if (!found || !canAccessBranch(staff, found.homeBranchId)) throw new NotFoundException('Member not found');
        if (found.status === 'BLOCKED') throw new ConflictException('This member is blocked');
        member = { id: found.id, memberNo: found.memberNo, fullName: found.fullName };
      }

      const payload: HeldOrderPayload = {
        lines,
        member,
        discount: dto.discount ? { type: dto.discount.type, value: fmt(toMoney(dto.discount.value)) } : null,
        method: dto.method,
        reference: dto.method === 'CASH' ? '' : (dto.reference ?? ''),
      };
      return tx.posHeldOrder.create({
        data: { id: dto.id, branchId: dto.branchId, heldById: staff.userId, payload: payload as Prisma.InputJsonValue },
      });
    }, SALE_TX);
    const names = await this.userNames([row.heldById]);
    return this.heldOrderResponse(staff, row, names.get(row.heldById) ?? null);
  }

  async claimHeldOrder(staff: StaffContext, id: string, branchId: string, claimToken: string): Promise<PosHeldOrderClaimResponse> {
    assertBranch(staff, branchId);
    const row = await this.prisma.$transaction(async (tx) => {
      await this.lockHeldOrder(tx, id);
      const existing = await tx.posHeldOrder.findFirst({ where: { id, branchId } });
      if (!existing) throw new NotFoundException('Held order not found');
      if (existing.finalizedAt) throw new ConflictException('This held order has already been sold or discarded');
      const now = new Date();
      if (existing.claimToken === claimToken && existing.claimedById === staff.userId) {
        return tx.posHeldOrder.update({
          where: { id },
          data: { claimExpiresAt: new Date(now.getTime() + HELD_ORDER_CLAIM_MS) },
        });
      }
      const claimed = await tx.posHeldOrder.updateMany({
        where: {
          id, branchId, finalizedAt: null,
          OR: [{ claimToken: null }, { claimExpiresAt: { lte: now } }],
        },
        data: {
          claimToken,
          claimedById: staff.userId,
          claimExpiresAt: new Date(now.getTime() + HELD_ORDER_CLAIM_MS),
        },
      });
      if (claimed.count !== 1) throw new ConflictException('This held order is being resumed on another device');
      return tx.posHeldOrder.findUniqueOrThrow({ where: { id } });
    }, SALE_TX);
    const names = await this.userNames([row.heldById]);
    return {
      ...this.heldOrderResponse(staff, row, names.get(row.heldById) ?? null),
      claimExpiresAt: row.claimExpiresAt?.toISOString() ?? new Date(Date.now() + HELD_ORDER_CLAIM_MS).toISOString(),
    };
  }

  async confirmHeldOrder(staff: StaffContext, id: string, branchId: string, claimToken: string): Promise<{ confirmed: true }> {
    assertBranch(staff, branchId);
    await this.prisma.$transaction(async (tx) => {
      await this.lockHeldOrder(tx, id);
      const row = await tx.posHeldOrder.findFirst({ where: { id, branchId } });
      if (!row) throw new NotFoundException('Held order not found');
      if (row.finalizedAt || row.claimToken !== claimToken || row.claimedById !== staff.userId) {
        throw new ConflictException('This held-order claim is no longer valid');
      }
      if (!row.consumedAt) {
        await tx.posHeldOrder.update({ where: { id }, data: { consumedAt: new Date() } });
      }
    }, SALE_TX);
    return { confirmed: true };
  }

  async deleteHeldOrder(staff: StaffContext, id: string, branchId: string, claimToken?: string): Promise<void> {
    assertBranch(staff, branchId);
    await this.prisma.$transaction(async (tx) => {
      await this.lockHeldOrder(tx, id);
      const row = await tx.posHeldOrder.findFirst({ where: { id, branchId } });
      if (!row) throw new NotFoundException('Held order not found');
      if (row.finalizedAt) {
        if (row.finalizedStatus === 'DISCARDED' && row.finalizedById === staff.userId && row.claimToken === claimToken) return;
        throw new ConflictException('This held order has already been finalized');
      }
      if (row.consumedAt) {
        if (!claimToken || row.claimToken !== claimToken || row.claimedById !== staff.userId) {
          throw new ConflictException('A valid recovery claim is required to discard this cart');
        }
        await this.audit.record({
          action: 'POS_HELD_ORDER_DISCARDED',
          entity: 'pos_held_order',
          entityId: id,
          branchId,
          data: { heldById: row.heldById, discardedById: staff.userId, recoveryClaim: true },
        }, tx);
        await tx.posHeldOrder.update({ where: { id }, data: { finalizedAt: new Date(), finalizedStatus: 'DISCARDED', finalizedById: staff.userId } });
        return;
      }
      // An unexpired claim blocks others, but not the cashier holding it: when nothing in the order can be
      // sold, the browser keeps its claim token so that cashier can delete the order at once.
      const ownClaim = Boolean(claimToken) && row.claimToken === claimToken && row.claimedById === staff.userId;
      if (!ownClaim && row.claimToken && row.claimExpiresAt && row.claimExpiresAt > new Date()) {
        throw new ConflictException('This held order is being resumed on another device');
      }
      await tx.posHeldOrder.delete({ where: { id } });
    }, SALE_TX);
  }

  // A held order may name a member. Their id, number and name are shown only to a caller who holds
  // member.read in the order's branch; anyone else sees that a member is attached, not who. Such a
  // caller completes the sale with keepHeldMember, and the server takes the member from the held order.
  private heldOrderResponse(
    staff: StaffContext,
    row: { id: string; branchId: string; heldById: string; createdAt: Date; consumedAt: Date | null; finalizedAt: Date | null; payload: Prisma.JsonValue },
    heldByName: string | null,
  ): PosHeldOrderResponse {
    const payload = row.payload as unknown as HeldOrderPayload;
    const canReadMembers = hasPermission(staff, 'member.read', row.branchId);
    const member: PosHeldOrderResponse['member'] = payload.member
      ? canReadMembers
        ? { id: payload.member.id, memberNo: payload.member.memberNo, fullName: payload.member.fullName, hidden: false }
        : { id: null, memberNo: null, fullName: null, hidden: true }
      : null;
    return {
      id: row.id,
      recoveryAvailable: Boolean(row.consumedAt && !row.finalizedAt),
      branchId: row.branchId,
      heldAt: row.createdAt.toISOString(),
      heldBy: { id: row.heldById, name: heldByName },
      lines: payload.lines,
      member,
      discount: payload.discount,
      method: payload.method,
      reference: payload.reference,
    };
  }

    async list(staff: StaffContext, query: SaleListQueryDto): Promise<PosSalePageResponse> {
    assertBranch(staff, query.branchId);
    const branch = await this.prisma.branch.findUnique({ where: { id: query.branchId }, select: { timezone: true } });
    if (!branch) throw new NotFoundException('Branch not found');
    const { page, pageSize, skip, take } = pageWindow(query);
    const q = query.q;
    const memberNo = q && /^\d{1,9}$/.test(q) ? Number(q) : undefined;
    const where: Prisma.PosSaleWhereInput = {
      branchId: query.branchId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: localMidnightUtc(query.from, branch.timezone) } : {}),
              ...(query.to ? { lt: localMidnightUtc(addDays(query.to, 1), branch.timezone) } : {}),
            },
          }
        : {}),
      ...(q
        ? {
            OR: [
              { invoice: { is: { invoiceNo: { contains: q, mode: 'insensitive' } } } },
              { payments: { some: { receiptNo: { contains: q, mode: 'insensitive' } } } },
              { member: { is: { fullName: { contains: q, mode: 'insensitive' } } } },
              { member: { is: { phone: { contains: q } } } },
              ...(memberNo !== undefined ? [{ member: { is: { memberNo } } }] : []),
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.posSale.findMany({ where, include: saleInclude, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip, take }),
      this.prisma.posSale.count({ where }),
    ]);
    const names = await this.userNames(rows.flatMap((row) => [row.cashierId, row.cancelledById]));
    return { items: rows.map((row) => this.summary(row, names)), total, page, pageSize };
  }

  async get(staff: StaffContext, id: string): Promise<PosSaleResponse> {
    const row = await this.prisma.posSale.findUnique({ where: { id }, include: saleInclude });
    if (!row || !canAccessBranch(staff, row.branchId)) throw new NotFoundException('Sale not found');
    const names = await this.userNames([row.cashierId, row.cancelledById]);
    const invoice = row.invoice;
    if (!invoice) throw new NotFoundException('Sale not found');
    const refund = row.payments.find((payment) => payment.kind === 'REFUND');
    return {
      ...this.summary(row, names),
      invoiceId: invoice.id,
      reference: row.payments.find((payment) => payment.kind === 'PAYMENT')?.reference ?? null,
      subtotal: fmt(invoice.subtotal),
      discount: row.discountType && row.discountValue ? { type: row.discountType, value: fmt(row.discountValue) } : null,
      discountTotal: fmt(invoice.discountTotal),
      lines: invoice.lines.map((line) => ({
        productId: line.productId,
        name: line.description,
        quantity: formatQuantity(line.quantity),
        unitPrice: fmt(line.unitPrice),
        discount: fmt(line.discount),
        total: fmt(line.lineTotal),
      })),
      cancellation: row.cancelledAt && row.cancelledById
        ? {
            at: row.cancelledAt.toISOString(),
            by: { id: row.cancelledById, name: names.get(row.cancelledById) ?? null },
            reason: row.cancelReason ?? '',
            creditNoteNo: invoice.creditNotes[0]?.creditNoteNo ?? null,
            refundReceiptNo: refund?.receiptNo ?? null,
          }
        : null,
    };
  }

  private summary(row: SaleRow, names: Map<string, string>): PosSaleSummaryResponse {
    const payment = row.payments.find((item) => item.kind === 'PAYMENT');
    return {
      id: row.id,
      branchId: row.branchId,
      channel: row.channel,
      status: row.status,
      invoiceNo: row.invoice?.invoiceNo ?? '',
      receiptNo: payment?.receiptNo ?? '',
      method: payment?.method ?? 'CASH',
      member: row.member,
      cashier: { id: row.cashierId, name: names.get(row.cashierId) ?? null },
      itemCount: row.invoice?.lines.length ?? 0,
      total: fmt(row.invoice?.total),
      currency: row.invoice?.currency ?? payment?.currency ?? '',
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async saleMember(tx: Tx, staff: StaffContext, memberId: string) {
    const member = await tx.member.findUnique({ where: { id: memberId }, select: { id: true, homeBranchId: true, status: true } });
    if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException('Member not found');
    if (member.status === 'BLOCKED') throw new ConflictException('This member is blocked');
    return member;
  }

  private async userNames(ids: (string | null)[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
    if (!unique.length) return new Map();
    const users = await this.prisma.user.findMany({ where: { id: { in: unique } }, select: { id: true, fullName: true } });
    return new Map(users.filter((user) => user.fullName).map((user) => [user.id, user.fullName as string]));
  }
}
