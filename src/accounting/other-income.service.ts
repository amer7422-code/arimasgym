import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  branchFilter,
  canAccessBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import {
  addDays,
  fromDbDate,
  isDateString,
  toDbDate,
  todayIn,
} from "../common/dates";
import { fmt, toMoney, ZERO } from "../common/money";
import { pageWindow } from "../common/pagination";
import { OutboxService } from "../events/outbox.service";
import { LedgerService, METHOD_ACCOUNT } from "../finance/ledger.service";
import { PrismaService } from "../prisma/prisma.service";
import { loadScreenLayout } from "../screen-layouts/screen-layouts";
import {
  accountName,
  accountNames,
  dbDay,
  loadAccountingSettings,
  loadBranch,
  lockOpenDrawer,
  nextDocumentNo,
  peopleNames,
  type Db,
} from "./accounting.common";
import type {
  IncomeStatus,
  ListIncomeDto,
  RecordIncomeDto,
} from "./accounting.dto";
import type { IncomePageResponse, IncomeResponse } from "./accounting.response";

// ACC-02: money in that is neither a subscription, a shop sale nor a booking: rent of a corner, a sponsor, scrap sold.
//   * It is posted at once: debit the drawer, cards, bank or wallet, credit the income account, through LedgerService. Like an
//     expense, it counts on the day it is recorded and keeps the day it was received beside it.
//   * Cash goes into the branch's open drawer, and closing the drawer expects that much more (FinanceService.closeSession).
//   * Taking it back posts the opposite entry, and cash leaves the drawer open that day.

const INCLUDE = {
  branch: { select: { name: true } },
  account: { select: { code: true, name: true, nameAr: true } },
} satisfies Prisma.OtherIncomeInclude;
type IncomeRow = Prisma.OtherIncomeGetPayload<{ include: typeof INCLUDE }>;

@Injectable()
export class OtherIncomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async list(
    actor: StaffContext,
    dto: ListIncomeDto,
  ): Promise<IncomePageResponse> {
    if (dto.branchId) assertBranch(actor, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const text: Prisma.StringFilter<"OtherIncome"> | null = dto.q
      ? { contains: dto.q, mode: "insensitive" }
      : null;
    const filters: Prisma.OtherIncomeWhereInput = {
      ...(dto.branchId
        ? { branchId: dto.branchId }
        : (branchFilter(actor) as Prisma.OtherIncomeWhereInput)),
      ...(dto.account ? { accountCode: dto.account } : {}),
      ...(dto.method ? { method: dto.method } : {}),
      ...(dto.from || dto.to
        ? {
            receivedOn: {
              ...(dto.from ? { gte: dbDay(dto.from) } : {}),
              ...(dto.to ? { lte: dbDay(dto.to) } : {}),
            },
          }
        : {}),
      ...(text
        ? {
            OR: [
              { incomeNo: text },
              { payer: text },
              { reference: text },
              { note: text },
            ],
          }
        : {}),
    };
    const where = { ...filters, ...(dto.status ? { status: dto.status } : {}) };
    const [total, rows, sums] = await Promise.all([
      this.prisma.otherIncome.count({ where }),
      this.prisma.otherIncome.findMany({
        where,
        include: INCLUDE,
        orderBy: [
          { receivedOn: "desc" },
          { recordedAt: "desc" },
          { id: "asc" },
        ],
        skip,
        take,
      }),
      this.prisma.otherIncome.groupBy({
        by: ["accountCode", "currency"],
        where: { ...filters, status: "POSTED" },
        _sum: { amount: true },
        _count: { _all: true },
      }),
    ]);
    const names = await accountNames(
      this.prisma,
      sums.map((sum) => sum.accountCode),
    );
    const totals = sums
      .sort(
        (a, b) =>
          a.currency.localeCompare(b.currency) ||
          (b._sum.amount ?? ZERO).comparedTo(a._sum.amount ?? ZERO),
      )
      .map((sum) => {
        const name = names.get(sum.accountCode);
        return {
          code: sum.accountCode,
          nameAr: name?.nameAr ?? sum.accountCode,
          nameEn: name?.nameEn ?? sum.accountCode,
          currency: sum.currency,
          amount: fmt(sum._sum.amount),
          count: sum._count._all,
        };
      });
    return {
      items: await this.views(this.prisma, actor, rows),
      total,
      page,
      pageSize,
      totals,
    };
  }

  async record(
    actor: StaffContext,
    dto: RecordIncomeDto,
    now = new Date(),
  ): Promise<IncomeResponse> {
    assertBranch(actor, dto.branchId);
    const amount = toMoney(dto.amount);
    if (amount.isZero())
      throw new BadRequestException("amount must be greater than zero");
    return this.prisma.$transaction(async (tx) => {
      const branch = await loadBranch(tx, dto.branchId);
      if (!branch.isActive)
        throw new BadRequestException("Unknown or inactive branch");
      const settings = await loadAccountingSettings(tx, branch.id);
      if (!settings.incomeEnabled)
        throw new ConflictException(
          "Other income is switched off for this branch (accounting settings)",
        );
      const today = todayIn(branch.timezone, now);
      if (!isDateString(dto.receivedOn))
        throw new BadRequestException("receivedOn is not a real date");
      if (dto.receivedOn > today)
        throw new BadRequestException("Income cannot be dated in the future");
      if (dto.receivedOn < addDays(today, -settings.backdateDays)) {
        throw new BadRequestException(
          `Income can be dated at most ${settings.backdateDays} days ago (accounting settings)`,
        );
      }
      if (
        settings.incomeReferenceRequired &&
        dto.method !== "CASH" &&
        !dto.reference
      ) {
        throw new BadRequestException(
          "A card, bank transfer or wallet payment needs its reference number (accounting settings)",
        );
      }
      const { fields } = await loadScreenLayout(tx, "accounting");
      if (fields.payer === "REQUIRED" && !dto.payer)
        throw new BadRequestException("Write who paid (screen settings)");
      if (fields.incomeNote === "REQUIRED" && !dto.note)
        throw new BadRequestException("Write a note (screen settings)");
      const account = await tx.ledgerAccount.findUnique({
        where: { code: dto.accountCode },
      });
      if (
        !account ||
        account.type !== "REVENUE" ||
        !account.isPosting ||
        !account.isActive ||
        account.isSystem
      ) {
        throw new BadRequestException(
          "Choose one of the other income accounts",
        );
      }

      const id = randomUUID();
      const incomeNo = await nextDocumentNo(tx, branch, "income", "INC");
      const cashSessionId =
        dto.method === "CASH" ? await lockOpenDrawer(tx, branch.id) : null;
      const entryId = await this.ledger.post(tx, {
        branchId: branch.id,
        currency: branch.currency,
        sourceType: "OTHER_INCOME",
        sourceId: id,
        memo: `income ${incomeNo}`,
        createdById: actor.userId,
        lines: [
          { account: METHOD_ACCOUNT[dto.method], debit: amount },
          { account: account.code, credit: amount },
        ],
      });
      await tx.otherIncome.create({
        data: {
          id,
          branchId: branch.id,
          incomeNo,
          accountCode: account.code,
          amount,
          currency: branch.currency,
          method: dto.method,
          payer: dto.payer || null,
          reference: dto.reference || null,
          note: dto.note || null,
          receivedOn: toDbDate(dto.receivedOn),
          recordedById: actor.userId,
          recordedAt: now,
          cashSessionId,
          entryId,
        },
      });
      await this.audit.record(
        {
          action: "OTHER_INCOME_RECORDED",
          entity: "other_income",
          entityId: id,
          branchId: branch.id,
          data: {
            incomeNo,
            accountCode: account.code,
            amount: fmt(amount),
            currency: branch.currency,
            method: dto.method,
            receivedOn: dto.receivedOn,
            journalEntryId: entryId,
          },
        },
        tx,
      );
      await this.outbox.append(tx, {
        eventType: "finance.other_income.posted",
        aggregateType: "other_income",
        aggregateId: id,
        branchId: branch.id,
        currency: branch.currency,
        payload: {
          incomeId: id,
          branchId: branch.id,
          accountCode: account.code,
          amount: fmt(amount),
          currency: branch.currency,
          method: dto.method,
        },
      });
      return this.one(tx, actor, id);
    });
  }

  async reverse(
    actor: StaffContext,
    id: string,
    reason: string,
    now = new Date(),
  ): Promise<IncomeResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "other_incomes" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const row = await tx.otherIncome.findUnique({ where: { id } });
      if (
        !row ||
        !canAccessBranch(actor, row.branchId) ||
        !hasPermission(actor, "accounting.income.reverse", row.branchId)
      )
        throw new NotFoundException("Income not found");
      if (row.status !== "POSTED")
        throw new ConflictException("This income was already reversed");
      const reversalCashSessionId =
        row.method === "CASH" ? await lockOpenDrawer(tx, row.branchId) : null;
      const reversalEntryId = await this.ledger.reverse(
        tx,
        row.entryId,
        "OTHER_INCOME_REVERSAL",
        actor.userId,
        `income ${row.incomeNo} reversed`,
      );
      await tx.otherIncome.update({
        where: { id },
        data: {
          status: "REVERSED",
          reversedById: actor.userId,
          reversedAt: now,
          reversalReason: reason,
          reversalCashSessionId,
          reversalEntryId,
        },
      });
      await this.audit.record(
        {
          action: "OTHER_INCOME_REVERSED",
          entity: "other_income",
          entityId: id,
          branchId: row.branchId,
          data: {
            incomeNo: row.incomeNo,
            amount: fmt(row.amount),
            currency: row.currency,
            method: row.method,
            reason,
            journalEntryId: reversalEntryId,
          },
        },
        tx,
      );
      await this.outbox.append(tx, {
        eventType: "finance.other_income.reversed",
        aggregateType: "other_income",
        aggregateId: id,
        branchId: row.branchId,
        currency: row.currency,
        payload: {
          incomeId: id,
          branchId: row.branchId,
          amount: fmt(row.amount),
          currency: row.currency,
        },
      });
      return this.one(tx, actor, id);
    });
  }

  private async one(
    db: Db,
    actor: StaffContext,
    id: string,
  ): Promise<IncomeResponse> {
    const row = await db.otherIncome.findUniqueOrThrow({
      where: { id },
      include: INCLUDE,
    });
    return (await this.views(db, actor, [row]))[0];
  }

  private async views(
    db: Db,
    actor: StaffContext,
    rows: IncomeRow[],
  ): Promise<IncomeResponse[]> {
    const person = await peopleNames(
      db,
      rows.flatMap((row) => [row.recordedById, row.reversedById]),
    );
    return rows.map((row): IncomeResponse => ({
      id: row.id,
      incomeNo: row.incomeNo,
      branchId: row.branchId,
      branchName: row.branch.name,
      account: accountName(row.account),
      amount: fmt(row.amount),
      currency: row.currency,
      method: row.method,
      payer: row.payer,
      reference: row.reference,
      note: row.note,
      receivedOn: fromDbDate(row.receivedOn),
      status: row.status as IncomeStatus,
      recordedBy: person(row.recordedById),
      recordedAt: row.recordedAt.toISOString(),
      entryId: row.entryId,
      reversedBy: row.reversedById ? person(row.reversedById) : null,
      reversedAt: row.reversedAt?.toISOString() ?? null,
      reversalReason: row.reversalReason,
      actions: {
        reverse:
          row.status === "POSTED" &&
          hasPermission(actor, "accounting.income.reverse", row.branchId),
      },
    }));
  }
}
