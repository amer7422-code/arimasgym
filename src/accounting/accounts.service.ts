import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, type LedgerAccount } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  hasPermission,
  holdsAtOrganizationLevel,
  scopedBranchIds,
  type StaffContext,
} from "../auth/staff-scope";
import { todayIn } from "../common/dates";
import { fmt } from "../common/money";
import { PrismaService } from "../prisma/prisma.service";
import {
  accountName,
  closedUntil,
  loadAccountingSettings,
  loadBranch,
  type AccountingSettingsValues,
  type Tx,
} from "./accounting.common";
import type {
  CreateAccountDto,
  UpdateAccountDto,
  UpdateAccountingSettingsDto,
} from "./accounting.dto";
import type {
  AccountingOptionsResponse,
  AccountingSettingsResponse,
  AccountResponse,
} from "./accounting.response";
import {
  ACCOUNTS_WITHOUT_JOURNALS,
  journalWaits,
  naturalAmount,
} from "./accounting.rules";

// ACC-02: the chart of accounts, one for the whole club, and each branch's accounting settings.
//   * An account is switched off, never deleted: what was posted to it stays in every statement.
//   * The accounts the app posts to by itself (sales, salaries, the drawer) can be renamed, and nothing else.

// What an expense or an income account was posted to is settled; what a branch owns or owes still stands.
const HAS_A_BALANCE =
  "This account still has a balance. Move it with a journal first";

@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------- Settings and forms ----------

  async options(
    actor: StaffContext,
    branchId: string,
    now = new Date(),
  ): Promise<AccountingOptionsResponse> {
    assertBranch(actor, branchId);
    const branch = await loadBranch(this.prisma, branchId);
    const may = (permission: Parameters<typeof hasPermission>[1]) =>
      hasPermission(actor, permission, branchId);
    const [settings, drawer, closed, opening, accounts] = await Promise.all([
      loadAccountingSettings(this.prisma, branchId),
      this.prisma.cashSession.count({
        where: { branchId, openMarker: "OPEN" },
      }),
      closedUntil(this.prisma, branchId),
      this.prisma.manualJournal.count({
        where: {
          branchId,
          kind: "OPENING",
          status: { in: ["PENDING", "POSTED"] },
        },
      }),
      this.prisma.ledgerAccount.findMany({
        where: { isPosting: true, isActive: true },
        orderBy: { code: "asc" },
      }),
    ]);
    return {
      ...settingsView(branch, settings),
      today: todayIn(branch.timezone, now),
      drawerOpen: drawer > 0,
      postsAtOnce: !journalWaits(
        may("accounting.journal.approve"),
        settings.secondPersonRequired,
      ),
      closedUntil: closed,
      hasOpeningBalances: opening > 0,
      accounts: accounts
        .filter((a) => !ACCOUNTS_WITHOUT_JOURNALS.includes(a.code))
        .map((a) => ({ ...accountName(a), type: a.type })),
      incomeAccounts: accounts
        .filter((a) => a.type === "REVENUE" && !a.isSystem)
        .map(accountName),
      can: {
        createJournal:
          may("accounting.journal.create") && settings.journalsEnabled,
        recordIncome: may("accounting.income.record") && settings.incomeEnabled,
        closeMonth: may("accounting.month.close"),
        reopenMonth: may("accounting.month.reopen"),
        manageAccounts: holdsAtOrganizationLevel(
          actor,
          "accounting.accounts.manage",
        ),
      },
    };
  }

  async settings(
    actor: StaffContext,
    branchId: string,
  ): Promise<AccountingSettingsResponse> {
    assertBranch(actor, branchId);
    return settingsView(
      await loadBranch(this.prisma, branchId),
      await loadAccountingSettings(this.prisma, branchId),
    );
  }

  async updateSettings(
    actor: StaffContext,
    dto: UpdateAccountingSettingsDto,
  ): Promise<AccountingSettingsResponse> {
    assertBranch(actor, dto.branchId);
    return this.prisma.$transaction(async (tx) => {
      const branch = await loadBranch(tx, dto.branchId);
      const before = settingsView(
        branch,
        await loadAccountingSettings(tx, branch.id),
      );
      const data = {
        ...(dto.journalsEnabled !== undefined
          ? { journalsEnabled: dto.journalsEnabled }
          : {}),
        ...(dto.secondPersonRequired !== undefined
          ? { secondPersonRequired: dto.secondPersonRequired }
          : {}),
        ...(dto.backdateDays !== undefined
          ? { backdateDays: dto.backdateDays }
          : {}),
        ...(dto.incomeEnabled !== undefined
          ? { incomeEnabled: dto.incomeEnabled }
          : {}),
        ...(dto.incomeReferenceRequired !== undefined
          ? { incomeReferenceRequired: dto.incomeReferenceRequired }
          : {}),
        ...(dto.autoCloseMonth !== undefined
          ? { autoCloseMonth: dto.autoCloseMonth }
          : {}),
        ...(dto.closeAfterDays !== undefined
          ? { closeAfterDays: dto.closeAfterDays }
          : {}),
        updatedById: actor.userId,
      };
      await tx.accountingSettings.upsert({
        where: { branchId: branch.id },
        create: { branchId: branch.id, ...data },
        update: data,
      });
      const after = settingsView(
        branch,
        await loadAccountingSettings(tx, branch.id),
      );
      await this.audit.record(
        {
          action: "ACCOUNTING_SETTINGS_UPDATED",
          entity: "accounting_settings",
          entityId: branch.id,
          branchId: branch.id,
          data: { before: { ...before }, after: { ...after } },
        },
        tx,
      );
      return after;
    });
  }

  // ---------- Chart of accounts ----------

  async list(
    actor: StaffContext,
    branchId?: string,
  ): Promise<AccountResponse[]> {
    const ids = scopedBranchIds(actor, branchId);
    const [accounts, sums] = await Promise.all([
      this.prisma.ledgerAccount.findMany({
        orderBy: [{ type: "asc" }, { sortOrder: "asc" }, { code: "asc" }],
      }),
      this.prisma.$queryRaw<
        Array<{
          code: string;
          currency: string;
          debit: Prisma.Decimal;
          credit: Prisma.Decimal;
        }>
      >`
        SELECT jl."account_code" AS "code", je."currency" AS "currency", SUM(jl."debit") AS "debit", SUM(jl."credit") AS "credit"
        FROM "journal_lines" jl INNER JOIN "journal_entries" je ON je."id" = jl."entry_id"
        WHERE ${ids === "all" ? Prisma.sql`TRUE` : ids.length === 0 ? Prisma.sql`FALSE` : Prisma.sql`je."branch_id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`}
        GROUP BY jl."account_code", je."currency" ORDER BY je."currency"`,
    ]);
    return accounts.map((account) => ({
      ...accountView(account),
      balances: sums
        .filter((s) => s.code === account.code)
        .map((s) => ({
          currency: s.currency,
          amount: fmt(naturalAmount(account.type, s.debit, s.credit)),
        })),
    }));
  }

  async create(dto: CreateAccountDto): Promise<AccountResponse> {
    return this.prisma.$transaction(async (tx) => {
      if (await tx.ledgerAccount.findUnique({ where: { code: dto.code } }))
        throw new ConflictException("This account number is taken");
      const parent = await this.heading(tx, dto.type, dto.parentCode);
      const isHeading = dto.isHeading ?? false;
      const isCash = dto.isCash ?? false;
      if (isCash && (dto.type !== "ASSET" || isHeading))
        throw new BadRequestException(
          "Only an asset that receives entries is a cash or bank account",
        );
      const last = await tx.ledgerAccount.aggregate({
        where: { parentCode: parent.code },
        _max: { sortOrder: true },
      });
      const row = await tx.ledgerAccount.create({
        data: {
          code: dto.code,
          name: dto.nameEn || dto.nameAr,
          nameAr: dto.nameAr,
          type: dto.type,
          parentCode: parent.code,
          isPosting: !isHeading,
          isCash,
          sortOrder: (last._max.sortOrder ?? 0) + 10,
        },
      });
      await this.audit.record(
        {
          action: "LEDGER_ACCOUNT_CREATED",
          entity: "ledger_account",
          entityId: row.code,
          data: { ...accountView(row) },
        },
        tx,
      );
      return { ...accountView(row), balances: [] };
    });
  }

  async update(
    actor: StaffContext,
    code: string,
    dto: UpdateAccountDto,
  ): Promise<AccountResponse> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "ledger_accounts" WHERE "code" = ${code} FOR UPDATE`;
      const before = await tx.ledgerAccount.findUnique({ where: { code } });
      if (!before) throw new NotFoundException("Account not found");
      const moves =
        dto.parentCode !== undefined && dto.parentCode !== before.parentCode;
      const turnsOff = dto.isActive === false && before.isActive;
      if (
        before.isSystem &&
        (moves ||
          turnsOff ||
          (dto.isCash !== undefined && dto.isCash !== before.isCash))
      ) {
        throw new BadRequestException(
          "The app posts to this account by itself, so only its name changes",
        );
      }
      if (moves) {
        if (!before.isPosting)
          throw new BadRequestException("A heading stays where it is");
        await this.heading(tx, before.type, dto.parentCode);
      }
      if (dto.isCash && (before.type !== "ASSET" || !before.isPosting))
        throw new BadRequestException(
          "Only an asset that receives entries is a cash or bank account",
        );
      if (turnsOff) await this.assertCanTurnOff(tx, before);
      if (dto.isActive === true && !before.isActive && before.parentCode) {
        const parent = await tx.ledgerAccount.findUnique({
          where: { code: before.parentCode },
        });
        if (!parent?.isActive)
          throw new ConflictException("Switch its heading on first");
      }
      const row = await tx.ledgerAccount.update({
        where: { code },
        data: {
          ...(dto.nameAr !== undefined ? { nameAr: dto.nameAr } : {}),
          ...(dto.nameEn !== undefined ? { name: dto.nameEn } : {}),
          ...(moves ? { parentCode: dto.parentCode } : {}),
          ...(dto.isCash !== undefined ? { isCash: dto.isCash } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.audit.record(
        {
          action: "LEDGER_ACCOUNT_UPDATED",
          entity: "ledger_account",
          entityId: code,
          data: {
            before: { ...accountView(before) },
            after: { ...accountView(row) },
          },
        },
        tx,
      );
    });
    const all = await this.list(actor);
    return all.find((account) => account.code === code)!;
  }

  // The heading an account goes under: the one named, or its type's main heading.
  private async heading(
    tx: Tx,
    type: LedgerAccount["type"],
    code?: string,
  ): Promise<LedgerAccount> {
    const parent = code
      ? await tx.ledgerAccount.findUnique({ where: { code } })
      : await tx.ledgerAccount.findFirst({
          where: { type, parentCode: null, isPosting: false },
          orderBy: { sortOrder: "asc" },
        });
    if (!parent || parent.isPosting || !parent.isActive || parent.type !== type)
      throw new BadRequestException("Choose a heading of the same type");
    return parent;
  }

  private async assertCanTurnOff(
    tx: Tx,
    account: LedgerAccount,
  ): Promise<void> {
    if (
      await tx.ledgerAccount.count({
        where: { parentCode: account.code, isActive: true },
      })
    )
      throw new ConflictException(
        "Switch off or move the accounts under this heading first",
      );
    if (
      await tx.expenseCategory.count({
        where: { accountCode: account.code, isActive: true },
      })
    )
      throw new ConflictException(
        "An expense category uses this account. Change the category first",
      );
    if (
      await tx.manualJournalLine.count({
        where: { accountCode: account.code, journal: { status: "PENDING" } },
      })
    )
      throw new ConflictException(
        "A journal that waits for approval uses this account",
      );
    if (account.type === "REVENUE" || account.type === "EXPENSE") return;
    const open = await tx.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM (
        SELECT 1 FROM "journal_lines" jl INNER JOIN "journal_entries" je ON je."id" = jl."entry_id"
        WHERE jl."account_code" = ${account.code}
        GROUP BY je."branch_id", je."currency" HAVING SUM(jl."debit") <> SUM(jl."credit")
      ) balances`;
    if (open[0].n > 0) throw new ConflictException(HAS_A_BALANCE);
  }
}

function accountView(
  account: LedgerAccount,
): Omit<AccountResponse, "balances"> {
  return {
    ...accountName(account),
    type: account.type,
    parentCode: account.parentCode,
    isHeading: !account.isPosting,
    isCash: account.isCash,
    isSystem: account.isSystem,
    isActive: account.isActive,
  };
}

function settingsView(
  branch: { id: string; currency: string },
  settings: AccountingSettingsValues,
): AccountingSettingsResponse {
  return { branchId: branch.id, currency: branch.currency, ...settings };
}
