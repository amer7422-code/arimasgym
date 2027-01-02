import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import {
  accountName,
  countedAt,
  dbDay,
  ENTRY_DAY,
  loadBranch,
  peopleNames,
  takenBackAt,
  type Db,
  type Tx,
} from "../accounting/accounting.common";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  canAccessBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { fromDbDate, todayIn } from "../common/dates";
import { fmt, ZERO } from "../common/money";
import { pageWindow } from "../common/pagination";
import { ACCOUNTS, LedgerService } from "../finance/ledger.service";
import { PrismaService } from "../prisma/prisma.service";
import type {
  AddStatementLinesDto,
  CreateStatementDto,
  ListStatementsDto,
  MatchLineDto,
  UpdateStatementDto,
} from "./bank.dto";
import type {
  BankOptionsResponse,
  BookLineResponse,
  OffsetGroupResponse,
  StatementDetailResponse,
  StatementPageResponse,
  StatementResponse,
  StatementStatus,
} from "./bank.response";
import {
  autoMatches,
  bankCharge,
  statementFigures,
  sumAmounts,
} from "./bank.rules";

// FIN-PAGES-01: matching the bank, the card company and the wallets with the books.
//   * A statement covers some days of one account at one branch. One is open at a time, and the next begins with the balance the
//     one before ended with, so nothing falls between two.
//   * Each of its lines is tied to one or more lines of the books. Whatever the bank kept is posted as a bank charge through
//     LedgerService; nothing else is posted here, and no entry of the books is ever changed.
//   * Lines of the books that cancel each other out, like a payment and its refund on the same day, are tied together instead.
//   * It closes once its lines explain its balances and every one of them is tied. A difference that is left is written down with
//     the reason.
// The drawer is counted when it is closed, so it is not matched here.

const CHARGE_ACCOUNT = "5300";
const CHARGE = "BANK_CHARGE";
const CHARGE_REVERSAL = "BANK_CHARGE_REVERSAL";
// The most the page lists at once; the figures always count all of them.
const SHOWN = 500;

const STATEMENT_INCLUDE = {
  branch: { select: { timezone: true } },
  account: { select: { code: true, name: true, nameAr: true } },
} satisfies Prisma.BankStatementInclude;
type StatementRow = Prisma.BankStatementGetPayload<{
  include: typeof STATEMENT_INCLUDE;
}>;

interface BookRow {
  id: string;
  entryId: string;
  day: string;
  amount: Prisma.Decimal;
  sourceType: string;
  memo: string | null;
  reference: string | null;
  lineId: string | null;
  groupId: string | null;
}

@Injectable()
export class BankService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
  ) {}

  async options(
    actor: StaffContext,
    branchId: string,
    now = new Date(),
  ): Promise<BankOptionsResponse> {
    assertBranch(actor, branchId);
    const branch = await loadBranch(this.prisma, branchId);
    const [accounts, balances, last] = await Promise.all([
      this.prisma.ledgerAccount.findMany({
        where: {
          isCash: true,
          isPosting: true,
          isActive: true,
          code: { not: ACCOUNTS.CASH },
        },
        orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
      }),
      this.prisma.$queryRaw<Array<{ code: string; balance: Prisma.Decimal }>>`
        SELECT jl."account_code" AS "code", SUM(jl."debit" - jl."credit") AS "balance"
        FROM "journal_lines" jl
        INNER JOIN "journal_entries" je ON je."id" = jl."entry_id"
        INNER JOIN "ledger_accounts" la ON la."code" = jl."account_code"
        WHERE je."branch_id" = ${branchId}::uuid AND je."currency" = ${branch.currency} AND la."is_cash"
        GROUP BY jl."account_code"`,
      this.prisma.bankStatement.findMany({
        where: { branchId },
        orderBy: [{ accountCode: "asc" }, { endsOn: "desc" }],
        distinct: ["accountCode"],
      }),
    ]);
    const balanceOf = new Map(balances.map((row) => [row.code, row.balance]));
    const lastOf = new Map(last.map((row) => [row.accountCode, row]));
    return {
      branchId,
      branchName: branch.name,
      currency: branch.currency,
      today: todayIn(branch.timezone, now),
      accounts: accounts.map((account) => {
        const previous = lastOf.get(account.code);
        return {
          ...accountName(account),
          balance: fmt(balanceOf.get(account.code)),
          last: previous
            ? {
                id: previous.id,
                endsOn: fromDbDate(previous.endsOn),
                closingBalance: fmt(previous.closingBalance),
                status: previous.status as StatementStatus,
              }
            : null,
        };
      }),
      can: { reconcile: hasPermission(actor, "bank.reconcile", branchId) },
    };
  }

  async list(
    actor: StaffContext,
    dto: ListStatementsDto,
  ): Promise<StatementPageResponse> {
    assertBranch(actor, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const where: Prisma.BankStatementWhereInput = {
      branchId: dto.branchId,
      ...(dto.account ? { accountCode: dto.account } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.bankStatement.count({ where }),
      this.prisma.bankStatement.findMany({
        where,
        include: STATEMENT_INCLUDE,
        orderBy: [{ endsOn: "desc" }, { accountCode: "asc" }, { id: "asc" }],
        skip,
        take,
      }),
    ]);
    return { items: await this.views(rows), total, page, pageSize };
  }

  async get(
    actor: StaffContext,
    id: string,
    justMatched: number | null = null,
  ): Promise<StatementDetailResponse> {
    const row = await this.load(this.prisma, actor, id, "bank.read");
    const first = await this.firstDayOf(this.prisma, row);
    const open = row.status === "OPEN";
    const endsOn = fromDbDate(row.endsOn);
    const inStatement = Prisma.sql`m."statement_id" = ${id}::uuid`;
    const waiting = Prisma.sql`${ENTRY_DAY} >= ${first}::date AND (m."journal_line_id" IS NULL OR ms."ends_on" > ${endsOn}::date)
      ${open ? Prisma.empty : Prisma.sql`AND ${ENTRY_DAY} <= ${endsOn}::date`}`;
    const [[view], lines, settled, listed, sums, later] = await Promise.all([
      this.views([row]),
      this.prisma.bankStatementLine.findMany({
        where: { statementId: id },
        orderBy: { lineNo: "asc" },
      }),
      this.bookRows(this.prisma, row, inStatement),
      this.bookRows(this.prisma, row, waiting, SHOWN + 1),
      this.sums(row, first, endsOn),
      this.prisma.bankStatement.count({
        where: {
          branchId: row.branchId,
          accountCode: row.accountCode,
          endsOn: { gt: row.endsOn },
        },
      }),
    ]);
    const byLine = new Map<string, BookRow[]>();
    const byGroup = new Map<string, BookRow[]>();
    for (const entry of settled) {
      const target = entry.lineId ? byLine : byGroup;
      const key = entry.lineId ?? entry.groupId ?? "";
      target.set(key, [...(target.get(key) ?? []), entry]);
    }
    const unmatched = lines.filter((line) => !byLine.has(line.id));
    const figures = statementFigures({
      opening: row.openingBalance,
      closing: row.closingBalance,
      lines: sumAmounts(lines),
      unmatchedLines: sumAmounts(unmatched),
      outstanding: sums.outstanding,
      book: sums.book,
    });
    const reconciles = hasPermission(actor, "bank.reconcile", row.branchId);
    const bookView = (entry: BookRow): BookLineResponse => ({
      id: entry.id,
      entryId: entry.entryId,
      day: entry.day,
      amount: fmt(entry.amount),
      sourceType: entry.sourceType,
      memo: entry.memo,
      reference: entry.reference,
      afterStatement: entry.day > endsOn,
    });
    return {
      ...view,
      lines: lines.map((line) => {
        const entries = byLine.get(line.id) ?? [];
        const charge = entries.find(
          (entry) => entry.entryId === line.chargeEntryId,
        );
        return {
          id: line.id,
          lineNo: line.lineNo,
          bookedOn: fromDbDate(line.bookedOn),
          description: line.description,
          reference: line.reference,
          amount: fmt(line.amount),
          matched: entries.length > 0,
          entries: entries.filter((entry) => entry !== charge).map(bookView),
          charge: charge
            ? { entryId: charge.entryId, amount: fmt(charge.amount.abs()) }
            : null,
        };
      }),
      outstanding: listed.slice(0, SHOWN).map(bookView),
      moreOutstanding: listed.length > SHOWN,
      offsets: [...byGroup].flatMap(
        ([groupId, entries]): OffsetGroupResponse[] =>
          entries.some((entry) => entry.sourceType === CHARGE_REVERSAL)
            ? []
            : [{ id: groupId, entries: entries.map(bookView) }],
      ),
      figures: {
        linesTotal: fmt(sumAmounts(lines)),
        missing: fmt(figures.missing),
        unmatchedLines: unmatched.length,
        unmatchedTotal: fmt(sumAmounts(unmatched)),
        outstandingTotal: fmt(sums.outstanding),
        bookBalance: fmt(sums.book),
        expected: fmt(figures.expected),
        difference: fmt(figures.difference),
      },
      justMatched,
      actions: {
        edit: open && reconciles,
        editOpening: open && reconciles && first === fromDbDate(row.startsOn),
        close:
          open &&
          reconciles &&
          figures.missing.isZero() &&
          unmatched.length === 0,
        reopen: !open && reconciles && later === 0,
        remove: open && reconciles && byLine.size === 0,
      },
    };
  }

  // ---------- Statements ----------

  async create(
    actor: StaffContext,
    dto: CreateStatementDto,
    now = new Date(),
  ): Promise<StatementDetailResponse> {
    assertBranch(actor, dto.branchId);
    const startsOn = dbDay(dto.startsOn);
    const endsOn = dbDay(dto.endsOn);
    if (endsOn < startsOn)
      throw new BadRequestException("It cannot end before it starts");
    const opening = new Prisma.Decimal(dto.openingBalance);
    const closing = new Prisma.Decimal(dto.closingBalance);
    const id = await this.prisma.$transaction(async (tx) => {
      const branch = await loadBranch(tx, dto.branchId);
      if (!branch.isActive)
        throw new BadRequestException("Unknown or inactive branch");
      if (dto.endsOn > todayIn(branch.timezone, now))
        throw new BadRequestException("A statement cannot end in the future");
      const account = await tx.ledgerAccount.findUnique({
        where: { code: dto.accountCode },
      });
      if (
        !account?.isCash ||
        !account.isPosting ||
        !account.isActive ||
        account.code === ACCOUNTS.CASH
      )
        throw new BadRequestException(
          "Choose a bank, card or wallet account; the drawer is counted when it is closed",
        );
      await this.lockAccount(tx, branch.id, account.code);
      const previous = await tx.bankStatement.findFirst({
        where: { branchId: branch.id, accountCode: account.code },
        orderBy: { endsOn: "desc" },
      });
      if (previous?.status === "OPEN")
        throw new ConflictException(
          "Close the open statement of this account first",
        );
      if (previous && startsOn <= previous.endsOn)
        throw new ConflictException(
          `This account is matched up to ${fromDbDate(previous.endsOn)}; start after it`,
        );
      if (previous && !previous.closingBalance.equals(opening))
        throw new ConflictException(
          `The last statement ended with ${fmt(previous.closingBalance)}; this one starts with the same balance`,
        );
      const created = await tx.bankStatement.create({
        data: {
          branchId: branch.id,
          accountCode: account.code,
          startsOn,
          endsOn,
          currency: branch.currency,
          openingBalance: opening,
          closingBalance: closing,
          note: dto.note || null,
          createdById: actor.userId,
          createdAt: now,
        },
      });
      await this.record(tx, "BANK_STATEMENT_CREATED", created.id, branch.id, {
        accountCode: account.code,
        startsOn: dto.startsOn,
        endsOn: dto.endsOn,
        openingBalance: fmt(opening),
        closingBalance: fmt(closing),
        currency: branch.currency,
      });
      return created.id;
    });
    return this.get(actor, id);
  }

  async update(
    actor: StaffContext,
    id: string,
    dto: UpdateStatementDto,
  ): Promise<StatementDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockOpen(tx, actor, id);
      if (
        dto.openingBalance !== undefined &&
        (await this.firstDayOf(tx, row)) !== fromDbDate(row.startsOn)
      )
        throw new ConflictException(
          "It begins with the balance the statement before it ended with",
        );
      await tx.bankStatement.update({
        where: { id },
        data: {
          ...(dto.openingBalance !== undefined
            ? { openingBalance: new Prisma.Decimal(dto.openingBalance) }
            : {}),
          ...(dto.closingBalance !== undefined
            ? { closingBalance: new Prisma.Decimal(dto.closingBalance) }
            : {}),
          ...(dto.note !== undefined ? { note: dto.note || null } : {}),
        },
      });
      await this.record(tx, "BANK_STATEMENT_UPDATED", id, row.branchId, {
        before: {
          openingBalance: fmt(row.openingBalance),
          closingBalance: fmt(row.closingBalance),
        },
        changes: { ...dto },
      });
    });
    return this.get(actor, id);
  }

  // Opened by mistake. Nothing was tied yet, so nothing but the statement goes.
  async remove(actor: StaffContext, id: string): Promise<{ removed: true }> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lockOpen(tx, actor, id);
      if (
        (await tx.bankMatch.count({
          where: { statementId: id, lineId: { not: null } },
        })) > 0
      )
        throw new ConflictException("Untie its lines first");
      await tx.bankMatch.deleteMany({ where: { statementId: id } });
      const lines = await tx.bankStatementLine.deleteMany({
        where: { statementId: id },
      });
      await tx.bankStatement.delete({ where: { id } });
      await this.record(tx, "BANK_STATEMENT_REMOVED", id, row.branchId, {
        accountCode: row.accountCode,
        startsOn: fromDbDate(row.startsOn),
        endsOn: fromDbDate(row.endsOn),
        lines: lines.count,
      });
      return { removed: true };
    });
  }

  // ---------- Its lines ----------

  async addLines(
    actor: StaffContext,
    id: string,
    dto: AddStatementLinesDto,
  ): Promise<StatementDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockOpen(tx, actor, id);
      const last = await tx.bankStatementLine.aggregate({
        where: { statementId: id },
        _max: { lineNo: true },
      });
      const from = (last._max.lineNo ?? 0) + 1;
      const data = dto.lines.map((line, index) => {
        const bookedOn = dbDay(line.bookedOn);
        const amount = new Prisma.Decimal(line.amount);
        if (bookedOn < row.startsOn || bookedOn > row.endsOn)
          throw new BadRequestException(
            `Line ${index + 1} is dated outside the statement`,
          );
        if (amount.isZero())
          throw new BadRequestException(`Line ${index + 1} has no amount`);
        return {
          statementId: id,
          lineNo: from + index,
          bookedOn,
          description: line.description || null,
          reference: line.reference || null,
          amount,
        };
      });
      await tx.bankStatementLine.createMany({ data });
      await this.record(tx, "BANK_LINES_ADDED", id, row.branchId, {
        count: data.length,
        total: fmt(sumAmounts(data)),
      });
    });
    return this.get(actor, id);
  }

  async removeLine(
    actor: StaffContext,
    id: string,
    lineId: string,
  ): Promise<StatementDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockOpen(tx, actor, id);
      const line = await this.line(tx, id, lineId);
      if (line._count.matches > 0)
        throw new ConflictException("Untie this line first");
      await tx.bankStatementLine.delete({ where: { id: lineId } });
      await this.record(tx, "BANK_LINE_REMOVED", id, row.branchId, {
        lineNo: line.lineNo,
        bookedOn: fromDbDate(line.bookedOn),
        amount: fmt(line.amount),
      });
    });
    return this.get(actor, id);
  }

  // ---------- Tying ----------

  async match(
    actor: StaffContext,
    id: string,
    lineId: string,
    dto: MatchLineDto,
    now = new Date(),
  ): Promise<StatementDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockOpen(tx, actor, id);
      const line = await this.line(tx, id, lineId);
      if (line._count.matches > 0)
        throw new ConflictException("This line is already tied");
      const entries = await this.freeEntries(tx, row, dto.entries);
      const kept = bankCharge(line.amount, sumAmounts(entries));
      if (kept === null)
        throw new BadRequestException(
          "The bank shows more than these entries; choose the ones that are missing",
        );
      if (!kept.isZero() && !dto.charge)
        throw new BadRequestException(
          `The two sides differ by ${fmt(kept)}; choose other entries or record it as a bank charge`,
        );
      if (kept.isZero() && entries.length === 0)
        throw new BadRequestException("Choose what this line is in the books");
      const tied = entries.map((entry) => entry.id);
      if (!kept.isZero())
        tied.push(await this.postCharge(tx, actor, row, line, kept, now));
      await tx.bankMatch.createMany({
        data: tied.map((journalLineId) => ({
          journalLineId,
          statementId: id,
          lineId,
          matchedById: actor.userId,
          matchedAt: now,
        })),
      });
      await this.record(tx, "BANK_LINE_MATCHED", id, row.branchId, {
        lineNo: line.lineNo,
        amount: fmt(line.amount),
        entries: entries.length,
        charge: fmt(kept),
      });
    });
    return this.get(actor, id);
  }

  async unmatch(
    actor: StaffContext,
    id: string,
    lineId: string,
    now = new Date(),
  ): Promise<StatementDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockOpen(tx, actor, id);
      const line = await this.line(tx, id, lineId);
      if (line._count.matches === 0)
        throw new ConflictException("This line is not tied");
      await tx.bankMatch.deleteMany({ where: { lineId } });
      if (line.chargeEntryId)
        await this.takeChargeBack(tx, actor, row, line.chargeEntryId, now);
      await tx.bankStatementLine.update({
        where: { id: lineId },
        data: { chargeEntryId: null },
      });
      await this.record(tx, "BANK_LINE_UNMATCHED", id, row.branchId, {
        lineNo: line.lineNo,
        amount: fmt(line.amount),
        chargeTakenBack: Boolean(line.chargeEntryId),
      });
    });
    return this.get(actor, id);
  }

  async autoMatch(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<StatementDetailResponse> {
    const matched = await this.prisma.$transaction(async (tx) => {
      const row = await this.lockOpen(tx, actor, id);
      const first = await this.firstDayOf(tx, row);
      const [lines, entries] = await Promise.all([
        tx.bankStatementLine.findMany({
          where: { statementId: id, matches: { none: {} } },
          orderBy: { lineNo: "asc" },
        }),
        this.bookRows(
          tx,
          row,
          Prisma.sql`m."journal_line_id" IS NULL AND ${ENTRY_DAY} >= ${first}::date`,
        ),
      ]);
      const pairs = autoMatches(
        lines.map((line) => ({
          id: line.id,
          day: fromDbDate(line.bookedOn),
          amount: line.amount,
          reference: line.reference,
        })),
        entries,
      );
      if (pairs.length === 0) return 0;
      await tx.bankMatch.createMany({
        data: pairs.map((pair) => ({
          journalLineId: pair.bookId,
          statementId: id,
          lineId: pair.lineId,
          matchedById: actor.userId,
          matchedAt: now,
        })),
      });
      await this.record(tx, "BANK_AUTO_MATCHED", id, row.branchId, {
        count: pairs.length,
      });
      return pairs.length;
    });
    return this.get(actor, id, matched);
  }

  async offset(
    actor: StaffContext,
    id: string,
    entryIds: readonly string[],
    now = new Date(),
  ): Promise<StatementDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockOpen(tx, actor, id);
      const entries = await this.freeEntries(tx, row, entryIds);
      if (!sumAmounts(entries).isZero())
        throw new BadRequestException("These entries do not cancel out");
      await this.tieTogether(
        tx,
        actor,
        id,
        entries.map((entry) => entry.id),
        now,
      );
      await this.record(tx, "BANK_ENTRIES_OFFSET", id, row.branchId, {
        entries: entries.length,
      });
    });
    return this.get(actor, id);
  }

  async undoOffset(
    actor: StaffContext,
    id: string,
    groupId: string,
  ): Promise<StatementDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockOpen(tx, actor, id);
      const gone = await tx.bankMatch.deleteMany({
        where: { statementId: id, groupId },
      });
      if (gone.count === 0) throw new NotFoundException("Nothing tied here");
      await this.record(tx, "BANK_OFFSET_UNDONE", id, row.branchId, {
        entries: gone.count,
      });
    });
    return this.get(actor, id);
  }

  // ---------- Closing ----------

  async close(
    actor: StaffContext,
    id: string,
    note: string | undefined,
    now = new Date(),
  ): Promise<StatementDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockOpen(tx, actor, id);
      const first = await this.firstDayOf(tx, row);
      const [lines, untied, sums] = await Promise.all([
        tx.bankStatementLine.findMany({
          where: { statementId: id },
          select: { amount: true },
        }),
        tx.bankStatementLine.count({
          where: { statementId: id, matches: { none: {} } },
        }),
        this.sums(row, first, fromDbDate(row.endsOn), tx),
      ]);
      const figures = statementFigures({
        opening: row.openingBalance,
        closing: row.closingBalance,
        lines: sumAmounts(lines),
        unmatchedLines: ZERO,
        outstanding: sums.outstanding,
        book: sums.book,
      });
      if (!figures.missing.isZero())
        throw new ConflictException(
          `The lines leave ${fmt(figures.missing)} between its two balances unexplained`,
        );
      if (untied > 0)
        throw new ConflictException(`${untied} of its lines are not tied yet`);
      if (!figures.difference.isZero() && !note)
        throw new BadRequestException(
          `A difference of ${fmt(figures.difference)} is left; write why`,
        );
      await tx.bankStatement.update({
        where: { id },
        data: {
          status: "CLOSED",
          closedById: actor.userId,
          closedAt: now,
          closeNote: note || null,
          difference: figures.difference,
        },
      });
      await this.record(tx, "BANK_STATEMENT_CLOSED", id, row.branchId, {
        accountCode: row.accountCode,
        endsOn: fromDbDate(row.endsOn),
        closingBalance: fmt(row.closingBalance),
        difference: fmt(figures.difference),
        note: note || null,
      });
    });
    return this.get(actor, id);
  }

  async reopen(
    actor: StaffContext,
    id: string,
    reason: string,
  ): Promise<StatementDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, actor, id);
      if (row.status !== "CLOSED")
        throw new ConflictException("This statement is open");
      if (
        (await tx.bankStatement.count({
          where: {
            branchId: row.branchId,
            accountCode: row.accountCode,
            endsOn: { gt: row.endsOn },
          },
        })) > 0
      )
        throw new ConflictException(
          "Only the latest statement of an account can be opened again",
        );
      await tx.bankStatement.update({
        where: { id },
        data: {
          status: "OPEN",
          closedById: null,
          closedAt: null,
          closeNote: null,
          difference: null,
        },
      });
      await this.record(tx, "BANK_STATEMENT_REOPENED", id, row.branchId, {
        accountCode: row.accountCode,
        endsOn: fromDbDate(row.endsOn),
        reason,
      });
    });
    return this.get(actor, id);
  }

  // ---------- Parts ----------

  private async load(
    db: Db,
    actor: StaffContext,
    id: string,
    permission: "bank.read" | "bank.reconcile",
  ): Promise<StatementRow> {
    const row = await db.bankStatement.findUnique({
      where: { id },
      include: STATEMENT_INCLUDE,
    });
    if (
      !row ||
      !canAccessBranch(actor, row.branchId) ||
      !hasPermission(actor, permission, row.branchId)
    )
      throw new NotFoundException("Statement not found");
    return row;
  }

  // One person at a time changes an account's statements; the row is read again once it is theirs.
  private async lock(
    tx: Tx,
    actor: StaffContext,
    id: string,
  ): Promise<StatementRow> {
    const row = await this.load(tx, actor, id, "bank.reconcile");
    await this.lockAccount(tx, row.branchId, row.accountCode);
    return this.load(tx, actor, id, "bank.reconcile");
  }

  private async lockOpen(
    tx: Tx,
    actor: StaffContext,
    id: string,
  ): Promise<StatementRow> {
    const row = await this.lock(tx, actor, id);
    if (row.status !== "OPEN")
      throw new ConflictException("This statement is closed");
    return row;
  }

  private async lockAccount(
    tx: Tx,
    branchId: string,
    accountCode: string,
  ): Promise<void> {
    await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`bank:${branchId}:${accountCode}`}, 0))) AS "bank_lock"`;
  }

  private async line(tx: Tx, statementId: string, lineId: string) {
    const line = await tx.bankStatementLine.findUnique({
      where: { id: lineId },
      include: { _count: { select: { matches: true } } },
    });
    if (!line || line.statementId !== statementId)
      throw new NotFoundException("Line not found");
    return line;
  }

  // Matching an account starts with its first statement. What the books hold from before is already in that opening balance.
  private async firstDayOf(
    db: Db,
    row: Pick<StatementRow, "branchId" | "accountCode" | "startsOn">,
  ): Promise<string> {
    const first = await db.bankStatement.aggregate({
      where: { branchId: row.branchId, accountCode: row.accountCode },
      _min: { startsOn: true },
    });
    return fromDbDate(first._min.startsOn ?? row.startsOn);
  }

  private async freeEntries(
    tx: Tx,
    row: StatementRow,
    ids: readonly string[],
  ): Promise<BookRow[]> {
    if (ids.length === 0) return [];
    const first = await this.firstDayOf(tx, row);
    const entries = await this.bookRows(
      tx,
      row,
      Prisma.sql`jl."id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
        AND m."journal_line_id" IS NULL AND ${ENTRY_DAY} >= ${first}::date`,
    );
    if (entries.length !== ids.length)
      throw new ConflictException(
        "An entry is already tied or is not of this account; read the page again",
      );
    return entries;
  }

  private async bookRows(
    db: Db,
    row: StatementRow,
    where: Prisma.Sql,
    limit?: number,
  ): Promise<BookRow[]> {
    return db.$queryRaw<BookRow[]>`
      SELECT jl."id", je."id" AS "entryId", ${ENTRY_DAY}::text AS "day", jl."debit" - jl."credit" AS "amount",
        je."source_type" AS "sourceType", je."memo",
        COALESCE(p."reference", e."reference", er."reference", oi."reference", ad."reference") AS "reference",
        m."line_id" AS "lineId", m."group_id" AS "groupId"
      FROM "journal_lines" jl
      INNER JOIN "journal_entries" je ON je."id" = jl."entry_id"
      INNER JOIN "branches" b ON b."id" = je."branch_id"
      LEFT JOIN "payments" p ON p."journal_entry_id" = je."id"
      LEFT JOIN "expenses" e ON e."entry_id" = je."id"
      LEFT JOIN "expenses" er ON er."reversal_entry_id" = je."id"
      LEFT JOIN "other_incomes" oi ON oi."entry_id" = je."id"
      LEFT JOIN "asset_disposals" ad ON ad."entry_id" = je."id"
      LEFT JOIN "bank_matches" m ON m."journal_line_id" = jl."id"
      LEFT JOIN "bank_statements" ms ON ms."id" = m."statement_id"
      WHERE je."branch_id" = ${row.branchId}::uuid AND je."currency" = ${row.currency}
        AND jl."account_code" = ${row.accountCode} AND jl."debit" <> jl."credit" AND ${where}
      ORDER BY 3, je."posted_at", jl."id"
      ${limit === undefined ? Prisma.empty : Prisma.sql`LIMIT ${limit}`}`;
  }

  // The balance of the books at the end of the statement, with what this statement or an earlier one already tied, and what of it
  // the bank has not shown by then.
  private async sums(
    row: StatementRow,
    first: string,
    endsOn: string,
    db: Db = this.prisma,
  ): Promise<{ book: Prisma.Decimal; outstanding: Prisma.Decimal }> {
    const [sums] = await db.$queryRaw<
      Array<{ book: Prisma.Decimal | null; outstanding: Prisma.Decimal | null }>
    >`
      SELECT
        SUM(jl."debit" - jl."credit") FILTER (WHERE ${ENTRY_DAY} <= ${endsOn}::date OR ms."ends_on" <= ${endsOn}::date) AS "book",
        SUM(jl."debit" - jl."credit") FILTER (WHERE ${ENTRY_DAY} BETWEEN ${first}::date AND ${endsOn}::date
          AND (m."journal_line_id" IS NULL OR ms."ends_on" > ${endsOn}::date)) AS "outstanding"
      FROM "journal_lines" jl
      INNER JOIN "journal_entries" je ON je."id" = jl."entry_id"
      INNER JOIN "branches" b ON b."id" = je."branch_id"
      LEFT JOIN "bank_matches" m ON m."journal_line_id" = jl."id"
      LEFT JOIN "bank_statements" ms ON ms."id" = m."statement_id"
      WHERE je."branch_id" = ${row.branchId}::uuid AND je."currency" = ${row.currency}
        AND jl."account_code" = ${row.accountCode}`;
    return {
      book: sums?.book ?? ZERO,
      outstanding: sums?.outstanding ?? ZERO,
    };
  }

  // Returns the charge's own line on the account, which is tied with the others.
  private async postCharge(
    tx: Tx,
    actor: StaffContext,
    row: StatementRow,
    line: { id: string; bookedOn: Date },
    amount: Prisma.Decimal,
    now: Date,
  ): Promise<string> {
    const day = fromDbDate(line.bookedOn);
    const entryId = await this.ledger.post(tx, {
      branchId: row.branchId,
      currency: row.currency,
      sourceType: CHARGE,
      sourceId: line.id,
      memo: `bank charge ${day}`,
      createdById: actor.userId,
      postedAt: await countedAt(
        tx,
        { id: row.branchId, timezone: row.branch.timezone },
        day,
        now,
      ),
      lines: [
        { account: CHARGE_ACCOUNT, debit: amount },
        { account: row.accountCode, credit: amount },
      ],
    });
    await tx.bankStatementLine.update({
      where: { id: line.id },
      data: { chargeEntryId: entryId },
    });
    return this.accountLine(tx, entryId, row.accountCode);
  }

  // The charge and its opposite cancel out, so they are tied together and ask for nothing more.
  private async takeChargeBack(
    tx: Tx,
    actor: StaffContext,
    row: StatementRow,
    entryId: string,
    now: Date,
  ): Promise<void> {
    const reversalId = await this.ledger.reverse(
      tx,
      entryId,
      CHARGE_REVERSAL,
      actor.userId,
      "bank charge taken back",
      await takenBackAt(
        tx,
        { id: row.branchId, timezone: row.branch.timezone },
        entryId,
        now,
      ),
    );
    await this.tieTogether(
      tx,
      actor,
      row.id,
      [
        await this.accountLine(tx, entryId, row.accountCode),
        await this.accountLine(tx, reversalId, row.accountCode),
      ],
      now,
    );
  }

  private async accountLine(
    tx: Tx,
    entryId: string,
    accountCode: string,
  ): Promise<string> {
    const line = await tx.journalLine.findFirstOrThrow({
      where: { entryId, accountCode },
      select: { id: true },
    });
    return line.id;
  }

  private async tieTogether(
    tx: Tx,
    actor: StaffContext,
    statementId: string,
    journalLineIds: readonly string[],
    now: Date,
  ): Promise<void> {
    const groupId = randomUUID();
    await tx.bankMatch.createMany({
      data: journalLineIds.map((journalLineId) => ({
        journalLineId,
        statementId,
        groupId,
        matchedById: actor.userId,
        matchedAt: now,
      })),
    });
  }

  private record(
    tx: Tx,
    action: string,
    id: string,
    branchId: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    return this.audit.record(
      {
        action,
        entity: "bank_statement",
        entityId: id,
        branchId,
        data: data as Prisma.InputJsonObject,
      },
      tx,
    );
  }

  private async views(rows: StatementRow[]): Promise<StatementResponse[]> {
    const ids = rows.map((row) => row.id);
    const [person, all, tied] = await Promise.all([
      peopleNames(
        this.prisma,
        rows.flatMap((row) => [row.createdById, row.closedById]),
      ),
      this.prisma.bankStatementLine.groupBy({
        by: ["statementId"],
        where: { statementId: { in: ids } },
        _count: { _all: true },
      }),
      this.prisma.bankStatementLine.groupBy({
        by: ["statementId"],
        where: { statementId: { in: ids }, matches: { some: {} } },
        _count: { _all: true },
      }),
    ]);
    const lineCount = new Map(
      all.map((one) => [one.statementId, one._count._all]),
    );
    const matchedCount = new Map(
      tied.map((one) => [one.statementId, one._count._all]),
    );
    return rows.map((row): StatementResponse => ({
      id: row.id,
      branchId: row.branchId,
      account: accountName(row.account),
      startsOn: fromDbDate(row.startsOn),
      endsOn: fromDbDate(row.endsOn),
      currency: row.currency,
      openingBalance: fmt(row.openingBalance),
      closingBalance: fmt(row.closingBalance),
      note: row.note,
      status: row.status as StatementStatus,
      lineCount: lineCount.get(row.id) ?? 0,
      matchedCount: matchedCount.get(row.id) ?? 0,
      createdBy: person(row.createdById),
      createdAt: row.createdAt.toISOString(),
      closedBy: row.closedById ? person(row.closedById) : null,
      closedAt: row.closedAt?.toISOString() ?? null,
      closeNote: row.closeNote,
      difference: row.difference ? fmt(row.difference) : null,
    }));
  }
}
