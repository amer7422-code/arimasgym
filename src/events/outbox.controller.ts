import {
  BadRequestException, Body, ConflictException, Controller, Get, HttpCode,
  HttpStatus, Param, ParseUUIDPipe, Post, Query,
} from '@nestjs/common';
import { IsIn } from 'class-validator';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import { OutboxService } from './outbox.service';

const REPLAY_REASON_CODES = ['PROVIDER_RECOVERED', 'CONFIGURATION_FIXED', 'OPERATOR_REVIEWED'] as const;

class ReplayDeadLetterDto {
  @IsIn(REPLAY_REASON_CODES)
  reasonCode!: (typeof REPLAY_REASON_CODES)[number];
}

// Owner-only operations. Event payloads are intentionally not exposed by the list endpoint.
@Controller('outbox/dead-letters')
@RequirePermission('branch.manage', { scope: 'org' })
export class OutboxDeadLettersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  @Get()
  async list(@Query('limit') limit?: string) {
    const take = limit === undefined ? 50 : Number(limit);
    if (!Number.isInteger(take) || take < 1 || take > 100) {
      throw new BadRequestException('limit must be an integer between 1 and 100');
    }
    const items = await this.prisma.outboxEvent.findMany({
      where: { status: 'DEAD_LETTER' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take,
      select: {
        id: true, eventType: true, aggregateType: true, aggregateId: true,
        aggregateVersion: true, branchId: true, attempts: true,
        replayCount: true, createdAt: true, lastError: true,
      },
    });
    return { items };
  }

  @Post(':eventId/replay')
  @HttpCode(HttpStatus.OK)
  async replay(
    @CurrentStaff() staff: StaffContext,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() body: ReplayDeadLetterDto,
  ): Promise<{ replayed: true }> {
    const replayed = await this.outbox.replayDeadLetter(
      eventId,
      { userId: staff.userId, roles: staff.roles },
      body.reasonCode,
    );
    if (!replayed) throw new ConflictException('The event is no longer dead-lettered or does not exist');
    return { replayed: true };
  }
}
