import { Prisma, type DebtEntryMode } from '@prisma/client';
import { fmt, ZERO } from '../common/money';

// SET-DEBT-06: the door's rule for a member who owes money, per branch. A branch with no row keeps the rule as it was
// before this setting (F-37): any amount above zero denies entry.
export interface EntrySettings {
  debtMode: DebtEntryMode;
  debtAllowance: Prisma.Decimal;
}

export interface EntrySettingsResponse {
  branchId: string;
  currency: string;
  debtMode: DebtEntryMode;
  debtAllowance: string;
}

export const DEFAULT_ENTRY_SETTINGS: EntrySettings = { debtMode: 'BLOCK', debtAllowance: ZERO };

type Db = Pick<Prisma.TransactionClient, 'memberEntrySettings'>;

export async function loadEntrySettings(db: Db, branchId: string): Promise<EntrySettings> {
  const row = await db.memberEntrySettings.findUnique({ where: { branchId } });
  return row ? { debtMode: row.debtMode, debtAllowance: new Prisma.Decimal(row.debtAllowance) } : DEFAULT_ENTRY_SETTINGS;
}

// What the door does with this balance: 'BLOCK' denies entry, 'WARN' admits and tells reception, null admits as usual.
// The rule applies only when the member owes more than the allowance; a credit or a zero balance never triggers it.
export function debtRule(balance: Prisma.Decimal, settings: EntrySettings): 'BLOCK' | 'WARN' | null {
  if (settings.debtMode === 'IGNORE') return null;
  if (!balance.greaterThan(0) || !balance.greaterThan(settings.debtAllowance)) return null;
  return settings.debtMode;
}

export function toEntrySettingsResponse(branchId: string, currency: string, settings: EntrySettings): EntrySettingsResponse {
  return { branchId, currency, debtMode: settings.debtMode, debtAllowance: fmt(settings.debtAllowance) };
}
