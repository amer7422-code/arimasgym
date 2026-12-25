import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { assertBranch, type StaffContext } from "../auth/staff-scope";
import {
  addDays,
  daysBetween,
  fromDbDate,
  isDateString,
  localMidnightUtc,
  todayIn,
} from "../common/dates";
import { PrismaService } from "../prisma/prisma.service";
import { names, openBranch, readerAt, visibleWhere } from "./feedback.common";
import type { FeedbackFiguresDto } from "./feedback.dto";
import type { FeedbackFiguresResponse } from "./feedback.response";
import {
  averageDays,
  countByCategory,
  isClosed,
  isOverdue,
  MAX_PERIOD_DAYS,
} from "./feedback.rules";

// CARE-01: the figures above the list and the analytics, for the cases written in the days asked for. A case about the
// reader is left out, as everywhere else.
const TOP = 10;
const oneDecimal = (value: number) => Math.round(value * 10) / 10;

@Injectable()
export class FeedbackFiguresService {
  constructor(private readonly prisma: PrismaService) {}

  async figures(
    actor: StaffContext,
    q: FeedbackFiguresDto,
    now = new Date(),
  ): Promise<FeedbackFiguresResponse> {
    assertBranch(actor, q.branchId);
    const reader = readerAt(actor, q.branchId);
    if (!reader.read && !reader.manage)
      throw new ForbiddenException(
        "The branch's figures need feedback.read or feedback.manage",
      );
    if (!isDateString(q.from) || !isDateString(q.to) || q.to < q.from)
      throw new BadRequestException(
        "The dates must be calendar dates in order",
      );
    if (daysBetween(q.from, q.to) >= MAX_PERIOD_DAYS)
      throw new BadRequestException(
        `The period is at most ${MAX_PERIOD_DAYS} days`,
      );
    const { timezone } = await openBranch(this.prisma, q.branchId);
    const today = todayIn(timezone, now);
    const period = {
      gte: localMidnightUtc(q.from, timezone),
      lt: localMidnightUtc(addDays(q.to, 1), timezone),
    };
    const [rows, visits] = await Promise.all([
      this.prisma.memberFeedback.findMany({
        where: {
          AND: [
            { branchId: q.branchId, createdAt: period },
            visibleWhere(reader),
          ],
        },
        select: {
          kind: true,
          category: true,
          status: true,
          dueOn: true,
          rating: true,
          assignedToId: true,
          createdAt: true,
          closedAt: true,
        },
      }),
      // SUB-INVITES-02: what guests said about their visit; never added to the ratings of the answers.
      this.prisma.lead.aggregate({
        where: {
          branchId: q.branchId,
          ratedAt: period,
          ratingScore: { not: null },
        },
        _count: { _all: true },
        _avg: { ratingScore: true },
      }),
    ]);
    const rated = rows.flatMap((r) => (r.rating === null ? [] : [r.rating]));
    const complaints = rows.filter((r) => r.kind === "COMPLAINT").length;
    const handlers = new Map<string, { open: number; closed: number }>();
    for (const row of rows) {
      if (!row.assignedToId) continue;
      const own = handlers.get(row.assignedToId) ?? { open: 0, closed: 0 };
      if (isClosed(row.status)) own.closed += 1;
      else own.open += 1;
      handlers.set(row.assignedToId, own);
    }
    const most = [...handlers]
      .sort(
        (a, b) =>
          b[1].open + b[1].closed - (a[1].open + a[1].closed) ||
          a[0].localeCompare(b[0]),
      )
      .slice(0, TOP);
    const name = await names(
      this.prisma,
      most.map(([id]) => id),
    );
    return {
      from: q.from,
      to: q.to,
      total: rows.length,
      unread: rows.filter((r) => r.status === "NEW").length,
      open: rows.filter((r) => !isClosed(r.status)).length,
      overdue: rows.filter((r) =>
        isOverdue(r.status, r.dueOn ? fromDbDate(r.dueOn) : null, today),
      ).length,
      complaints,
      suggestions: rows.length - complaints,
      ratings: rated.length,
      averageRating: rated.length
        ? oneDecimal(rated.reduce((sum, n) => sum + n, 0) / rated.length)
        : null,
      visitRatings: visits._count._all,
      averageVisitRating:
        visits._avg.ratingScore === null
          ? null
          : oneDecimal(visits._avg.ratingScore),
      averageDaysToClose: averageDays(rows),
      categories: countByCategory(rows),
      handlers: most.map(([id, counts]) => ({ ...name(id), ...counts })),
    };
  }
}
