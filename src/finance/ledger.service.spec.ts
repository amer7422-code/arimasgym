import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ZERO } from '../common/money';
import { LedgerService, type PostEntry } from './ledger.service';

describe('LedgerService chart-of-accounts posting guards', () => {
  const entry: PostEntry = {
    branchId: 'branch-1',
    currency: 'EGP',
    sourceType: 'TEST',
    lines: [
      { account: '1000', debit: new Prisma.Decimal(25) },
      { account: '4000', credit: new Prisma.Decimal(25) },
    ],
  };

  function setup(accounts: Array<{ code: string; isPosting: boolean; isActive: boolean }>) {
    const tx = {
      ledgerAccount: { findMany: jest.fn().mockResolvedValue(accounts) },
      journalEntry: { create: jest.fn().mockResolvedValue({ id: 'entry-1' }) },
    } as unknown as Prisma.TransactionClient;
    return { service: new LedgerService({} as never), tx };
  }

  it('rejects an unknown account before creating a journal entry', async () => {
    const { service, tx } = setup([{ code: '1000', isPosting: true, isActive: true }]);
    await expect(service.post(tx, entry)).rejects.toThrow(BadRequestException);
    expect(tx.journalEntry.create).not.toHaveBeenCalled();
  });

  it('rejects inactive and grouping accounts', async () => {
    const inactive = setup([
      { code: '1000', isPosting: true, isActive: false },
      { code: '4000', isPosting: true, isActive: true },
    ]);
    await expect(inactive.service.post(inactive.tx, entry)).rejects.toThrow('inactive');

    const grouping = setup([
      { code: '1000', isPosting: false, isActive: true },
      { code: '4000', isPosting: true, isActive: true },
    ]);
    await expect(grouping.service.post(grouping.tx, entry)).rejects.toThrow('grouping account');
  });

  it('posts through the existing journal writer when all accounts are active posting leaves', async () => {
    const { service, tx } = setup([
      { code: '1000', isPosting: true, isActive: true },
      { code: '4000', isPosting: true, isActive: true },
    ]);
    await expect(service.post(tx, entry)).resolves.toBe('entry-1');
    expect(tx.journalEntry.create).toHaveBeenCalledTimes(1);
  });
});
