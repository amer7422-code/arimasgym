import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type { IdentityDocumentType } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { normalizePhone } from '../auth/identity';
import { assertBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { parseCsv } from '../common/csv';
import { isDateString, todayIn, toDbDate } from '../common/dates';
import { fmt, MONEY_PATTERN, toMoney, ZERO } from '../common/money';
import { ACCOUNTS, LedgerService } from '../finance/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import { checkEligibility, type EligibilitySettings } from '../members/eligibility';
import { IDENTITY_TYPES } from '../members/members.dto';
import { normalizeIdentityNumber } from '../members/identity';
import type { ImportMembersResponse, ImportRowErrorResponse } from './imports.response';

export const IMPORT_COLUMNS = [
  'full_name',
  'phone',
  'gender',
  'birth_date',
  'identity_type',
  'identity_number',
  'guardian_name',
  'guardian_phone',
  'guardian_relation',
  'emergency_contact_name',
  'emergency_contact_phone',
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
    if (!hasPermission(staff, 'member.write', branchId)) throw new ForbiddenException('Importing members requires member.write');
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

    const configured = await this.prisma.subscriptionSettings.findUnique({ where: { id: 1 } });
    const eligibilitySettings: EligibilitySettings = {
      requireIdentity: configured?.requireIdentity ?? false,
      requireGuardianForMinors: configured?.requireGuardianForMinors ?? false,
      ptRequiresGymMembership: configured?.ptRequiresGymMembership ?? false,
      ptMinAge: configured?.ptMinAge ?? 16,
      ptPlanTypeIds: configured?.ptPlanTypeIds ?? [],
    };
    const plans = await this.prisma.plan.findMany({ where: { OR: [{ branchId: null }, { branchId }] }, include: { allowedBranches: true } });
    const planByName = new Map(plans.map((p) => [p.name.trim().toLowerCase(), p]));
    const phones = parsed.rows.map((r) => normalizePhone(r.phone ?? '')).filter((p): p is string => p !== null);
    const existing = new Set(
      (await this.prisma.member.findMany({ where: { phone: { in: phones } }, select: { phone: true } })).map((m) => m.phone),
    );
    const identityNumbers = parsed.rows.map((r) => normalizeIdentityNumber(r.identity_number ?? '')).filter(Boolean);
    const existingIdentityRows = identityNumbers.length
      ? await this.prisma.member.findMany({
          where: { identityNumber: { in: identityNumbers } },
          select: { identityType: true, identityNumber: true },
        })
      : [];
    const existingIdentityKeys = new Set(existingIdentityRows.map((m) => `${m.identityType}:${m.identityNumber}`));

    const errors: ImportRowErrorResponse[] = [];
    const seen = new Set<string>();
    const seenIdentities = new Set<string>();
    const valid = parsed.rows.map((r, i) => {
      const row = i + 1;
      const err = (field: string, message: string) => errors.push({ row, field, message });
      const fullName = r.full_name ?? '';
      if (fullName.length < 2) err('full_name', 'required, at least 2 characters');
      if (fullName.length > 120) err('full_name', 'at most 120 characters');
      const phone = normalizePhone(r.phone ?? '');
      if (!phone) err('phone', 'must be in international format, e.g. +249912345678');
      else if (phone.length > 30) err('phone', 'at most 30 characters');
      else if (existing.has(phone)) err('phone', 'a member with this phone already exists');
      else if (seen.has(phone)) err('phone', 'duplicate phone in this file');
      if (phone) seen.add(phone);
      const gender = (r.gender ?? '').toUpperCase();
      if (gender && gender !== 'MALE' && gender !== 'FEMALE') err('gender', 'MALE or FEMALE');

      const birthDate = (r.birth_date ?? '').trim();
      if (birthDate && !isDateString(birthDate)) err('birth_date', 'YYYY-MM-DD required');
      const identityTypeRaw = (r.identity_type ?? '').trim().toUpperCase();
      const identityNumber = normalizeIdentityNumber(r.identity_number ?? '');
      const identityTypeValid = Boolean(identityTypeRaw && (IDENTITY_TYPES as readonly string[]).includes(identityTypeRaw));
      if (identityTypeRaw && !identityTypeValid) err('identity_type', 'NATIONAL_ID, PASSPORT, RESIDENCE_PERMIT or OTHER');
      if (Boolean(identityTypeRaw) !== Boolean(identityNumber)) err('identity_type', 'identity_type and identity_number must be supplied together');
      if (identityNumber && (identityNumber.length < 3 || identityNumber.length > 40)) err('identity_number', '3 to 40 characters after removing spaces and dashes');
      const identityKey = identityTypeValid && identityNumber ? `${identityTypeRaw}:${identityNumber}` : '';
      if (identityKey && existingIdentityKeys.has(identityKey)) err('identity_number', 'this identity document already belongs to a member');
      else if (identityKey && seenIdentities.has(identityKey)) err('identity_number', 'duplicate identity document in this file');
      if (identityKey) seenIdentities.add(identityKey);

      const guardianName = (r.guardian_name ?? '').trim();
      const guardianPhoneRaw = (r.guardian_phone ?? '').trim();
      const guardianPhone = guardianPhoneRaw ? normalizePhone(guardianPhoneRaw) : null;
      if (guardianName.length > 120 || (guardianName && guardianName.length < 2)) err('guardian_name', '2 to 120 characters');
      if (guardianPhoneRaw && !guardianPhone) err('guardian_phone', 'must be in international format, e.g. +249912345678');
      if (guardianPhone && guardianPhone.length > 30) err('guardian_phone', 'at most 30 characters');
      const guardianRelation = (r.guardian_relation ?? '').trim();
      if (guardianRelation.length > 40) err('guardian_relation', 'at most 40 characters');
      const emergencyContactName = (r.emergency_contact_name ?? '').trim();
      if (emergencyContactName.length > 120) err('emergency_contact_name', 'at most 120 characters');
      const emergencyPhoneRaw = (r.emergency_contact_phone ?? '').trim();
      const emergencyContactPhone = emergencyPhoneRaw ? normalizePhone(emergencyPhoneRaw) : null;
      if (emergencyPhoneRaw && !emergencyContactPhone) err('emergency_contact_phone', 'must be in international format, e.g. +249912345678');
      if (emergencyContactPhone && emergencyContactPhone.length > 30) err('emergency_contact_phone', 'at most 30 characters');
      const hasContactData = Boolean(guardianName || guardianPhoneRaw || guardianRelation || emergencyContactName || emergencyPhoneRaw);
      if (hasContactData && !hasPermission(staff, 'member.contact.manage', branchId)) {
        err('guardian_name', 'guardian/emergency contact fields require member.contact.manage');
      }
      const rowHasInvalidBirthDate = Boolean(birthDate && !isDateString(birthDate));
      if (!rowHasInvalidBirthDate) {
        const eligibilityIssues = checkEligibility(eligibilitySettings, {
          gender: gender === 'MALE' || gender === 'FEMALE' ? gender : null,
          birthDate: birthDate || null,
          hasIdentity: identityTypeValid && Boolean(identityNumber),
          hasGuardian: Boolean(guardianName && guardianPhone),
          hasGymMembership: false,
        }, null, todayIn(branch.timezone));
        for (const issue of eligibilityIssues) {
          const field = issue.code === 'IDENTITY_REQUIRED' ? 'identity_type' : 'guardian_name';
          err(field, issue.message);
        }
      }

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
        birthDate: birthDate && isDateString(birthDate) ? birthDate : null,
        identityType: identityTypeValid ? identityTypeRaw as IdentityDocumentType : null,
        identityNumber: identityTypeValid && identityNumber ? identityNumber : null,
        guardianName: guardianName || null,
        guardianPhone,
        guardianRelation: guardianRelation || null,
        emergencyContactName: emergencyContactName || null,
        emergencyContactPhone,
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
        // Re-read settings inside the write transaction: a setting change after preview must not bypass policy.
        const currentSettings = await tx.subscriptionSettings.findUnique({ where: { id: 1 } });
        const currentEligibilitySettings: EligibilitySettings = {
          requireIdentity: currentSettings?.requireIdentity ?? false,
          requireGuardianForMinors: currentSettings?.requireGuardianForMinors ?? false,
          ptRequiresGymMembership: currentSettings?.ptRequiresGymMembership ?? false,
          ptMinAge: currentSettings?.ptMinAge ?? 16,
          ptPlanTypeIds: currentSettings?.ptPlanTypeIds ?? [],
        };
        for (const v of valid) {
          const issues = checkEligibility(currentEligibilitySettings, {
            gender: v.gender,
            birthDate: v.birthDate,
            hasIdentity: Boolean(v.identityType && v.identityNumber),
            hasGuardian: Boolean(v.guardianName && v.guardianPhone),
            hasGymMembership: false,
          }, null, todayIn(branch.timezone));
          if (issues.length) throw new BadRequestException(issues.map((issue) => issue.message).join('; '));
          const hasContactData = Boolean(v.guardianName || v.guardianPhone || v.guardianRelation || v.emergencyContactName || v.emergencyContactPhone);
          if (hasContactData && !hasPermission(staff, 'member.contact.manage', branchId)) {
            throw new ForbiddenException('Importing guardian/emergency contact fields requires member.contact.manage');
          }
          const member = await tx.member.create({
            data: {
              fullName: v.fullName, phone: v.phone, gender: v.gender, homeBranchId: branchId,
              birthDate: v.birthDate ? toDbDate(v.birthDate) : undefined,
              identityType: v.identityType ?? undefined, identityNumber: v.identityNumber ?? undefined,
              guardianName: v.guardianName ?? undefined, guardianPhone: v.guardianPhone ?? undefined,
              guardianRelation: v.guardianRelation ?? undefined,
              emergencyContactName: v.emergencyContactName ?? undefined, emergencyContactPhone: v.emergencyContactPhone ?? undefined,
            },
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
                currency: v.plan.currency,
                access: v.plan.access,
                allowedBranchIds:
                  v.plan.access === 'HOME_BRANCH'
                    ? [branchId]
                    : v.plan.access === 'SELECTED_BRANCHES'
                      ? v.plan.allowedBranches.map((b) => b.branchId)
                      : [],
                remainingSessions: v.remainingSessions,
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
