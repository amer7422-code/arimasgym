import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { validateSync } from 'class-validator';
import { ManualJournalLineDto } from './manual-journal.dto';
import { ManualJournalService } from './manual-journal.service';

describe('ManualJournalService approval controls', () => {
  const draft = {
    id: 'draft-1', branchId: 'branch-1', createdById: 'creator-1', status: 'SUBMITTED',
    lines: [{ accountCode: '1000', debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0) }, { accountCode: '4000', debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100) }],
  };
  function setup() {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      $executeRaw: jest.fn().mockResolvedValue(1),
      ledgerAccount: { findMany: jest.fn().mockResolvedValue([{ code: '1000', isActive: true, isPosting: true }, { code: '4000', isActive: true, isPosting: true }]) },
      manualJournalDraft: {
        findUnique: jest.fn().mockResolvedValue(draft),
        update: jest.fn().mockResolvedValue({ ...draft, status: 'APPROVED' }),
      },
    };
    const prisma = { $transaction: jest.fn(async (fn: (tx: Prisma.TransactionClient) => unknown) => fn(tx as unknown as Prisma.TransactionClient)) };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const ledger = { post: jest.fn(), reverse: jest.fn() };
    return { service: new ManualJournalService(prisma as never, ledger as never, audit as never), tx, audit, ledger };
  }
  it('prevents the creator from approving their own submitted journal', async () => {
    const { service, tx } = setup();
    await expect(service.approve({ userId: 'creator-1', branchScope: { kind: 'all' } } as never, 'draft-1')).rejects.toThrow(ConflictException);
    expect(tx.manualJournalDraft.update).not.toHaveBeenCalled();
  });
  it('allows a different authorized reviewer to approve a balanced submission', async () => {
    const { service, tx, audit } = setup();
    await expect(service.approve({ userId: 'reviewer-1', branchScope: { kind: 'all' } } as never, 'draft-1')).resolves.toMatchObject({ status: 'APPROVED' });
    expect(tx.manualJournalDraft.update).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'MANUAL_JOURNAL_APPROVED' }), tx);
  });
  it('takes the branch lock before the draft lock for month-end serialization', async () => {
    const { service, tx } = setup();
    await service.approve({ userId: 'reviewer-1', branchScope: { kind: 'all' } } as never, 'draft-1');
    const lockSql = tx.$executeRaw.mock.calls.map(([parts]) => parts.join(''));
    expect(lockSql).toHaveLength(2);
    expect(lockSql[0]).toContain('71031');
    expect(lockSql[1]).toContain('71032');
  });
  it('does not allow a draft to be approved before submission', async () => {
    const { service, tx } = setup();
    tx.manualJournalDraft.findUnique.mockResolvedValue({ ...draft, status: 'DRAFT' });
    await expect(service.approve({ userId: 'reviewer-1', branchScope: { kind: 'all' } } as never, 'draft-1')).rejects.toThrow(ConflictException);
  });

  it('returns the existing journal entry when a posted draft is retried', async () => {
    const { service, tx, ledger } = setup();
    tx.manualJournalDraft.findUnique.mockResolvedValue({ ...draft, status: 'POSTED', postedEntryId: 'entry-1' });
    await expect(service.post({ userId: 'poster-1', branchScope: { kind: 'all' } } as never, 'draft-1')).resolves.toMatchObject({ journalEntryId: 'entry-1' });
    expect(ledger.post).not.toHaveBeenCalled();
  });
  it('returns the existing reversal when reversal is retried', async () => {
    const { service, tx, ledger } = setup();
    tx.manualJournalDraft.findUnique.mockResolvedValue({ ...draft, status: 'POSTED', postedEntryId: 'entry-1', reversedEntryId: 'reversal-1' });
    await expect(service.reverse({ userId: 'reviewer-1', branchScope: { kind: 'all' } } as never, 'draft-1', {} as never)).resolves.toMatchObject({ reversedEntryId: 'reversal-1' });
    expect(ledger.reverse).not.toHaveBeenCalled();
  });
  it('hides drafts outside the caller branch scope', async () => {
    const { service, tx } = setup();
    await expect(service.approve({ userId: 'reviewer-1', branchScope: { kind: 'some', branchIds: ['branch-2'] } } as never, 'draft-1')).rejects.toThrow('Manual journal draft not found');
    expect(tx.manualJournalDraft.update).not.toHaveBeenCalled();
  });
});

describe('ManualJournalService draft creation concurrency', () => {
  it('takes the branch lock before inserting a draft so month-end checks cannot race creation', async () => {
    const calls: string[] = [];
    const tx = {
      $executeRaw: jest.fn(async (parts: TemplateStringsArray) => { calls.push(parts.join('')); return 1; }),
      manualJournalDraft: {
        create: jest.fn(async ({ data }: { data: unknown }) => {
          calls.push('create');
          return { id: 'draft-new', lines: [], ...(data as object) };
        }),
      },
    };
    const prisma = {
      branch: { findUnique: jest.fn().mockResolvedValue({ isActive: true, currency: 'EGP' }) },
      $transaction: jest.fn(async (fn: (client: unknown) => unknown) => fn(tx)),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const service = new ManualJournalService(prisma as never, {} as never, audit as never);
    await service.create(
      { userId: 'creator-1', branchScope: { kind: 'all' } } as never,
      {
        branchId: 'branch-1', currency: 'EGP', memo: 'Opening adjustment',
        lines: [
          { accountCode: '1000', debit: '100.00', credit: '0' },
          { accountCode: '4000', debit: '0', credit: '100.00' },
        ],
      } as never,
    );
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('71031');
    expect(calls[1]).toBe('create');
  });
});

describe('ManualJournalLineDto amount precision', () => {
  const validate = (debit: unknown, credit: unknown) => validateSync(Object.assign(new ManualJournalLineDto(), {
    accountCode: '1000', debit, credit,
  }));
  it('accepts values that fit DECIMAL(14,2)', () => {
    expect(validate('999999999999.99', '0')).toHaveLength(0);
  });
  it('rejects more than twelve integer digits', () => {
    expect(validate('1000000000000', '0').some(error => error.property === 'debit')).toBe(true);
  });
  it('rejects more than two fractional digits', () => {
    expect(validate('1.234', '0').some(error => error.property === 'debit')).toBe(true);
  });
  it('rejects numeric values instead of decimal strings', () => {
    expect(validate(100, '0').some(error => error.property === 'debit')).toBe(true);
  });
});
