import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { normalizePhone } from '../auth/identity';
import { assertBranch, type StaffContext } from '../auth/staff-scope';
import { parseCsv } from '../common/csv';
import { isDateString, toDbDate } from '../common/dates';
import { fmt, MONEY_PATTERN, toMoney, ZERO } from '../common/money';
import { ACCOUNTS, LedgerService } from '../finance/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import type { ImportMembersResponse, ImportRowErrorResponse } from './imports.response';

export const IMPORT_COLUMNS = [
  'full_name',
  'phone',
  'gender',
  'plan_name',
  'start_date',
  'end_date',
  'remaining_sessions',
  'opening_balance',
] as const;
const MAX_ROWS = 5000;

// Members (and optionally their current subscription and opening balance) from a
// previous system. All rows are checked first; nothing is written unless every row
// is valid. dryRun=true only reports what would happen.
@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async importMembers(staff: StaffContext, branchId: string, csv: string, dryRun: boolean): Promise<ImportMembersResponse> {
    assertBranch(staff, branchId);
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');

    let parsed;
    try {
      parsed = parseCsv(csv);
    } catch (error) {
      throw new BadRequestException(`CSV could not be read: ${(error as Error).message}`);
    }
    for (const required of ['full_name', 'phone']) {
      if (!parsed.headers.includes(required)) throw new BadRequestException(`Missing column ${required}`);
    }
    const unknown = parsed.headers.filter((h) => !(IMPORT_COLUMNS as readonly string[]).includes(h));
    if (unknown.length > 0) throw new BadRequestException(`Unknown columns: ${unknown.join(', ')}`);
    if (parsed.rows.length === 0) throw new BadRequestException('No data rows');
    if (parsed.rows.length > MAX_ROWS) throw new BadRequestException(`At most ${MAX_ROWS} rows per import`);

    const plans = await this.prisma.plan.findMany({ where: { OR: [{ branchId: null }, { branchId }] }, include: { allowedBranches: true } });
    const planByName = new Map(plans.map((p) => [p.name.trim().toLowerCase(), p]));
    const phones = parsed.rows.map((r) => normalizePhone(r.phone ?? '')).filter((p): p is string => p !== null);
    const existing = new Set(
      (await this.prisma.member.findMany({ where: { phone: { in: phones } }, select: { phone: true } })).map((m) => m.phone).filter((p): p is string => p !== null),
    );

    const errors: ImportRowErrorResponse[] = [];
    const seen = new Set<string>();
    const valid = parsed.rows.map((r, i) => {
      const row = i + 1;
      const err = (field: string, message: string) => errors.push({ row, field, message });
      const fullName = r.full_name ?? '';
      if (fullName.length < 2) err('full_name', 'required, at least 2 characters');
      const phone = normalizePhone(r.phone ?? '');
      if (!phone) err('phone', 'must be in international format, e.g. +249912345678');
      else if (existing.has(phone)) err('phone', 'a member with this phone already exists');
      else if (seen.has(phone)) err('phone', 'duplicate phone in this file');
      if (phone) seen.add(phone);
      const gender = (r.gender ?? '').toUpperCase();
      if (gender && gender !== 'MALE' && gender !== 'FEMALE') err('gender', 'MALE or FEMALE');

      const planName = (r.plan_name ?? '').trim();
      const plan = planName ? planByName.get(planName.toLowerCase()) : undefined;
      if (planName && !plan) err('plan_name', 'no plan with this name at this branch');
      const start = r.start_date ?? '';
      const end = r.end_date ?? '';
      if (planName) {
        if (!isDateString(start)) err('start_date', 'YYYY-MM-DD required with a plan');
        if (!isDateString(end)) err('end_date', 'YYYY-MM-DD required with a plan');
        if (isDateString(start) && isDateString(end) && end < start) err('end_date', 'before start_date');
      } else if (start || end || r.remaining_sessions) err('plan_name', 'required when dates or sessions are given');
      const sessionsRaw = r.remaining_sessions ?? '';
      if (sessionsRaw && !/^\d{1,5}$/.test(sessionsRaw)) err('remaining_sessions', 'whole number');
      const balanceRaw = r.opening_balance ?? '';
      if (balanceRaw && !MONEY_PATTERN.test(balanceRaw)) err('opening_balance', 'amount like 1500.00 (zero or more)');

      return {
        fullName,
        phone: phone ?? '',
        gender: (gender || null) as 'MALE' | 'FEMALE' | null,
        plan,
        start,
        end,
        remainingSessions: sessionsRaw ? Number(sessionsRaw) : plan?.sessions ?? null,
        openingBalance: balanceRaw ? toMoney(balanceRaw) : ZERO,
      };
    });

    const summary = {
      rows: parsed.rows.length,
      withSubscription: valid.filter((v) => v.plan).length,
      openingBalanceTotal: fmt(valid.reduce((s, v) => s.plus(v.openingBalance), ZERO)),
    };
    if (errors.length > 0) return { dryRun, ok: false, imported: 0, summary, errors };
    if (dryRun) return { dryRun, ok: true, imported: 0, summary, errors };

    const importId = randomUUID();
    await this.prisma.$transaction(
      async (tx) => {
        for (const v of valid) {
          const member = await tx.member.create({
            data: { fullName: v.fullName, phone: v.phone, gender: v.gender, homeBranchId: branchId },
          });
          if (v.plan) {
            // Imported subscriptions were paid in the old system: no new charge.
            await tx.subscription.create({
              data: {
                memberId: member.id,
                planId: v.plan.id,
                soldAtBranchId: branchId,
                startDate: toDbDate(v.start),
                endDate: toDbDate(v.end),
                listPrice: v.plan.price,
                price: ZERO,
                // SUB-REASONS-02: an imported subscription is not a discounted sale.
                discountAmount: ZERO,
                currency: v.plan.currency,
                access: v.plan.access,
                allowedBranchIds:
                  v.plan.access === 'HOME_BRANCH'
                    ? [branchId]
                    : v.plan.access === 'SELECTED_BRANCHES'
                      ? v.plan.allowedBranches.map((b) => b.branchId)
                      : [],
                remainingSessions: v.remainingSessions,
                // PKG-DAYS-01: entries before the import are not known, so the count starts with the import.
                visitDaysLimit: v.plan.visitDaysLimit,
                visitDaysPeriod: v.plan.visitDaysPeriod,
                maxFreezeDays: v.plan.maxFreezeDays,
                createdById: staff.userId,
              },
            });
          }
          if (v.openingBalance.greaterThan(0)) {
            await this.ledger.post(tx, {
              branchId,
              currency: branch.currency,
              sourceType: 'OPENING_BALANCE',
              sourceId: member.id,
              memo: 'opening balance from import',
              createdById: staff.userId,
              lines: [
                { account: ACCOUNTS.RECEIVABLES, memberId: member.id, debit: v.openingBalance },
                { account: ACCOUNTS.OPENING_EQUITY, credit: v.openingBalance },
              ],
            });
          }
        }
        await this.audit.record({ action: 'MEMBERS_IMPORTED', entity: 'branch', entityId: branchId, branchId, data: summary }, tx);
        await this.outbox.append(tx, {
          eventType: 'operations.members.imported', aggregateType: 'branch', aggregateId: branchId,
          branchId, currency: branch.currency,
          payload: {
            importId, branchId, importedCount: valid.length,
            withSubscription: summary.withSubscription,
            openingBalanceTotal: summary.openingBalanceTotal,
            currency: branch.currency,
          },
        });
      },
      { timeout: 120_000 },
    );
    return { dryRun, ok: true, imported: valid.length, summary, errors };
  }
}
