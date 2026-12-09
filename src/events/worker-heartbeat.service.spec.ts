import { PrismaService } from '../prisma/prisma.service';
import { WorkerHeartbeatService } from './worker-heartbeat.service';

describe('WorkerHeartbeatService', () => {
  const workerHeartbeat = {
    upsert: jest.fn(),
    update: jest.fn(),
    findMany: jest.fn(),
  };
  let service: WorkerHeartbeatService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new WorkerHeartbeatService({ workerHeartbeat } as unknown as PrismaService);
  });

  it('returns a bounded, newest-first operational heartbeat projection without payload data', async () => {
    workerHeartbeat.findMany.mockResolvedValue([]);
    await service.listRecent(25);

    expect(workerHeartbeat.findMany).toHaveBeenCalledWith({
      orderBy: [{ startedAt: 'desc' }, { workerId: 'desc' }],
      take: 25,
      select: {
        workerId: true, host: true, processId: true, startedAt: true,
        lastPollAt: true, lastSuccessfulPollAt: true, lastFailureAt: true,
        consecutiveFailures: true, lastBatchClaimed: true,
        lastBatchDelivered: true, lastBatchFailed: true,
        lastBatchLeaseLost: true, stoppedAt: true, updatedAt: true,
      },
    });
  });

  it('creates a fresh process heartbeat and resets stale lifecycle state on the unique worker id', async () => {
    workerHeartbeat.upsert.mockResolvedValue({});
    await service.start('worker-host-123-uuid', 'host', 123);

    expect(workerHeartbeat.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { workerId: 'worker-host-123-uuid' },
      create: expect.objectContaining({ host: 'host', processId: 123, consecutiveFailures: 0 }),
      update: expect.objectContaining({
        host: 'host', processId: 123, consecutiveFailures: 0,
        lastPollAt: null, lastSuccessfulPollAt: null, stoppedAt: null,
      }),
    }));
  });

  it('records poll start and successful dispatch counters', async () => {
    workerHeartbeat.update.mockResolvedValue({});
    await service.pollStarted('worker-1');
    expect(workerHeartbeat.update).toHaveBeenNthCalledWith(1, {
      where: { workerId: 'worker-1' },
      data: { lastPollAt: expect.any(Date) },
    });

    await service.pollSucceeded('worker-1', {
      claimed: 4, delivered: 3, failed: 1, leaseLost: 0, unsupported: 0,
    });
    expect(workerHeartbeat.update).toHaveBeenNthCalledWith(2, expect.objectContaining({
      where: { workerId: 'worker-1' },
      data: expect.objectContaining({
        lastSuccessfulPollAt: expect.any(Date), consecutiveFailures: 0,
        lastBatchClaimed: 4, lastBatchDelivered: 3,
        lastBatchFailed: 1, lastBatchLeaseLost: 0,
      }),
    }));
  });

  it('increments consecutive failures and records a clean shutdown', async () => {
    workerHeartbeat.update.mockResolvedValue({});
    await service.pollFailed('worker-1');
    expect(workerHeartbeat.update).toHaveBeenNthCalledWith(1, {
      where: { workerId: 'worker-1' },
      data: { lastFailureAt: expect.any(Date), consecutiveFailures: { increment: 1 } },
    });

    await service.stop('worker-1');
    expect(workerHeartbeat.update).toHaveBeenNthCalledWith(2, {
      where: { workerId: 'worker-1' },
      data: { stoppedAt: expect.any(Date) },
    });
  });
});
