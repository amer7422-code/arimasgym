import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { OutboxDispatchResult } from './outbox.dispatcher';

@Injectable()
export class WorkerHeartbeatService {
  constructor(private readonly prisma: PrismaService) {}

  async listRecent(limit = 50) {
    return this.prisma.workerHeartbeat.findMany({
      orderBy: [{ startedAt: 'desc' }, { workerId: 'desc' }],
      take: limit,
      select: {
        workerId: true,
        host: true,
        processId: true,
        startedAt: true,
        lastPollAt: true,
        lastSuccessfulPollAt: true,
        lastFailureAt: true,
        consecutiveFailures: true,
        lastBatchClaimed: true,
        lastBatchDelivered: true,
        lastBatchFailed: true,
        lastBatchLeaseLost: true,
        stoppedAt: true,
        updatedAt: true,
      },
    });
  }

  async start(workerId: string, host: string, processId: number): Promise<void> {
    const now = new Date();
    await this.prisma.workerHeartbeat.upsert({
      where: { workerId },
      create: {
        workerId, host, processId, startedAt: now,
        consecutiveFailures: 0,
      },
      update: {
        host, processId, startedAt: now, lastPollAt: null,
        lastSuccessfulPollAt: null, lastFailureAt: null,
        consecutiveFailures: 0, lastBatchClaimed: 0,
        lastBatchDelivered: 0, lastBatchFailed: 0,
        lastBatchLeaseLost: 0, stoppedAt: null,
      },
    });
  }

  async pollStarted(workerId: string): Promise<void> {
    await this.prisma.workerHeartbeat.update({
      where: { workerId },
      data: { lastPollAt: new Date() },
    });
  }

  async pollSucceeded(workerId: string, result: OutboxDispatchResult): Promise<void> {
    await this.prisma.workerHeartbeat.update({
      where: { workerId },
      data: {
        lastSuccessfulPollAt: new Date(),
        consecutiveFailures: 0,
        lastBatchClaimed: result.claimed,
        lastBatchDelivered: result.delivered,
        lastBatchFailed: result.failed,
        lastBatchLeaseLost: result.leaseLost,
      },
    });
  }

  async pollFailed(workerId: string): Promise<void> {
    await this.prisma.workerHeartbeat.update({
      where: { workerId },
      data: {
        lastFailureAt: new Date(),
        consecutiveFailures: { increment: 1 },
      },
    });
  }

  async stop(workerId: string): Promise<void> {
    await this.prisma.workerHeartbeat.update({
      where: { workerId },
      data: { stoppedAt: new Date() },
    });
  }
}
