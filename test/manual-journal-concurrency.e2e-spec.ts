import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

describe('manual journal posting and reversal (PostgreSQL concurrency)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let creatorToken: string;
  let reviewerToken: string;
  let branchId: string;
  let creatorId: string;
  let accountCodes: string[];

  const http = () => request(app.getHttpServer());
  const post = (token: string, url: string, body: object = {}) =>
    http().post(url).set('Authorization', `Bearer ${token}`).send(body);

  jest.setTimeout(60_000);

  async function waitForBlockedAdvisoryLocks(expected: number) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS n
           FROM pg_stat_activity
          WHERE wait_event_type = 'Lock'
            AND state = 'active'
            AND query ILIKE '%pg_advisory_xact_lock%'`,
      );
      if ((rows[0]?.n ?? 0) >= expected) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`expected ${expected} requests waiting on the manual-journal advisory lock`);
  }

  async function whileDraftLockHeld<T>(draftId: string, expectedWaiters: number, operation: () => Promise<T>) {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let locked!: () => void;
    const acquired = new Promise<void>((resolve) => { locked = resolve; });
    const lockTransaction = prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${draftId}, 71032))`;
      locked();
      await gate;
    }, { timeout: 30_000 });

    await acquired;
    const pending = Promise.resolve().then(operation);
    try {
      await waitForBlockedAdvisoryLocks(expectedWaiters);
    } finally {
      release();
    }
    await lockTransaction;
    return pending;
  }

  async function createApprovedDraft() {
    const created = await post(creatorToken, '/finance/manual-journals', {
      branchId,
      currency: 'SDG',
      memo: 'ACC-01C concurrency test',
      lines: [
        { accountCode: accountCodes[0], debit: '125.00', credit: '0' },
        { accountCode: accountCodes[1], debit: '0', credit: '125.00' },
      ],
    }).expect(201);

    await post(creatorToken, `/finance/manual-journals/${created.body.id}/submit`).expect((res) => {
      if (res.status !== 201) throw new Error(`submit failed (${res.status}): ${JSON.stringify(res.body)}`);
    });
    await post(reviewerToken, `/finance/manual-journals/${created.body.id}/approve`).expect((res) => {
      if (res.status !== 201) throw new Error(`approve failed (${res.status}): ${JSON.stringify(res.body)}`);
    });
    return created.body.id as string;
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const creator = await staffWithToken(app, prisma, '+249900000981', [{ role: 'OWNER' }]);
    const reviewer = await staffWithToken(app, prisma, '+249900000982', [{ role: 'OWNER' }]);
    creatorToken = creator.token;
    reviewerToken = reviewer.token;
    creatorId = creator.userId;

    branchId = (await post(creatorToken, '/branches', { code: 'MJCA', name: 'Manual Journal Concurrency A' }).expect(201)).body.id;
    const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Khartoum', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    await post(creatorToken, '/finance/periods', { branchId, name: 'Concurrency test period', startsOn: localDate, endsOn: localDate }).expect(201);
    const accounts = await prisma.ledgerAccount.findMany({
      where: { isActive: true, isPosting: true },
      orderBy: { code: 'asc' },
      take: 2,
      select: { code: true },
    });
    if (accounts.length !== 2) throw new Error('ACC-01C concurrency test requires two active posting accounts');
    accountCodes = accounts.map((account) => account.code);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('posts a single ledger entry when two requests race for the same approved draft', async () => {
    const draftId = await createApprovedDraft();
    const results = await whileDraftLockHeld(draftId, 2, () => Promise.all([
      post(reviewerToken, `/finance/manual-journals/${draftId}/post`),
      post(reviewerToken, `/finance/manual-journals/${draftId}/post`),
    ]));

    expect(results.every((result) => result.status === 201)).toBe(true);
    const draft = await prisma.manualJournalDraft.findUniqueOrThrow({ where: { id: draftId } });
    expect(draft.status).toBe('POSTED');
    expect(draft.postedEntryId).toBeTruthy();
    expect(await prisma.journalEntry.count({ where: { sourceType: 'MANUAL_JOURNAL', sourceId: draftId } })).toBe(1);
  });

  it('creates a single reversal when two requests race to reverse the same posted draft', async () => {
    const draftId = await createApprovedDraft();
    await post(reviewerToken, `/finance/manual-journals/${draftId}/post`).expect(201);
    const before = await prisma.manualJournalDraft.findUniqueOrThrow({ where: { id: draftId } });
    if (!before.postedEntryId) throw new Error('postedEntryId missing after posting');

    const results = await whileDraftLockHeld(draftId, 2, () => Promise.all([
      post(reviewerToken, `/finance/manual-journals/${draftId}/reverse`, { memo: 'Concurrency reversal test' }),
      post(reviewerToken, `/finance/manual-journals/${draftId}/reverse`, { memo: 'Concurrency reversal test' }),
    ]));

    expect(results.every((result) => result.status === 201)).toBe(true);
    const draft = await prisma.manualJournalDraft.findUniqueOrThrow({ where: { id: draftId } });
    expect(draft.reversedEntryId).toBeTruthy();
    expect(await prisma.journalEntry.count({ where: { reversalOfId: before.postedEntryId } })).toBe(1);
  });

  it('keeps draft ownership and branch scope separate from the reviewer identity', async () => {
    const draftId = await createApprovedDraft();
    const draft = await prisma.manualJournalDraft.findUniqueOrThrow({ where: { id: draftId } });
    expect(draft.createdById).toBe(creatorId);
    expect(draft.approvedById).not.toBe(creatorId);
  });
});
