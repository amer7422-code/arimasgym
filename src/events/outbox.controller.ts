import {
  BadRequestException, Body, ConflictException, Controller, Get, HttpCode,
  HttpStatus, Param, ParseUUIDPipe, Post, Query,
} from '@nestjs/common';
import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import { OutboxService } from './outbox.service';

const REPLAY_REASON_CODES = ['PROVIDER_RECOVERED', 'CONFIGURATION_FIXED', 'OPERATOR_REVIEWED'] as const;

class ReplayDeadLetterDto {
  @IsIn(REPLAY_REASON_CODES)
  reasonCode!: (typeof REPLAY_REASON_CODES)[number];

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9._:-]{1,120}$/)
  consumerName?: string;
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
    const consumerItems = await this.prisma.$queryRaw<Array<{
      consumerName: string; eventId: string; eventType: string; aggregateType: string;
      aggregateId: string; aggregateVersion: number; branchId: string | null;
      attempts: number; availableAt: Date; lastError: string | null;
    }>>`
      SELECT delivery.consumer_name AS "consumerName", delivery.event_id AS "eventId",
        event.event_type AS "eventType", event.aggregate_type AS "aggregateType",
        event.aggregate_id AS "aggregateId", event.aggregate_version AS "aggregateVersion",
        event.branch_id AS "branchId", delivery.attempts, delivery.available_at AS "availableAt",
        delivery.last_error AS "lastError"
      FROM outbox_consumer_deliveries AS delivery
      JOIN outbox_events AS event ON event.id = delivery.event_id
      WHERE delivery.status = 'DEAD_LETTER'
      ORDER BY delivery.available_at DESC, delivery.event_id DESC
      LIMIT ${take}
    `;
    return { items, consumerItems };
  }

  @Post(':eventId/replay')
  @HttpCode(HttpStatus.OK)
  async replay(
    @CurrentStaff() staff: StaffContext,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() body: ReplayDeadLetterDto,
  ): Promise<{ replayed: true }> {
    const actor = { userId: staff.userId, roles: staff.roles };
    const replayed = body.consumerName
      ? await this.outbox.replayConsumerDeadLetter(eventId, body.consumerName, actor, body.reasonCode)
      : await this.outbox.replayDeadLetter(eventId, actor, body.reasonCode);
    if (!replayed) throw new ConflictException('The event or consumer delivery is no longer dead-lettered or does not exist');
    return { replayed: true };
  }
}
