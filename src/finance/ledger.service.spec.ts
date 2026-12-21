import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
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

  function setup(accounts: Array<{ code: string; isPosting: boolean; isActive: boolean }>, mode = 'DISABLED', openCount = 0) {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([{ timezone: 'Africa/Cairo', mode, openCount, firstOpen: 480, finalClose: 1320, isWithinHours: true, isClosed: false, localMinute: 600, postingAt: new Date('2026-12-20T08:00:00.000Z') }]),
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

  it('rejects posting in MANUAL mode without exactly one open branch-local period', async () => {
    const { service, tx } = setup([
      { code: '1000', isPosting: true, isActive: true },
      { code: '4000', isPosting: true, isActive: true },
    ], 'MANUAL', 0);
    await expect(service.post(tx, entry)).rejects.toThrow(ConflictException);
    expect(tx.journalEntry.create).not.toHaveBeenCalled();
  });

  it('rejects posting in a gap between two scheduled opening intervals', async () => {
    const { service, tx } = setup([
      { code: '1000', isPosting: true, isActive: true },
      { code: '4000', isPosting: true, isActive: true },
    ], 'AUTO_DAILY', 1);
    (tx.$queryRaw as jest.Mock).mockResolvedValue([{
      timezone: 'Africa/Cairo', mode: 'AUTO_DAILY', openCount: 1,
      firstOpen: 480, finalClose: 1320, isWithinHours: false, isClosed: false,
      localMinute: 900, postingAt: new Date('2026-12-20T13:00:00.000Z'),
    }]);
    await expect(service.post(tx, entry)).rejects.toThrow(ConflictException);
    expect(tx.journalEntry.create).not.toHaveBeenCalled();
  });

  it('rejects ambiguous overlapping OPEN periods instead of choosing one', async () => {
    const { service, tx } = setup([
      { code: '1000', isPosting: true, isActive: true },
      { code: '4000', isPosting: true, isActive: true },
    ], 'AUTO_DAILY', 2);
    await expect(service.post(tx, entry)).rejects.toThrow(ConflictException);
  });

  it('posts in DISABLED mode without a period while retaining the single ledger writer', async () => {
    const { service, tx } = setup([
      { code: '1000', isPosting: true, isActive: true },
      { code: '4000', isPosting: true, isActive: true },
    ]);
    await expect(service.post(tx, entry)).resolves.toBe('entry-1');
    expect(tx.journalEntry.create).toHaveBeenCalledTimes(1);
  });
});
