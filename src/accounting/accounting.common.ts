import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, type AccountType } from "@prisma/client";
import { scopedBranchIds, type StaffContext } from "../auth/staff-scope";
import {
  addDays,
  fromDbDate,
  isDateString,
  localMidnightUtc,
  toDbDate,
  todayIn,
} from "../common/dates";
import type { PrismaService } from "../prisma/prisma.service";
import type { AccountingPerson, AccountName } from "./accounting.response";

export type Tx = Prisma.TransactionClient;
export type Db = Tx | PrismaService;

export interface BranchFacts {
  id: string;
  code: string;
  name: string;
  currency: string;
  timezone: string;
  isActive: boolean;
}

export async function loadBranch(db: Db, id: string): Promise<BranchFacts> {
  const branch = await db.branch.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      name: true,
      currency: true,
      timezone: true,
      isActive: true,
    },
  });
  if (!branch) throw new NotFoundException("Branch not found");
  return branch;
}

export interface AccountingSettingsValues {
  journalsEnabled: boolean;
  secondPersonRequired: boolean;
  backdateDays: number;
  incomeEnabled: boolean;
  incomeReferenceRequired: boolean;
  autoCloseMonth: boolean;
  closeAfterDays: number;
}

export const DEFAULT_ACCOUNTING_SETTINGS: AccountingSettingsValues = {
  journalsEnabled: true,
  secondPersonRequired: false,
  backdateDays: 31,
  incomeEnabled: true,
  incomeReferenceRequired: true,
  autoCloseMonth: false,
  closeAfterDays: 5,
};

export async function loadAccountingSettings(
  db: Db,
  branchId: string,
): Promise<AccountingSettingsValues> {
  const row = await db.accountingSettings.findUnique({ where: { branchId } });
  if (!row) return DEFAULT_ACCOUNTING_SETTINGS;
  const {
    journalsEnabled,
    secondPersonRequired,
    backdateDays,
    incomeEnabled,
    incomeReferenceRequired,
    autoCloseMonth,
    closeAfterDays,
  } = row;
  return {
    journalsEnabled,
    secondPersonRequired,
    backdateDays,
    incomeEnabled,
    incomeReferenceRequired,
    autoCloseMonth,
    closeAfterDays,
  };
}

export function accountName(account: {
  code: string;
  name: string;
  nameAr: string | null;
}): AccountName {
  return {
    code: account.code,
    nameAr: account.nameAr ?? account.name,
    nameEn: account.name,
  };
}

export async function accountNames(
  db: Db,
  codes: readonly string[],
): Promise<Map<string, AccountName & { type: AccountType }>> {
  if (codes.length === 0) return new Map();
  const rows = await db.ledgerAccount.findMany({
    where: { code: { in: [...new Set(codes)] } },
    select: { code: true, name: true, nameAr: true, type: true },
  });
  return new Map(
    rows.map((row) => [row.code, { ...accountName(row), type: row.type }]),
  );
}

export async function peopleNames(
  db: Db,
  ids: ReadonlyArray<string | null>,
): Promise<(id: string) => AccountingPerson> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const rows =
    wanted.length === 0
      ? []
      : await db.user.findMany({
          where: { id: { in: wanted } },
          select: { id: true, fullName: true, phone: true },
        });
  const names = new Map(rows.map((row) => [row.id, row.fullName ?? row.phone]));
  return (id) => ({ id, name: names.get(id) ?? null });
}

// The number of a journal, of other income or of an asset (FIN-PAGES-01): <branch code>-<prefix>-000001, one series per branch.
export async function nextDocumentNo(
  tx: Tx,
  branch: BranchFacts,
  kind: "journal" | "income" | "asset",
  prefix: string,
): Promise<string> {
  const rows = await tx.$queryRaw<{ n: number }[]>`
    INSERT INTO "branch_counters" ("branch_id", "kind", "next") VALUES (${branch.id}::uuid, ${kind}, 2)
    ON CONFLICT ("branch_id", "kind") DO UPDATE SET "next" = "branch_counters"."next" + 1
    RETURNING "next" - 1 AS n`;
  return `${branch.code}-${prefix}-${String(rows[0].n).padStart(6, "0")}`;
}

// Closing takes the same row FOR UPDATE, so cash is either counted in the drawer's expected cash or refused.
export async function lockOpenDrawer(
  tx: Tx,
  branchId: string,
): Promise<string> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "cash_sessions" WHERE "branch_id" = ${branchId}::uuid AND "open_marker" = 'OPEN' FOR SHARE`;
  if (rows.length === 0)
    throw new ConflictException(
      "Cash moves through the open cash drawer; open a cash session at this branch first",
    );
  return rows[0].id;
}

export function dbDay(value: string): Date {
  if (!isDateString(value))
    throw new BadRequestException(`${value} is not a real date`);
  return toDbDate(value);
}

export function assertDayRange(from: string, to: string): void {
  dbDay(from);
  dbDay(to);
  if (to < from) throw new BadRequestException("to must be on or after from");
}

// The moment an entry of a past day is posted at: the middle of that day at the branch. Today's entry is posted now.
export function postedAtFor(
  day: string,
  today: string,
  timezone: string,
  now: Date,
): Date {
  if (day === today) return now;
  return new Date(localMidnightUtc(day, timezone).getTime() + 12 * 60 * 60_000);
}

export async function closedUntil(
  db: Db,
  branchId: string,
): Promise<string | null> {
  const latest = await db.financialPeriod.findFirst({
    where: { branchId, status: "CLOSED" },
    orderBy: { endsOn: "desc" },
    select: { endsOn: true },
  });
  return latest ? fromDbDate(latest.endsOn) : null;
}

export async function isDayClosed(
  db: Db,
  branchId: string,
  day: string,
): Promise<boolean> {
  const at = toDbDate(day);
  return (
    (await db.financialPeriod.count({
      where: {
        branchId,
        status: "CLOSED",
        startsOn: { lte: at },
        endsOn: { gte: at },
      },
    })) > 0
  );
}

// An entry that belongs to a past day counts on that day, and today once that day's month is closed.
export async function countedAt(
  db: Db,
  branch: Pick<BranchFacts, "id" | "timezone">,
  day: string,
  now: Date,
): Promise<Date> {
  const today = todayIn(branch.timezone, now);
  if (day >= today || (await isDayClosed(db, branch.id, day))) return now;
  return postedAtFor(day, today, branch.timezone, now);
}

// Taking an entry back counts on the same moment as the entry, and today once its month is closed.
export async function takenBackAt(
  db: Db,
  branch: Pick<BranchFacts, "id" | "timezone">,
  entryId: string,
  now: Date,
): Promise<Date> {
  const entry = await db.journalEntry.findUniqueOrThrow({
    where: { id: entryId },
    select: { postedAt: true },
  });
  return (await isDayClosed(
    db,
    branch.id,
    todayIn(branch.timezone, entry.postedAt),
  ))
    ? now
    : entry.postedAt;
}

// ---------- Reading the journal ----------

// The day of an entry at its branch, in a query that names the entry je and the branch b.
export const ENTRY_DAY = Prisma.sql`(je."posted_at" AT TIME ZONE b."timezone")::date`;

// Entries of the branches asked for, whose day at the branch is in the range. The second part only lets the index on
// posted_at help: no time zone is more than a day away from UTC.
export function entriesWhere(
  staff: StaffContext,
  branchId: string | undefined,
  range: { from?: string; to?: string },
): Prisma.Sql {
  const ids = scopedBranchIds(staff, branchId);
  const parts: Prisma.Sql[] = [];
  if (ids !== "all")
    parts.push(
      ids.length === 0
        ? Prisma.sql`FALSE`
        : Prisma.sql`je."branch_id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`,
    );
  if (range.from)
    parts.push(
      Prisma.sql`${ENTRY_DAY} >= ${range.from}::date AND je."posted_at" >= ${toDbDate(addDays(range.from, -1))}`,
    );
  if (range.to)
    parts.push(
      Prisma.sql`${ENTRY_DAY} <= ${range.to}::date AND je."posted_at" < ${toDbDate(addDays(range.to, 2))}`,
    );
  return parts.length === 0 ? Prisma.sql`TRUE` : Prisma.join(parts, " AND ");
}
