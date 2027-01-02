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
  // ADV-01: what the staff owe on advances of their salary.
  STAFF_ADVANCES: '1110',
  SALARIES_PAYABLE: '2100',
  OPENING_EQUITY: '3000',
  MEMBERSHIP_REVENUE: '4000',
  STORE_REVENUE: '4100',
  // SRV-02 (owner decision 8): paid service bookings.
  SERVICE_REVENUE: '4200',
  SALARIES_EXPENSE: '5100',
  // FIN-PAGES-01: what an asset was still worth when it was sold for less or written off.
  ASSET_LOSS: '5320',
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
  // ACC-02: only an entry a person dates (a manual journal, the opening balances) says when it counts; every other
  // entry counts the moment it is posted.
  postedAt?: Date;
  lines: LedgerLine[];
}

type Tx = Prisma.TransactionClient;

// The only writer to the journal. Entries are immutable and must balance;
// the database enforces both, this service checks first for a clear error.
@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async post(tx: Tx, entry: PostEntry): Promise<string> {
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
    await this.assertMonthOpen(tx, entry.branchId, entry.postedAt ?? new Date());
    const created = await tx.journalEntry.create({
      data: {
        branchId: entry.branchId,
        currency: entry.currency,
        sourceType: entry.sourceType,
        sourceId: entry.sourceId ?? null,
        memo: entry.memo ?? null,
        createdById: entry.createdById ?? null,
        reversalOfId: entry.reversalOfId ?? null,
        ...(entry.postedAt ? { postedAt: entry.postedAt } : {}),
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
  async reverse(tx: Tx, entryId: string, sourceType: string, createdById: string | null, memo?: string, postedAt?: Date): Promise<string> {
    const original = await tx.journalEntry.findUniqueOrThrow({ where: { id: entryId }, include: { lines: true } });
    return this.post(tx, {
      branchId: original.branchId,
      currency: original.currency,
      sourceType,
      sourceId: original.sourceId,
      memo: memo ?? `reversal of ${original.id}`,
      createdById,
      reversalOfId: original.id,
      postedAt,
      lines: original.lines.map((l) => ({ account: l.accountCode, memberId: l.memberId, debit: l.credit, credit: l.debit })),
    });
  }

  // ACC-02: nothing is posted into a closed month. The database trigger is the guard; this says so in words. A branch
  // that closed nothing has no row here, so its sales never stop.
  private async assertMonthOpen(tx: Tx, branchId: string, at: Date): Promise<void> {
    const closed = await tx.$queryRaw<{ startsOn: string; endsOn: string }[]>`
      SELECT p."starts_on"::text AS "startsOn", p."ends_on"::text AS "endsOn"
      FROM "financial_periods" p INNER JOIN "branches" b ON b."id" = p."branch_id"
      WHERE p."branch_id" = ${branchId}::uuid AND p."status" = 'CLOSED'
        AND (${at}::timestamptz AT TIME ZONE b."timezone")::date BETWEEN p."starts_on" AND p."ends_on"
      LIMIT 1`;
    if (closed.length > 0) throw new ConflictException(`The accounts from ${closed[0].startsOn} to ${closed[0].endsOn} are closed for this branch`);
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
