import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
import { fromDbDate, toDbDate, todayIn } from "../common/dates";
import { fmt, toMoney, ZERO } from "../common/money";
import { pageWindow } from "../common/pagination";
import { OutboxService } from "../events/outbox.service";
import { LedgerService } from "../finance/ledger.service";
import { PrismaService } from "../prisma/prisma.service";
import {
  accountName,
  dbDay,
  isDayClosed,
  loadAccountingSettings,
  loadBranch,
  nextDocumentNo,
  peopleNames,
  postedAtFor,
  type Db,
  type Tx,
} from "./accounting.common";
import type {
  CreateJournalDto,
  JournalStatus,
  ListJournalsDto,
} from "./accounting.dto";
import type {
  JournalPageResponse,
  JournalResponse,
} from "./accounting.response";
import {
  journalDayProblem,
  journalLinesProblem,
  journalWaits,
  withOpeningBalance,
  type JournalKind,
  type JournalLineInput,
} from "./accounting.rules";

// ACC-02 (owner approval 2027-01-01, "ابنِ المحاسبة"): entries a person writes, per branch and in the branch's currency.
//   * Writing: a holder of accounting.journal.create. Someone who approves journals in that branch posts their own at once,
//     unless the branch's settings ask for a second person; everybody else's waits.
//   * Approving: nobody approves or refuses a journal they wrote.
//   * Posting: one entry through LedgerService, on the journal's own day, never in a closed month.
//   * Taking back: the opposite entry, on the same day while its month is open, otherwise today. Nothing is deleted.
//   * The opening balances are one journal per branch; what does not balance goes to the opening balance account.

const INCLUDE = {
  branch: { select: { name: true, timezone: true } },
  lines: {
    orderBy: { lineNo: "asc" },
    include: { account: { select: { code: true, name: true, nameAr: true } } },
  },
} satisfies Prisma.ManualJournalInclude;
type JournalRow = Prisma.ManualJournalGetPayload<{ include: typeof INCLUDE }>;

const OPENING_BACKDATE_DAYS = 366;
const MONTH_CLOSED = "The month of this day is closed for the branch";

@Injectable()
export class JournalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async list(
    actor: StaffContext,
    dto: ListJournalsDto,
  ): Promise<JournalPageResponse> {
    if (dto.branchId) assertBranch(actor, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const scope: Prisma.ManualJournalWhereInput = dto.branchId
      ? { branchId: dto.branchId }
      : (branchFilter(actor) as Prisma.ManualJournalWhereInput);
    const where: Prisma.ManualJournalWhereInput = {
      ...scope,
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.kind ? { kind: dto.kind } : {}),
      ...(dto.from || dto.to
        ? {
            entryDate: {
              ...(dto.from ? { gte: dbDay(dto.from) } : {}),
              ...(dto.to ? { lte: dbDay(dto.to) } : {}),
            },
          }
        : {}),
      ...(dto.q
        ? {
            OR: [
              { journalNo: { contains: dto.q, mode: "insensitive" } },
              { memo: { contains: dto.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [total, rows, pendingCount] = await Promise.all([
      this.prisma.manualJournal.count({ where }),
      this.prisma.manualJournal.findMany({
        where,
        include: INCLUDE,
        orderBy: [
          { entryDate: "desc" },
          { requestedAt: "desc" },
          { id: "asc" },
        ],
        skip,
        take,
      }),
      this.prisma.manualJournal.count({
        where: { ...scope, status: "PENDING" },
      }),
    ]);
    return {
      items: await this.views(this.prisma, actor, rows),
      total,
      page,
      pageSize,
      pendingCount,
    };
  }

  async create(
    actor: StaffContext,
    dto: CreateJournalDto,
    now = new Date(),
  ): Promise<JournalResponse> {
    assertBranch(actor, dto.branchId);
    const kind: JournalKind = dto.kind ?? "GENERAL";
    const written = dto.lines.map((line): JournalLineInput => ({
      accountCode: line.accountCode,
      debit: line.debit ? toMoney(line.debit) : ZERO,
      credit: line.credit ? toMoney(line.credit) : ZERO,
      description: line.description || null,
    }));
    const lines = kind === "OPENING" ? withOpeningBalance(written) : written;
    return this.prisma.$transaction(async (tx) => {
      const branch = await loadBranch(tx, dto.branchId);
      if (!branch.isActive)
        throw new BadRequestException("Unknown or inactive branch");
      const settings = await loadAccountingSettings(tx, branch.id);
      if (!settings.journalsEnabled)
        throw new ConflictException(
          "Manual journals are switched off for this branch (accounting settings)",
        );
      const today = todayIn(branch.timezone, now);
      const problem = journalDayProblem(
        dto.entryDate,
        today,
        kind === "OPENING"
          ? Math.max(OPENING_BACKDATE_DAYS, settings.backdateDays)
          : settings.backdateDays,
      );
      if (problem) throw new BadRequestException(problem);
      if (await isDayClosed(tx, branch.id, dto.entryDate))
        throw new ConflictException(MONTH_CLOSED);
      const accounts = await tx.ledgerAccount.findMany({
        where: {
          code: { in: [...new Set(lines.map((line) => line.accountCode))] },
        },
        select: { code: true, type: true, isPosting: true, isActive: true },
      });
      const wrong = journalLinesProblem(
        kind,
        lines,
        new Map(accounts.map((account) => [account.code, account])),
      );
      if (wrong) throw new BadRequestException(wrong);
      if (kind === "OPENING") await this.assertNoOpening(tx, branch.id);

      const waits = journalWaits(
        hasPermission(actor, "accounting.journal.approve", branch.id),
        settings.secondPersonRequired,
      );
      const id = randomUUID();
      const journalNo = await nextDocumentNo(tx, branch, "journal", "JV");
      const total = lines.reduce((sum, line) => sum.plus(line.debit), ZERO);
      const row = {
        id,
        branchId: branch.id,
        journalNo,
        kind,
        entryDate: toDbDate(dto.entryDate),
        memo: dto.memo,
        currency: branch.currency,
        total,
        approvalRequired: waits,
        requestedById: actor.userId,
        requestedAt: now,
      };
      const entryId = waits
        ? null
        : await this.post(
            tx,
            actor,
            { ...row, lines, timezone: branch.timezone },
            today,
            now,
          );
      await tx.manualJournal.create({
        data: {
          ...row,
          ...(entryId ? { status: "POSTED", entryId } : {}),
          lines: {
            create: lines.map((line, index) => ({
              lineNo: index + 1,
              ...line,
            })),
          },
        },
      });
      await this.audit.record(
        {
          action: "MANUAL_JOURNAL_CREATED",
          entity: "manual_journal",
          entityId: id,
          branchId: branch.id,
          data: {
            journalNo,
            kind,
            entryDate: dto.entryDate,
            total: fmt(total),
            currency: branch.currency,
            lines: lines.length,
            status: waits ? "PENDING" : "POSTED",
            journalEntryId: entryId,
          },
        },
        tx,
      );
      return this.one(tx, actor, id);
    });
  }

  async approve(
    actor: StaffContext,
    id: string,
    note?: string,
    now = new Date(),
  ): Promise<JournalResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lockPending(
        tx,
        actor,
        id,
        "accounting.journal.approve",
      );
      this.assertNotOwn(actor, row);
      const day = fromDbDate(row.entryDate);
      if (await isDayClosed(tx, row.branchId, day))
        throw new ConflictException(MONTH_CLOSED);
      const entryId = await this.post(
        tx,
        actor,
        { ...row, timezone: row.branch.timezone },
        todayIn(row.branch.timezone, now),
        now,
      );
      await tx.manualJournal.update({
        where: { id },
        data: {
          status: "POSTED",
          entryId,
          decidedById: actor.userId,
          decidedAt: now,
          decisionNote: note || null,
        },
      });
      await this.audit.record(
        {
          action: "MANUAL_JOURNAL_APPROVED",
          entity: "manual_journal",
          entityId: id,
          branchId: row.branchId,
          data: {
            journalNo: row.journalNo,
            total: fmt(row.total),
            currency: row.currency,
            requestedById: row.requestedById,
            journalEntryId: entryId,
          },
        },
        tx,
      );
      return this.one(tx, actor, id);
    });
  }

  async reject(
    actor: StaffContext,
    id: string,
    note: string,
    now = new Date(),
  ): Promise<JournalResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lockPending(
        tx,
        actor,
        id,
        "accounting.journal.approve",
      );
      this.assertNotOwn(actor, row);
      await tx.manualJournal.update({
        where: { id },
        data: {
          status: "REJECTED",
          decidedById: actor.userId,
          decidedAt: now,
          decisionNote: note,
        },
      });
      await this.audit.record(
        {
          action: "MANUAL_JOURNAL_REJECTED",
          entity: "manual_journal",
          entityId: id,
          branchId: row.branchId,
          data: { journalNo: row.journalNo, note },
        },
        tx,
      );
      return this.one(tx, actor, id);
    });
  }

  async withdraw(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<JournalResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lockPending(
        tx,
        actor,
        id,
        "accounting.journal.create",
      );
      if (row.requestedById !== actor.userId)
        throw new ForbiddenException(
          "Only the person who wrote a journal withdraws it",
        );
      await tx.manualJournal.update({
        where: { id },
        data: {
          status: "CANCELLED",
          decidedById: actor.userId,
          decidedAt: now,
        },
      });
      await this.audit.record(
        {
          action: "MANUAL_JOURNAL_WITHDRAWN",
          entity: "manual_journal",
          entityId: id,
          branchId: row.branchId,
          data: { journalNo: row.journalNo },
        },
        tx,
      );
      return this.one(tx, actor, id);
    });
  }

  async reverse(
    actor: StaffContext,
    id: string,
    reason: string,
    now = new Date(),
  ): Promise<JournalResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, actor, id, "accounting.journal.reverse");
      if (row.status !== "POSTED" || !row.entryId) {
        throw new ConflictException(
          row.status === "REVERSED"
            ? "This journal was already reversed"
            : "Only a posted journal can be reversed",
        );
      }
      const day = fromDbDate(row.entryDate);
      const today = todayIn(row.branch.timezone, now);
      const sameDay = !(await isDayClosed(tx, row.branchId, day));
      const reversalEntryId = await this.ledger.reverse(
        tx,
        row.entryId,
        "MANUAL_JOURNAL_REVERSAL",
        actor.userId,
        `journal ${row.journalNo} reversed`,
        sameDay ? postedAtFor(day, today, row.branch.timezone, now) : now,
      );
      await tx.manualJournal.update({
        where: { id },
        data: {
          status: "REVERSED",
          reversedById: actor.userId,
          reversedAt: now,
          reversalReason: reason,
          reversalEntryId,
        },
      });
      await this.audit.record(
        {
          action: "MANUAL_JOURNAL_REVERSED",
          entity: "manual_journal",
          entityId: id,
          branchId: row.branchId,
          data: {
            journalNo: row.journalNo,
            total: fmt(row.total),
            currency: row.currency,
            reason,
            journalEntryId: reversalEntryId,
            countsOn: sameDay ? day : today,
          },
        },
        tx,
      );
      await this.outbox.append(tx, {
        eventType: "finance.manual_journal.reversed",
        aggregateType: "manual_journal",
        aggregateId: id,
        branchId: row.branchId,
        currency: row.currency,
        payload: {
          journalId: id,
          branchId: row.branchId,
          total: fmt(row.total),
          currency: row.currency,
        },
      });
      return this.one(tx, actor, id);
    });
  }

  // ---------- Parts ----------

  private async post(
    tx: Tx,
    actor: StaffContext,
    journal: {
      id: string;
      journalNo: string;
      branchId: string;
      currency: string;
      total: Prisma.Decimal;
      entryDate: Date;
      timezone: string;
      lines: ReadonlyArray<{
        accountCode: string;
        debit: Prisma.Decimal;
        credit: Prisma.Decimal;
      }>;
    },
    today: string,
    now: Date,
  ): Promise<string> {
    const entryId = await this.ledger.post(tx, {
      branchId: journal.branchId,
      currency: journal.currency,
      sourceType: "MANUAL_JOURNAL",
      sourceId: journal.id,
      memo: `journal ${journal.journalNo}`,
      createdById: actor.userId,
      postedAt: postedAtFor(
        fromDbDate(journal.entryDate),
        today,
        journal.timezone,
        now,
      ),
      lines: journal.lines.map((line) => ({
        account: line.accountCode,
        debit: line.debit,
        credit: line.credit,
      })),
    });
    await this.outbox.append(tx, {
      eventType: "finance.manual_journal.posted",
      aggregateType: "manual_journal",
      aggregateId: journal.id,
      branchId: journal.branchId,
      currency: journal.currency,
      payload: {
        journalId: journal.id,
        branchId: journal.branchId,
        total: fmt(journal.total),
        currency: journal.currency,
        entryDate: fromDbDate(journal.entryDate),
      },
    });
    return entryId;
  }

  // Two people writing the opening balances at once: the branch's row is the turn, and the unique index the last guard.
  private async assertNoOpening(tx: Tx, branchId: string): Promise<void> {
    await tx.$queryRaw`SELECT 1 FROM "branches" WHERE "id" = ${branchId}::uuid FOR NO KEY UPDATE`;
    if (
      await tx.manualJournal.count({
        where: {
          branchId,
          kind: "OPENING",
          status: { in: ["PENDING", "POSTED"] },
        },
      })
    ) {
      throw new ConflictException(
        "This branch already has its opening balances. Reverse them before writing new ones",
      );
    }
  }

  private async lock(
    tx: Tx,
    actor: StaffContext,
    id: string,
    permission:
      | "accounting.journal.approve"
      | "accounting.journal.create"
      | "accounting.journal.reverse",
  ): Promise<JournalRow> {
    await tx.$queryRaw`SELECT 1 FROM "manual_journals" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const row = await tx.manualJournal.findUnique({
      where: { id },
      include: INCLUDE,
    });
    if (
      !row ||
      !canAccessBranch(actor, row.branchId) ||
      !hasPermission(actor, permission, row.branchId)
    )
      throw new NotFoundException("Journal not found");
    return row;
  }

  private async lockPending(
    tx: Tx,
    actor: StaffContext,
    id: string,
    permission: "accounting.journal.approve" | "accounting.journal.create",
  ): Promise<JournalRow> {
    const row = await this.lock(tx, actor, id, permission);
    if (row.status !== "PENDING")
      throw new ConflictException("This journal was already decided");
    return row;
  }

  private assertNotOwn(actor: StaffContext, row: JournalRow): void {
    if (row.requestedById === actor.userId)
      throw new ForbiddenException("Nobody decides a journal they wrote");
  }

  private async one(
    db: Db,
    actor: StaffContext,
    id: string,
  ): Promise<JournalResponse> {
    const row = await db.manualJournal.findUniqueOrThrow({
      where: { id },
      include: INCLUDE,
    });
    return (await this.views(db, actor, [row]))[0];
  }

  private async views(
    db: Db,
    actor: StaffContext,
    rows: JournalRow[],
  ): Promise<JournalResponse[]> {
    const person = await peopleNames(
      db,
      rows.flatMap((row) => [
        row.requestedById,
        row.decidedById,
        row.reversedById,
      ]),
    );
    return rows.map((row): JournalResponse => {
      const own = row.requestedById === actor.userId;
      const pending = row.status === "PENDING";
      const decides =
        pending &&
        !own &&
        hasPermission(actor, "accounting.journal.approve", row.branchId);
      return {
        id: row.id,
        journalNo: row.journalNo,
        kind: row.kind as JournalKind,
        branchId: row.branchId,
        branchName: row.branch.name,
        entryDate: fromDbDate(row.entryDate),
        memo: row.memo,
        currency: row.currency,
        total: fmt(row.total),
        status: row.status as JournalStatus,
        lines: row.lines.map((line) => ({
          ...accountName(line.account),
          debit: fmt(line.debit),
          credit: fmt(line.credit),
          description: line.description,
        })),
        requestedBy: person(row.requestedById),
        requestedAt: row.requestedAt.toISOString(),
        decidedBy: row.decidedById ? person(row.decidedById) : null,
        decidedAt: row.decidedAt?.toISOString() ?? null,
        decisionNote: row.decisionNote,
        entryId: row.entryId,
        reversedBy: row.reversedById ? person(row.reversedById) : null,
        reversedAt: row.reversedAt?.toISOString() ?? null,
        reversalReason: row.reversalReason,
        reversalEntryId: row.reversalEntryId,
        actions: {
          approve: decides,
          reject: decides,
          withdraw:
            pending &&
            own &&
            hasPermission(actor, "accounting.journal.create", row.branchId),
          reverse:
            row.status === "POSTED" &&
            hasPermission(actor, "accounting.journal.reverse", row.branchId),
        },
      };
    });
  }
}
