import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import {
  CompleteTrainerSessionDto,
  ReverseTrainerSessionDto,
  TrainerSessionsQueryDto,
} from './trainer-sessions.dto';
import {
  TrainerSessionsService,
  type MemberTrainerSessionsResponse,
  type TrainerSessionResult,
} from './trainer-sessions.service';

// TRN-SESS-01: trainer sessions of a subscription. These routes answer any signed-in staff client the same way, so a
// staff app added later uses them as they are, together with GET /hr/trainer/me for the trainer's own members.
@Controller()
export class TrainerSessionsController {
  constructor(private readonly sessions: TrainerSessionsService) {}

  @Get('members/:id/trainer-sessions')
  @RequirePermission('member.read', { scope: 'branch' })
  forMember(
    @CurrentStaff() actor: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: TrainerSessionsQueryDto,
  ): Promise<MemberTrainerSessionsResponse> {
    return this.sessions.forMember(actor, id, q.branchId);
  }

  // Open to any staff account here because the desk reaches it with service.booking.complete and a trainer with
  // service.booking.own; the service checks which applies.
  @Post('subscriptions/:id/trainer-sessions')
  @Idempotent()
  complete(
    @CurrentStaff() actor: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteTrainerSessionDto,
  ): Promise<TrainerSessionResult> {
    return this.sessions.complete(actor, id, dto);
  }

  @Post('trainer-sessions/:id/reverse')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('service.reverse', { scope: 'branch' })
  reverse(
    @CurrentStaff() actor: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReverseTrainerSessionDto,
  ): Promise<TrainerSessionResult> {
    return this.sessions.reverse(actor, id, dto);
  }
}
