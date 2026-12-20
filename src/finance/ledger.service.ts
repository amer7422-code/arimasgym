import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ZERO } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';

export const ACCOUNTS = {
  CASH: '1000',
  CARD: '1010',
  BANK: '1020',
  WALLET: '1030',
  RECEIVABLES: '1100',
  SALARIES_PAYABLE: '2100',
  OPENING_EQUITY: '3000',
  MEMBERSHIP_REVENUE: '4000',
  STORE_REVENUE: '4100',
  // SRV-02 (owner decision 8): paid service bookings.
  SERVICE_REVENUE: '4200',
  SALARIES_EXPENSE: '5100',
  CASH_OVER_SHORT: '5900',
} as const;

export const METHOD_ACCOUNT = {
  CASH: ACCOUNTS.CASH,
  CARD: ACCOUNTS.CARD,
  BANK_TRANSFER: ACCOUNTS.BANK,
  MOBILE_WALLET: ACCOUNTS.WALLET,
} as const;

export interface LedgerLine {
  account: string;
  memberId?: string | null;
  debit?: Prisma.Decimal;
  credit?: Prisma.Decimal;
}

export interface PostEntry {
  branchId: string;
  currency: string;
  sourceType: string;
  sourceId?: string | null;
  memo?: string | null;
  createdById?: string | null;
  reversalOfId?: string | null;
  lines: LedgerLine[];
}

type Tx = Prisma.TransactionClient;

// The only writer to the journal. Entries are immutable and must balance;
// the database enforces both, this service checks first for a clear error.
@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async post(tx: Tx, entry: PostEntry): Promise<string> {
    // Serialize every writer with period lifecycle transitions at branch scope.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${entry.branchId}, 71031))`;
    const periodState = await tx.$queryRaw<{ timezone: string; mode: string; openCount: number; firstOpen: number | null; finalClose: number | null; isWithinHours: boolean; isClosed: boolean; localMinute: number; postingAt: Date }[]>`
      WITH posting_clock AS (SELECT clock_timestamp() AS instant)
      SELECT b.timezone, pc.instant AS "postingAt",
        COALESCE(s.mode::text, 'MANUAL') AS mode,
        (SELECT COUNT(*)::int FROM financial_periods p
          WHERE p.branch_id = b.id
            AND p.status = 'OPEN'
            AND p.starts_on <= (pc.instant AT TIME ZONE b.timezone)::date
            AND p.ends_on >= (pc.instant AT TIME ZONE b.timezone)::date) AS "openCount",
        (SELECT MIN(h.open_minute)::int FROM branch_opening_hours h
          WHERE h.branch_id = b.id AND h.weekday = EXTRACT(DOW FROM pc.instant AT TIME ZONE b.timezone)::int) AS "firstOpen",
        (SELECT MAX(h.close_minute)::int FROM branch_opening_hours h
          WHERE h.branch_id = b.id AND h.weekday = EXTRACT(DOW FROM pc.instant AT TIME ZONE b.timezone)::int) AS "finalClose",
        EXISTS (SELECT 1 FROM branch_opening_hours h
          WHERE h.branch_id = b.id
            AND h.weekday = EXTRACT(DOW FROM pc.instant AT TIME ZONE b.timezone)::int
            AND h.open_minute <= (EXTRACT(HOUR FROM pc.instant AT TIME ZONE b.timezone)::int * 60
              + EXTRACT(MINUTE FROM pc.instant AT TIME ZONE b.timezone)::int)
            AND (EXTRACT(HOUR FROM pc.instant AT TIME ZONE b.timezone)::int * 60
              + EXTRACT(MINUTE FROM pc.instant AT TIME ZONE b.timezone)::int) < h.close_minute
        ) AS "isWithinHours",
        EXISTS (SELECT 1 FROM branch_closures c
          WHERE c.branch_id = b.id
            AND c.starts_on <= (pc.instant AT TIME ZONE b.timezone)::date
            AND c.ends_on >= (pc.instant AT TIME ZONE b.timezone)::date) AS "isClosed",
        (EXTRACT(HOUR FROM pc.instant AT TIME ZONE b.timezone)::int * 60
          + EXTRACT(MINUTE FROM pc.instant AT TIME ZONE b.timezone)::int) AS "localMinute"
      FROM branches b
      CROSS JOIN posting_clock pc
      LEFT JOIN financial_period_settings s ON s.branch_id = b.id
      WHERE b.id = ${entry.branchId}::uuid
    `;
    if (!periodState.length) throw new BadRequestException('Unknown branch for ledger posting');
    if (periodState[0].mode === 'AUTO_DAILY' && (
      periodState[0].firstOpen === null || periodState[0].finalClose === null ||
      periodState[0].isClosed || !periodState[0].isWithinHours
    )) {
      throw new ConflictException('Ledger posting is outside the branch AUTO_DAILY financial period hours');
    }
    if (periodState[0].mode !== 'DISABLED' && periodState[0].openCount !== 1) {
      throw new ConflictException('Ledger posting requires exactly one OPEN financial period for the branch-local posting date');
    }
    const accountCodes = [...new Set(entry.lines.map((line) => line.account))];
    const accounts = await tx.ledgerAccount.findMany({
      where: { code: { in: accountCodes } },
      select: { code: true, isPosting: true, isActive: true },
    });
    const byCode = new Map(accounts.map((account) => [account.code, account]));
    for (const code of accountCodes) {
      const account = byCode.get(code);
      if (!account) throw new BadRequestException(`Unknown ledger account: ${code}`);
      if (!account.isActive) throw new BadRequestException(`Ledger account is inactive: ${code}`);
      if (!account.isPosting) throw new BadRequestException(`Ledger account is a grouping account and cannot receive postings: ${code}`);
    }

    const debit = entry.lines.reduce((sum, l) => sum.plus(l.debit ?? ZERO), ZERO);
    const credit = entry.lines.reduce((sum, l) => sum.plus(l.credit ?? ZERO), ZERO);
    if (entry.lines.length < 2 || !debit.equals(credit) || debit.isZero()) {
      throw new Error(`unbalanced journal entry (${entry.sourceType}): debit ${debit.toFixed(2)} credit ${credit.toFixed(2)}`);
    }
    const created = await tx.journalEntry.create({
      data: {
        branchId: entry.branchId,
        currency: entry.currency,
        sourceType: entry.sourceType,
        sourceId: entry.sourceId ?? null,
        memo: entry.memo ?? null,
        createdById: entry.createdById ?? null,
        postedAt: periodState[0].postingAt,
        reversalOfId: entry.reversalOfId ?? null,
        lines: {
          create: entry.lines.map((l) => ({
            accountCode: l.account,
            memberId: l.memberId ?? null,
            debit: l.debit ?? ZERO,
            credit: l.credit ?? ZERO,
          })),
        },
      },
      select: { id: true },
    });
    return created.id;
  }

  // Reverses an entry line by line (debits become credits) and links the two.
  async reverse(tx: Tx, entryId: string, sourceType: string, createdById: string | null, memo?: string): Promise<string> {
    const original = await tx.journalEntry.findUniqueOrThrow({ where: { id: entryId }, include: { lines: true } });
    return this.post(tx, {
      branchId: original.branchId,
      currency: original.currency,
      sourceType,
      sourceId: original.sourceId,
      memo: memo ?? `reversal of ${original.id}`,
      createdById,
      reversalOfId: original.id,
      lines: original.lines.map((l) => ({ account: l.accountCode, memberId: l.memberId, debit: l.credit, credit: l.debit })),
    });
  }

  // Positive = the member owes the gym; negative = the member has credit, in one currency only.
  async memberBalance(memberId: string, currency: string, db: Tx | PrismaService = this.prisma): Promise<Prisma.Decimal> {
    const sums = await db.journalLine.aggregate({
      where: { memberId, accountCode: ACCOUNTS.RECEIVABLES, entry: { is: { currency } } },
      _sum: { debit: true, credit: true },
    });
    return (sums._sum.debit ?? ZERO).minus(sums._sum.credit ?? ZERO);
  }

  async nextReceiptNo(tx: Tx, branchId: string, branchCode: string): Promise<string> {
    const rows = await tx.$queryRaw<{ n: number }[]>`
      INSERT INTO "branch_counters" ("branch_id", "kind", "next") VALUES (${branchId}::uuid, 'receipt', 2)
      ON CONFLICT ("branch_id", "kind") DO UPDATE SET "next" = "branch_counters"."next" + 1
      RETURNING "next" - 1 AS n`;
    return `${branchCode}-${String(rows[0].n).padStart(6, '0')}`;
  }
}
