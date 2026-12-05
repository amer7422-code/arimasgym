import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ZERO } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';

export const ACCOUNTS = {
  CASH: '1000',
  CARD: '1010',
  BANK: '1020',
  WALLET: '1030',
  RECEIVABLES: '1100',
  OPENING_EQUITY: '3000',
  MEMBERSHIP_REVENUE: '4000',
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

  // A member may transact in more than one branch currency. Never net currencies together.
  async memberBalances(memberId: string, db: Tx | PrismaService = this.prisma): Promise<{ currency: string; balance: Prisma.Decimal }[]> {
    const rows = await db.$queryRaw<{ currency: string; balance: Prisma.Decimal }[]>`
      SELECT e."currency", COALESCE(SUM(l."debit" - l."credit"), 0)::numeric AS balance
      FROM "journal_lines" l
      JOIN "journal_entries" e ON e."id" = l."entry_id"
      WHERE l."member_id" = ${memberId}::uuid AND l."account_code" = ${ACCOUNTS.RECEIVABLES}
      GROUP BY e."currency"
      ORDER BY e."currency"`;
    return rows.map((row) => ({ currency: row.currency, balance: new Prisma.Decimal(row.balance) }));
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
