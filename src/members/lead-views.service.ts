import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { LeadStatus, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { normalizePhone } from '../auth/identity';
import { assertBranch, type StaffContext } from '../auth/staff-scope';
import { parseCsv } from '../common/csv';
import { addDays, isDateString, localMidnightUtc, todayIn } from '../common/dates';
import { OutboxService } from '../events/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import { loadScreenLayout } from '../screen-layouts/screen-layouts';
import type { LeadBoardQueryDto, LeadCalendarQueryDto, LeadFunnelQueryDto, ImportLeadsDto } from './members.dto';
import type { ImportLeadsResponse, ImportLeadsRowError, LeadBoardResponse, LeadCalendarResponse, LeadFunnelResponse, LeadSourceRow, LeadSourcesResponse } from './leads.response';

// LEADS-01: other ways to look at the leads list (stages, calendar, report by source) and leads from a file. The leads
// themselves are still written by LeadsService; only the import adds rows here.

export const OPEN_STAGES: LeadStatus[] = ['NEW', 'CONTACTED', 'TRIAL'];
export const STAGES: LeadStatus[] = [...OPEN_STAGES, 'CONVERTED', 'LOST'];
export const LEAD_IMPORT_COLUMNS = ['full_name', 'phone', 'source', 'next_follow_up', 'notes'] as const;
const PER_STAGE = 30;
const CALENDAR_LIMIT = 1000;
const MAX_PERIOD_DAYS = 366;
const MAX_IMPORT_ROWS = 2000;
// A follow-up date from a file has no time of day: it falls at nine in the morning in the branch.
const FOLLOW_UP_HOUR = 9;
const WITH_REFERRER = { followUps: { orderBy: { createdAt: 'desc' as const }, take: 5 }, referredBy: { select: { fullName: true, memberNo: true } } };

/** One row per source, the most leads first; a source differs only by its spaces and letter case counts once. */
export function groupSources(rows: readonly { source: string | null; status: LeadStatus; count: number }[]): LeadSourceRow[] {
  const bySource = new Map<string, LeadSourceRow>();
  for (const row of rows) {
    const name = row.source?.trim() || null;
    const key = name?.toLowerCase() ?? '';
    const found = bySource.get(key) ?? { source: name, total: 0, converted: 0, lost: 0 };
    found.total += row.count;
    if (row.status === 'CONVERTED') found.converted += row.count;
    if (row.status === 'LOST') found.lost += row.count;
    bySource.set(key, found);
  }
  return [...bySource.values()].sort((a, b) => b.total - a.total || (a.source ?? '\uffff').localeCompare(b.source ?? '\uffff'));
}

/** The names to offer for a source: the club's list first, then others already written on leads. */
export function sourceNames(listed: readonly string[], used: readonly (string | null)[]): string[] {
  const names = new Map<string, string>();
  for (const name of [...listed, ...used]) {
    const clean = name?.trim();
    if (clean && !names.has(clean.toLowerCase())) names.set(clean.toLowerCase(), clean);
  }
  return [...names.values()];
}

@Injectable()
export class LeadViewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  private async branch(staff: StaffContext, branchId: string): Promise<{ id: string; timezone: string; isActive: boolean }> {
    assertBranch(staff, branchId);
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, timezone: true, isActive: true } });
    if (!branch) throw new NotFoundException('Branch not found');
    return branch;
  }

  // Each stage with its count and its first leads: the open ones by follow-up date, the closed ones by last change.
  async board(staff: StaffContext, dto: LeadBoardQueryDto): Promise<LeadBoardResponse> {
    await this.branch(staff, dto.branchId);
    const counts = await this.prisma.lead.groupBy({ by: ['status'], where: { branchId: dto.branchId }, _count: { _all: true } });
    const stages = await Promise.all(STAGES.map(async (status) => ({
      status,
      count: counts.find((row) => row.status === status)?._count._all ?? 0,
      items: await this.prisma.lead.findMany({
        where: { branchId: dto.branchId, status },
        orderBy: OPEN_STAGES.includes(status) ? [{ nextFollowUpAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }] : [{ updatedAt: 'desc' }],
        take: PER_STAGE,
        include: WITH_REFERRER,
      }),
    })));
    return { stages };
  }

  // Open leads whose follow-up falls in the month, by day in the branch, and how many are late or have no date.
  async calendar(staff: StaffContext, dto: LeadCalendarQueryDto): Promise<LeadCalendarResponse> {
    const branch = await this.branch(staff, dto.branchId);
    const today = todayIn(branch.timezone);
    const first = `${dto.month}-01`;
    const nextMonth = `${addDays(first, 31).slice(0, 7)}-01`;
    const open: Prisma.LeadWhereInput = { branchId: branch.id, status: { in: OPEN_STAGES } };
    const [items, overdue, undated] = await Promise.all([
      this.prisma.lead.findMany({
        where: { ...open, nextFollowUpAt: { gte: localMidnightUtc(first, branch.timezone), lt: localMidnightUtc(nextMonth, branch.timezone) } },
        orderBy: [{ nextFollowUpAt: 'asc' }, { id: 'asc' }],
        take: CALENDAR_LIMIT + 1,
        include: WITH_REFERRER,
      }),
      this.prisma.lead.count({ where: { ...open, nextFollowUpAt: { lt: localMidnightUtc(today, branch.timezone) } } }),
      this.prisma.lead.count({ where: { ...open, nextFollowUpAt: null } }),
    ]);
    return {
      month: dto.month, today, overdue, undated,
      truncated: items.length > CALENDAR_LIMIT,
      items: items.slice(0, CALENDAR_LIMIT).map((lead) => ({ ...lead, day: todayIn(branch.timezone, lead.nextFollowUpAt!) })),
    };
  }

  // Leads recorded in the period: where they stand today, how many were followed up at least once, and by source. A stage
  // a lead passed through is not kept, so only the present stage is counted.
  async funnel(staff: StaffContext, dto: LeadFunnelQueryDto): Promise<LeadFunnelResponse> {
    const { from, to } = dto;
    if (!isDateString(from) || !isDateString(to) || from > to) throw new BadRequestException('from/to must be dates with from <= to');
    if (addDays(from, MAX_PERIOD_DAYS) <= to) throw new BadRequestException(`The period can be at most ${MAX_PERIOD_DAYS} days`);
    const branch = await this.branch(staff, dto.branchId);
    const where: Prisma.LeadWhereInput = {
      branchId: branch.id,
      createdAt: { gte: localMidnightUtc(from, branch.timezone), lt: localMidnightUtc(addDays(to, 1), branch.timezone) },
    };
    const [rows, contacted] = await Promise.all([
      this.prisma.lead.groupBy({ by: ['source', 'status'], where, _count: { _all: true } }),
      this.prisma.lead.count({ where: { ...where, OR: [{ status: { not: 'NEW' } }, { followUps: { some: {} } }] } }),
    ]);
    const flat = rows.map((row) => ({ source: row.source, status: row.status, count: row._count._all }));
    const stages = STAGES.map((status) => ({ status, count: flat.filter((row) => row.status === status).reduce((sum, row) => sum + row.count, 0) }));
    return { from, to, total: stages.reduce((sum, row) => sum + row.count, 0), contacted, stages, sources: groupSources(flat) };
  }

  async sources(staff: StaffContext, dto: LeadBoardQueryDto): Promise<LeadSourcesResponse> {
    await this.branch(staff, dto.branchId);
    const [settings, used] = await Promise.all([
      this.prisma.subscriptionSettings.findUnique({ where: { id: 1 }, select: { sources: true } }),
      this.prisma.lead.groupBy({ by: ['source'], where: { branchId: dto.branchId, source: { not: null } }, _count: { _all: true }, orderBy: { _count: { source: 'desc' } }, take: 30 }),
    ]);
    return { sources: sourceNames(settings?.sources ?? [], used.map((row) => row.source)) };
  }

  // Leads from a CSV file, as the members import works: every row is checked first and nothing is saved unless all of
  // them are right. A phone that is a member's, or already an open lead of the branch, is an error.
  async importLeads(staff: StaffContext, dto: ImportLeadsDto): Promise<ImportLeadsResponse> {
    const { dryRun } = dto;
    const branch = await this.branch(staff, dto.branchId);
    if (!branch.isActive) throw new BadRequestException('Unknown or inactive branch');
    let parsed;
    try {
      parsed = parseCsv(dto.csv);
    } catch (error) {
      throw new BadRequestException(`CSV could not be read: ${(error as Error).message}`);
    }
    for (const required of ['full_name', 'phone']) {
      if (!parsed.headers.includes(required)) throw new BadRequestException(`Missing column ${required}`);
    }
    const unknown = parsed.headers.filter((header) => !(LEAD_IMPORT_COLUMNS as readonly string[]).includes(header));
    if (unknown.length > 0) throw new BadRequestException(`Unknown columns: ${unknown.join(', ')}`);
    if (parsed.rows.length === 0) throw new BadRequestException('No data rows');
    if (parsed.rows.length > MAX_IMPORT_ROWS) throw new BadRequestException(`At most ${MAX_IMPORT_ROWS} rows per import`);
    const file = parsed.rows;

    return this.prisma.$transaction(async (tx) => {
      // Two files for one branch at once are read one after the other, so the second sees the first one's phones.
      await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`leads-import:${branch.id}`}, 0))) AS "leads_import_lock"`;
      const layout = await loadScreenLayout(tx, 'leads');
      const phones = file.map((row) => normalizePhone(row.phone ?? '')).filter((phone): phone is string => phone !== null);
      const [members, leads] = await Promise.all([
        tx.member.findMany({ where: { phone: { in: phones } }, select: { phone: true } }),
        tx.lead.findMany({ where: { branchId: branch.id, phone: { in: phones }, status: { in: OPEN_STAGES } }, select: { phone: true } }),
      ]);
      const memberPhones = new Set(members.map((row) => row.phone));
      const leadPhones = new Set(leads.map((row) => row.phone));

      const errors: ImportLeadsRowError[] = [];
      const seen = new Set<string>();
      const valid = file.map((row, index) => {
        const err = (field: string, message: string) => errors.push({ row: index + 1, field, message });
        const fullName = (row.full_name ?? '').trim();
        if (fullName.length < 2 || fullName.length > 120) err('full_name', 'required, 2 to 120 characters');
        const phone = normalizePhone(row.phone ?? '');
        if (!phone) err('phone', 'must be in international format, e.g. +249912345678');
        else if (seen.has(phone)) err('phone', 'duplicate phone in this file');
        else if (memberPhones.has(phone)) err('phone', 'this phone belongs to a member');
        else if (leadPhones.has(phone)) err('phone', 'an open lead with this phone already exists');
        if (phone) seen.add(phone);
        const source = (row.source ?? '').trim();
        if (source.length > 60) err('source', 'at most 60 characters');
        else if (!source && layout.fields.source === 'REQUIRED') err('source', 'required on the leads screen');
        const day = (row.next_follow_up ?? '').trim();
        if (day && !isDateString(day)) err('next_follow_up', 'YYYY-MM-DD');
        else if (!day && layout.fields.nextFollowUpAt === 'REQUIRED') err('next_follow_up', 'required on the leads screen');
        const notes = (row.notes ?? '').trim();
        if (notes.length > 2000) err('notes', 'at most 2000 characters');
        return { fullName, phone: phone ?? '', source: source || null, day, notes: notes || null };
      });
      const summary = { rows: file.length, withFollowUp: valid.filter((row) => row.day).length };
      if (errors.length > 0 || dryRun) return { dryRun, ok: errors.length === 0, imported: 0, summary, errors };

      const rows = valid.map((row) => ({
        id: randomUUID(), branchId: branch.id, fullName: row.fullName, phone: row.phone, source: row.source, notes: row.notes, createdById: staff.userId,
        nextFollowUpAt: row.day ? new Date(localMidnightUtc(row.day, branch.timezone).getTime() + FOLLOW_UP_HOUR * 3_600_000) : null,
      }));
      await tx.lead.createMany({ data: rows });
      for (const row of rows) {
        await this.outbox.append(tx, {
          eventType: 'crm.lead.created', aggregateType: 'lead', aggregateId: row.id,
          branchId: branch.id, payload: { leadId: row.id, branchId: branch.id, status: 'NEW', referredByMemberId: null },
        });
      }
      await this.audit.record({ action: 'LEADS_IMPORTED', entity: 'branch', entityId: branch.id, branchId: branch.id, data: summary }, tx);
      return { dryRun, ok: true, imported: rows.length, summary, errors };
    }, { timeout: 120_000 });
  }
}
