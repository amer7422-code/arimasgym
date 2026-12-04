import type { Response } from 'express';
import { HealthController } from './health.controller';
import type { PrismaService } from '../prisma/prisma.service';

function fakeResponse(): Response & { statusCode?: number } {
  const res = { status(code: number) { res.statusCode = code; return res; } } as { statusCode?: number; status: (c: number) => unknown };
  // Only status() is used by the controller.
  return res as unknown as Response & { statusCode?: number };
}

describe('HealthController', () => {
  it('live does not touch the database', () => {
    const prisma = { $queryRaw: jest.fn() } as unknown as PrismaService;
    expect(new HealthController(prisma).live()).toEqual({ status: 'ok' });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('ready reports up when the query succeeds', async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) } as unknown as PrismaService;
    const res = fakeResponse();
    await expect(new HealthController(prisma).ready(res)).resolves.toEqual({ status: 'ok', database: 'up' });
    expect(res.statusCode).toBeUndefined();
  });

  it('ready returns 503 when the query fails', async () => {
    const prisma = { $queryRaw: jest.fn().mockRejectedValue(new Error('no db')) } as unknown as PrismaService;
    const res = fakeResponse();
    await expect(new HealthController(prisma).ready(res)).resolves.toEqual({ status: 'unavailable', database: 'down' });
    expect(res.statusCode).toBe(503);
  });
});
