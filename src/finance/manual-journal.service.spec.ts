import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ManualJournalService } from './manual-journal.service';

describe('ManualJournalService approval controls', () => {
  const draft = {
    id: 'draft-1', branchId: 'branch-1', createdById: 'creator-1', status: 'SUBMITTED',
    lines: [{ accountCode: '1000', debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0) }, { accountCode: '4000', debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100) }],
  };
  function setup() {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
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
  it('does not allow a draft to be approved before submission', async () => {
    const { service, tx } = setup();
    tx.manualJournalDraft.findUnique.mockResolvedValue({ ...draft, status: 'DRAFT' });
    await expect(service.approve({ userId: 'reviewer-1', branchScope: { kind: 'all' } } as never, 'draft-1')).rejects.toThrow(ConflictException);
  });
});
