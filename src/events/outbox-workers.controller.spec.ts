import { BadRequestException } from '@nestjs/common';
import { REQUIRED_PERMISSIONS } from '../auth/decorators';
import { OutboxWorkersController } from './outbox-workers.controller';

describe('OutboxWorkersController', () => {
  const heartbeats = { listRecent: jest.fn() };
  let controller: OutboxWorkersController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new OutboxWorkersController(heartbeats as never);
  });

  it('requires the owner-only branch.manage permission', () => {
    expect(Reflect.getMetadata(REQUIRED_PERMISSIONS, OutboxWorkersController)).toEqual(['branch.manage']);
  });

  it('returns a bounded worker list using the default limit', async () => {
    const items = [{ workerId: 'worker-1' }];
    heartbeats.listRecent.mockResolvedValue(items);

    await expect(controller.list()).resolves.toEqual({ items });
    expect(heartbeats.listRecent).toHaveBeenCalledWith(50);
  });

  it('accepts explicit limits within 1..100', async () => {
    heartbeats.listRecent.mockResolvedValue([]);

    await controller.list('100');

    expect(heartbeats.listRecent).toHaveBeenCalledWith(100);
  });

  it.each(['0', '-1', '101', '1.5', 'abc', ''])('rejects invalid limit %p', async (limit) => {
    await expect(controller.list(limit)).rejects.toBeInstanceOf(BadRequestException);
    expect(heartbeats.listRecent).not.toHaveBeenCalled();
  });
});
