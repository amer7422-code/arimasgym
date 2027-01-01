import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  CurrentMemberId,
  CurrentStaff,
  MemberRoute,
  RequirePermission,
} from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import { Idempotent } from "../common/idempotency";
import { FeedbackFiguresService } from "./feedback-figures.service";
import {
  AssignFeedbackDto,
  CreateFeedbackDto,
  FeedbackBranchDto,
  FeedbackFiguresDto,
  FeedbackNoteDto,
  FeedbackStatusDto,
  ListFeedbackDto,
  MemberFeedbackDto,
  RateFeedbackDto,
  UpdateFeedbackDto,
} from "./feedback.dto";
import type {
  FeedbackFiguresResponse,
  FeedbackPageResponse,
  FeedbackResponse,
  FeedbackStaffMember,
  MemberAppFeedback,
  MemberFeedbackResponse,
} from "./feedback.response";
import { FeedbackService } from "./feedback.service";
import { MemberFeedbackService } from "./member-feedback.service";

// CARE-01. Who sees a case depends on the case itself: who recorded it, who has it and whom it is about. One permission
// on a route cannot say that, so those routes ask for a staff account and FeedbackService decides. They hold no screen
// of their own, so a staff app can use them as they are.
@Controller("feedback")
export class FeedbackController {
  constructor(
    private readonly feedback: FeedbackService,
    private readonly counts: FeedbackFiguresService,
  ) {}

  @Get()
  list(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ListFeedbackDto,
  ): Promise<FeedbackPageResponse> {
    return this.feedback.list(actor, q);
  }

  // Before :id, so the words are not read as an id.
  @Get("figures")
  figures(
    @CurrentStaff() actor: StaffContext,
    @Query() q: FeedbackFiguresDto,
  ): Promise<FeedbackFiguresResponse> {
    return this.counts.figures(actor, q);
  }

  @Get("staff")
  staff(
    @CurrentStaff() actor: StaffContext,
    @Query() q: FeedbackBranchDto,
  ): Promise<FeedbackStaffMember[]> {
    return this.feedback.staff(actor, q.branchId);
  }

  @Get(":id")
  get(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<FeedbackResponse> {
    return this.feedback.get(actor, id);
  }

  @Post()
  @Idempotent()
  @RequirePermission("feedback.create", { scope: "branch" })
  create(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: CreateFeedbackDto,
  ): Promise<FeedbackResponse> {
    return this.feedback.create(actor, dto);
  }

  @Patch(":id")
  @RequirePermission("feedback.manage", { scope: "branch" })
  update(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateFeedbackDto,
  ): Promise<FeedbackResponse> {
    return this.feedback.update(actor, id, dto);
  }

  @Post(":id/assign")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("feedback.manage", { scope: "branch" })
  assign(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AssignFeedbackDto,
  ): Promise<FeedbackResponse> {
    return this.feedback.assign(actor, id, dto);
  }

  @Post(":id/notes")
  @Idempotent()
  note(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: FeedbackNoteDto,
  ): Promise<FeedbackResponse> {
    return this.feedback.note(actor, id, dto);
  }

  @Post(":id/status")
  @HttpCode(HttpStatus.OK)
  setStatus(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: FeedbackStatusDto,
  ): Promise<FeedbackResponse> {
    return this.feedback.setStatus(actor, id, dto);
  }

  @Post(":id/rating")
  @HttpCode(HttpStatus.OK)
  rate(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: RateFeedbackDto,
  ): Promise<FeedbackResponse> {
    return this.feedback.rate(actor, id, dto);
  }
}

@Controller("members")
export class MemberFileFeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get(":id/feedback")
  list(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<MemberFeedbackResponse> {
    return this.feedback.forMember(actor, id);
  }
}

const MINUTE_MS = 60_000;

@Controller("member/feedback")
@MemberRoute()
export class MemberAppFeedbackController {
  constructor(private readonly feedback: MemberFeedbackService) {}

  @Get()
  list(@CurrentMemberId() memberId: string): Promise<MemberAppFeedback[]> {
    return this.feedback.list(memberId);
  }

  @Post()
  @Idempotent()
  @Throttle({ default: { limit: 10, ttl: MINUTE_MS } })
  create(
    @CurrentMemberId() memberId: string,
    @Body() dto: MemberFeedbackDto,
  ): Promise<MemberAppFeedback> {
    return this.feedback.create(memberId, dto);
  }

  @Post(":id/rating")
  @HttpCode(HttpStatus.OK)
  rate(
    @CurrentMemberId() memberId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: RateFeedbackDto,
  ): Promise<MemberAppFeedback> {
    return this.feedback.rate(memberId, id, dto);
  }
}
