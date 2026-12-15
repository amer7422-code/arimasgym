import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { RequirePermission } from '../auth/decorators';
import { WorkerHeartbeatService } from './worker-heartbeat.service';

// Operational process metadata is restricted to OWNER through branch.manage.
@Controller('outbox/workers')
@RequirePermission('branch.manage', { scope: 'org' })
export class OutboxWorkersController {
  constructor(private readonly heartbeats: WorkerHeartbeatService) {}

  @Get()
  async list(@Query('limit') limit?: string) {
    const take = limit === undefined ? 50 : Number(limit);
    if (!Number.isInteger(take) || take < 1 || take > 100) {
      throw new BadRequestException('limit must be an integer between 1 and 100');
    }
    return { items: await this.heartbeats.listRecent(take) };
  }
}
