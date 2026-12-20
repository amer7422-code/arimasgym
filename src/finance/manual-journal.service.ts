import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
type ManualJournalWithLines = Prisma.ManualJournalDraftGetPayload<{ include: { lines: true } }>;
import { AuditService } from '../audit/audit.service';
import { assertBranch, canAccessBranch, type StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import { LedgerService } from './ledger.service';
import type { CreateManualJournalDraftDto, RejectManualJournalDto, ReplaceManualJournalLinesDto, ReverseManualJournalDto } from './manual-journal.dto';

@Injectable()
export class ManualJournalService {
  constructor(private readonly prisma: PrismaService, private readonly ledger: LedgerService, private readonly audit: AuditService) {}

  list(staff: StaffContext, branchId?: string) {
    if (branchId) assertBranch(staff, branchId);
    return this.prisma.manualJournalDraft.findMany({
      where: branchId ? { branchId } : staff.branchScope.kind === 'all' ? {} : { branchId: { in: staff.branchScope.branchIds } },
      include: { lines: true }, orderBy: { createdAt: 'desc' },
    });
  }

  async create(staff: StaffContext, dto: CreateManualJournalDraftDto) {
    assertBranch(staff, dto.branchId);
    this.assertLines(dto.lines);
    const branch = await this.prisma.branch.findUnique({ where: { id: dto.branchId }, select: { isActive: true, currency: true } });
    if (!branch?.isActive) throw new NotFoundException('Branch not found');
    if (branch.currency !== dto.currency) throw new BadRequestException('Draft currency must match the branch currency');
    return this.prisma.$transaction(async tx => {
      // Serialize draft creation with month-end's pending-journal check. Without the
      // branch lock, a new DRAFT could be inserted immediately after the finalizer
      // checks for pending SUBMITTED/APPROVED drafts and before it records CLOSED.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${dto.branchId}, 71031))`;
      const draft = await tx.manualJournalDraft.create({ data: {
        branchId: dto.branchId, currency: dto.currency, memo: dto.memo.trim(), createdById: staff.userId,
        lines: { create: dto.lines.map(line => ({ accountCode: line.accountCode, memberId: line.memberId ?? null, debit: new Prisma.Decimal(line.debit), credit: new Prisma.Decimal(line.credit), description: line.description?.trim() ?? null })) },
      }, include: { lines: true } });
      await this.audit.record({ action: 'MANUAL_JOURNAL_DRAFT_CREATED', entity: 'manual_journal_draft', entityId: draft.id, branchId: draft.branchId, data: { lineCount: draft.lines.length } }, tx);
      return draft;
    });
  }

  async replaceLines(staff: StaffContext, id: string, dto: ReplaceManualJournalLinesDto) {
    this.assertLines(dto.lines);
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 71032))`;
      const draft = await tx.manualJournalDraft.findUnique({ where: { id }, include: { lines: true } });
      if (!draft || !canAccessBranch(staff, draft.branchId)) throw new NotFoundException('Manual journal draft not found');
      if (draft.status !== 'DRAFT' || draft.createdById !== staff.userId) throw new ConflictException('Only the creator may edit a draft');
      await tx.manualJournalDraftLine.deleteMany({ where: { draftId: id } });
      const updated = await tx.manualJournalDraft.update({ where: { id }, data: { lines: { create: dto.lines.map(line => ({ accountCode: line.accountCode, memberId: line.memberId ?? null, debit: new Prisma.Decimal(line.debit), credit: new Prisma.Decimal(line.credit), description: line.description?.trim() ?? null })) } }, include: { lines: true } });
      await this.audit.record({ action: 'MANUAL_JOURNAL_DRAFT_LINES_REPLACED', entity: 'manual_journal_draft', entityId: id, branchId: draft.branchId, data: { lineCount: updated.lines.length } }, tx);
      return updated;
    });
  }

  async submit(staff: StaffContext, id: string) {
    return this.transition(staff, id, async (tx, draft) => {
      if (draft.status !== 'DRAFT' || draft.createdById !== staff.userId) throw new ConflictException('Only the creator may submit a draft');
      this.assertBalanced(draft.lines);
      await this.assertPostable(tx, draft.lines);
      const updated = await tx.manualJournalDraft.update({ where: { id }, data: { status: 'SUBMITTED', submittedById: staff.userId, submittedAt: new Date() }, include: { lines: true } });
      await this.audit.record({ action: 'MANUAL_JOURNAL_SUBMITTED', entity: 'manual_journal_draft', entityId: id, branchId: draft.branchId }, tx);
      return updated;
    });
  }

  async approve(staff: StaffContext, id: string) {
    return this.transition(staff, id, async (tx, draft) => {
      if (draft.status !== 'SUBMITTED') throw new ConflictException('Only submitted drafts can be approved');
      if (draft.createdById === staff.userId) throw new ConflictException('The creator cannot approve their own journal');
      this.assertBalanced(draft.lines);
      await this.assertPostable(tx, draft.lines);
      const updated = await tx.manualJournalDraft.update({ where: { id }, data: { status: 'APPROVED', approvedById: staff.userId, approvedAt: new Date() }, include: { lines: true } });
      await this.audit.record({ action: 'MANUAL_JOURNAL_APPROVED', entity: 'manual_journal_draft', entityId: id, branchId: draft.branchId }, tx);
      return updated;
    });
  }

  async reject(staff: StaffContext, id: string, dto: RejectManualJournalDto) {
    return this.transition(staff, id, async (tx, draft) => {
      if (draft.status !== 'SUBMITTED') throw new ConflictException('Only submitted drafts can be rejected');
      if (draft.createdById === staff.userId) throw new ConflictException('The creator cannot reject their own journal');
      const updated = await tx.manualJournalDraft.update({ where: { id }, data: { status: 'REJECTED', rejectedById: staff.userId, rejectedAt: new Date(), rejectionReason: dto.reason.trim() }, include: { lines: true } });
      await this.audit.record({ action: 'MANUAL_JOURNAL_REJECTED', entity: 'manual_journal_draft', entityId: id, branchId: draft.branchId, data: { reason: dto.reason.trim() } }, tx);
      return updated;
    });
  }

  async post(staff: StaffContext, id: string) {
    return this.prisma.$transaction(async tx => {
      const scope = await tx.manualJournalDraft.findUnique({ where: { id }, select: { branchId: true } });
      if (!scope || !canAccessBranch(staff, scope.branchId)) throw new NotFoundException('Manual journal draft not found');
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scope.branchId}, 71031))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 71032))`;
      const draft = await tx.manualJournalDraft.findUnique({ where: { id }, include: { lines: true } });
      if (!draft || !canAccessBranch(staff, draft.branchId)) throw new NotFoundException('Manual journal draft not found');
      if (draft.status === 'POSTED' && draft.postedEntryId) return { ...draft, journalEntryId: draft.postedEntryId };
      if (draft.status !== 'APPROVED') throw new ConflictException('Only approved drafts can be posted');
      this.assertBalanced(draft.lines);
      const entryId = await this.ledger.post(tx, { branchId: draft.branchId, currency: draft.currency, sourceType: 'MANUAL_JOURNAL', sourceId: draft.id, memo: draft.memo, createdById: staff.userId,
        lines: draft.lines.map(line => ({ account: line.accountCode, memberId: line.memberId, debit: line.debit, credit: line.credit })) });
      const updated = await tx.manualJournalDraft.update({ where: { id }, data: { status: 'POSTED', postedById: staff.userId, postedAt: new Date(), postedEntryId: entryId }, include: { lines: true } });
      await this.audit.record({ action: 'MANUAL_JOURNAL_POSTED', entity: 'manual_journal_draft', entityId: id, branchId: draft.branchId, data: { journalEntryId: entryId } }, tx);
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async reverse(staff: StaffContext, id: string, dto: ReverseManualJournalDto) {
    return this.prisma.$transaction(async tx => {
      const scope = await tx.manualJournalDraft.findUnique({ where: { id }, select: { branchId: true } });
      if (!scope || !canAccessBranch(staff, scope.branchId)) throw new NotFoundException('Manual journal draft not found');
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scope.branchId}, 71031))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 71032))`;
      const draft = await tx.manualJournalDraft.findUnique({ where: { id } });
      if (!draft || !canAccessBranch(staff, draft.branchId)) throw new NotFoundException('Manual journal draft not found');
      if (draft.status !== 'POSTED' || !draft.postedEntryId) throw new ConflictException('Only posted journals can be reversed');
      if (draft.reversedEntryId) return { ...draft, reversedEntryId: draft.reversedEntryId };
      const reversalId = await this.ledger.reverse(tx, draft.postedEntryId, 'MANUAL_JOURNAL_REVERSAL', staff.userId, dto.memo?.trim());
      const updated = await tx.manualJournalDraft.update({ where: { id }, data: { reversedEntryId: reversalId } });
      await this.audit.record({ action: 'MANUAL_JOURNAL_REVERSED', entity: 'manual_journal_draft', entityId: id, branchId: draft.branchId, data: { reversalEntryId: reversalId } }, tx);
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  private async transition<T>(staff: StaffContext, id: string, action: (tx: Prisma.TransactionClient, draft: ManualJournalWithLines) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async tx => {
      // Use the same branch-then-draft lock order as posting. Month-end finalization
      // holds the branch lock while checking pending journals, so submit/approve/reject
      // must serialize with that check instead of racing it.
      const scope = await tx.manualJournalDraft.findUnique({ where: { id }, select: { branchId: true } });
      if (!scope || !canAccessBranch(staff, scope.branchId)) throw new NotFoundException('Manual journal draft not found');
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scope.branchId}, 71031))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 71032))`;
      const draft = await tx.manualJournalDraft.findUnique({ where: { id }, include: { lines: true } });
      if (!draft || !canAccessBranch(staff, draft.branchId)) throw new NotFoundException('Manual journal draft not found');
      return action(tx, draft);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
  private assertLines(lines: Array<{ debit: string; credit: string }>) {
    if (lines.length < 2 || lines.some(line => (Number(line.debit) > 0) === (Number(line.credit) > 0) || Number(line.debit) < 0 || Number(line.credit) < 0)) throw new BadRequestException('Each line must contain either a positive debit or a positive credit');
    const debit = lines.reduce((sum, line) => sum.plus(line.debit), new Prisma.Decimal(0)), credit = lines.reduce((sum, line) => sum.plus(line.credit), new Prisma.Decimal(0));
    if (!debit.equals(credit) || debit.lte(0)) throw new BadRequestException('Journal lines must balance and total more than zero');
  }
  private async assertPostable(tx: Prisma.TransactionClient, lines: Array<{ accountCode: string }>) {
    const codes = [...new Set(lines.map(line => line.accountCode))];
    const accounts = await tx.ledgerAccount.findMany({ where: { code: { in: codes } }, select: { code: true, isActive: true, isPosting: true } });
    const byCode = new Map(accounts.map(account => [account.code, account]));
    for (const code of codes) {
      const account = byCode.get(code);
      if (!account) throw new BadRequestException(`Unknown ledger account: ${code}`);
      if (!account.isActive) throw new BadRequestException(`Ledger account is inactive: ${code}`);
      if (!account.isPosting) throw new BadRequestException(`Grouping ledger account cannot receive postings: ${code}`);
    }
  }
  private assertBalanced(lines: Array<{ debit: Prisma.Decimal; credit: Prisma.Decimal }>) {
    const debit = lines.reduce((sum, line) => sum.plus(line.debit), new Prisma.Decimal(0));
    const credit = lines.reduce((sum, line) => sum.plus(line.credit), new Prisma.Decimal(0));
    if (lines.length < 2 || debit.isZero() || !debit.equals(credit)) throw new BadRequestException('Journal lines must balance and total more than zero');
  }
}
