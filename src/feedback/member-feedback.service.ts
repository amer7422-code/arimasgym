import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { MemberFeedback } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import { OutboxService } from "../events/outbox.service";
import { PrismaService } from "../prisma/prisma.service";
import { loadScreenLayout } from "../screen-layouts/screen-layouts";
import { addEvents, type Db } from "./feedback.common";
import type { MemberFeedbackDto, RateFeedbackDto } from "./feedback.dto";
import type { MemberAppFeedback } from "./feedback.response";
import {
  isClosed,
  MEMBER_DAILY_LIMIT,
  type FeedbackCategory,
  type FeedbackKind,
  type FeedbackStatus,
} from "./feedback.rules";

// CARE-01: a member writes to the club from the member app, reads the answer and rates it. All refused until the owner
// turns on "the member app" in Settings > Staff and permissions > Customise complaints and suggestions. The member sees
// only what they wrote themselves: never the notes, who handles it, or a case the staff wrote for them.
const DAY_MS = 86_400_000;
const LATEST = 50;

function view(row: MemberFeedback): MemberAppFeedback {
  return {
    id: row.id,
    feedbackNo: row.feedbackNo,
    kind: row.kind as FeedbackKind,
    category: row.category as FeedbackCategory,
    details: row.details,
    status: row.status as FeedbackStatus,
    answer: row.resolution,
    rating: row.rating,
    createdAt: row.createdAt.toISOString(),
    closedAt: row.closedAt?.toISOString() ?? null,
  };
}

@Injectable()
export class MemberFeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async list(memberId: string): Promise<MemberAppFeedback[]> {
    await this.assertOpen(this.prisma);
    const rows = await this.prisma.memberFeedback.findMany({
      where: { memberId, source: "MEMBER_APP" },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: LATEST,
    });
    return rows.map(view);
  }

  async create(
    memberId: string,
    dto: MemberFeedbackDto,
    now = new Date(),
  ): Promise<MemberAppFeedback> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertOpen(tx);
      // Locked, so two requests at once cannot both be the last one allowed today.
      await tx.$queryRaw`SELECT id FROM members WHERE id = ${memberId}::uuid FOR UPDATE`;
      const member = await tx.member.findUnique({
        where: { id: memberId },
        select: { homeBranchId: true },
      });
      if (!member) throw new NotFoundException("Member not found");
      const today = await tx.memberFeedback.count({
        where: {
          memberId,
          source: "MEMBER_APP",
          createdAt: { gt: new Date(now.getTime() - DAY_MS) },
        },
      });
      if (today >= MEMBER_DAILY_LIMIT)
        throw new HttpException(
          `At most ${MEMBER_DAILY_LIMIT} complaints and suggestions in 24 hours`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      const row = await tx.memberFeedback.create({
        data: {
          branchId: member.homeBranchId,
          kind: dto.kind,
          source: "MEMBER_APP",
          category: dto.category,
          details: dto.details,
          memberId,
          createdAt: now,
        },
      });
      await addEvents(tx, row.id, null, now, [{ type: "CREATED" }]);
      await this.record(tx, row, "FEEDBACK_CREATED", "created", {
        kind: row.kind,
        category: row.category,
        by: "MEMBER",
      });
      return view(row);
    });
  }

  async rate(
    memberId: string,
    id: string,
    dto: RateFeedbackDto,
    now = new Date(),
  ): Promise<MemberAppFeedback> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertOpen(tx);
      await tx.$queryRaw`SELECT id FROM member_feedback WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.memberFeedback.findFirst({
        where: { id, memberId, source: "MEMBER_APP" },
      });
      if (!before)
        throw new NotFoundException("Complaint or suggestion not found");
      if (!isClosed(before.status))
        throw new ConflictException("Only an answered case is rated");
      if (before.rating !== null)
        throw new ConflictException("This case is already rated");
      const row = await tx.memberFeedback.update({
        where: { id },
        data: {
          rating: dto.rating,
          ratingNote: dto.note ?? null,
          ratedAt: now,
        },
      });
      await addEvents(tx, id, null, now, [
        { type: "RATED", rating: dto.rating, body: dto.note ?? null },
      ]);
      await this.record(tx, row, "FEEDBACK_RATED", "rated", {
        rating: dto.rating,
        by: "MEMBER",
      });
      return view(row);
    });
  }

  private async assertOpen(db: Db): Promise<void> {
    const { columns } = await loadScreenLayout(db, "feedback");
    if (columns.memberApp !== "SHOWN")
      throw new ForbiddenException(
        "Complaints and suggestions are not open in the member app",
      );
  }

  private async record(
    tx: Parameters<typeof addEvents>[0],
    row: MemberFeedback,
    action: string,
    event: string,
    data: Record<string, string | number>,
  ): Promise<void> {
    await this.audit.record(
      {
        action,
        entity: "member_feedback",
        entityId: row.id,
        branchId: row.branchId,
        data: { feedbackNo: row.feedbackNo, ...data },
      },
      tx,
    );
    await this.outbox.append(tx, {
      eventType: `care.feedback.${event}`,
      aggregateType: "member_feedback",
      aggregateId: row.id,
      branchId: row.branchId,
      payload: {
        feedbackId: row.id,
        branchId: row.branchId,
        memberId: row.memberId,
        kind: row.kind,
        status: row.status,
        assignedToId: row.assignedToId,
      },
    });
  }
}
