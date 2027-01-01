import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import { AuditService } from "../../audit/audit.service";
import type { StaffContext } from "../../auth/staff-scope";
import { PrismaService } from "../../prisma/prisma.service";
import { activeCriteria } from "./review-criteria";
import type { SetReviewCriteriaDto } from "./reviews.dto";
import type { ReviewCriterion } from "./reviews.response";

// REVIEWS-01: the items every review scores, one list for the whole club, so two branches can be compared. An item is never
// deleted: taken off the list, it stays in the reviews that scored it.
@Injectable()
export class ReviewCriteriaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list(): Promise<ReviewCriterion[]> {
    return activeCriteria(this.prisma);
  }

  async set(
    actor: StaffContext,
    dto: SetReviewCriteriaDto,
  ): Promise<ReviewCriterion[]> {
    const ids = dto.criteria.flatMap((item) => (item.id ? [item.id] : []));
    if (new Set(ids).size < ids.length)
      throw new BadRequestException("An item is in the list twice");
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended('staff-review-criteria', 0))) AS "criteria_lock"`;
      const before = await activeCriteria(tx);
      // Somebody else changed the list since it was opened.
      if (ids.some((id) => !before.some((item) => item.id === id)))
        throw new ConflictException(
          "The review items changed; open the list again",
        );
      // Off first, then on one by one, so two items can swap their names.
      await tx.staffReviewCriterion.updateMany({
        where: { isActive: true },
        data: { isActive: false, updatedById: actor.userId },
      });
      for (const [index, item] of dto.criteria.entries()) {
        const data = {
          nameAr: item.nameAr,
          nameEn: item.nameEn ?? null,
          help: item.help ?? null,
          sortOrder: index,
          isActive: true,
          updatedById: actor.userId,
        };
        if (item.id)
          await tx.staffReviewCriterion.update({
            where: { id: item.id },
            data,
          });
        else await tx.staffReviewCriterion.create({ data });
      }
      await this.audit.record(
        {
          action: "HR_REVIEW_CRITERIA_UPDATED",
          entity: "staff_review_criteria",
          entityId: "club",
          actorUserId: actor.userId,
          data: {
            before: before.map((item) => item.nameAr),
            after: dto.criteria.map((item) => item.nameAr),
          },
        },
        tx,
      );
      return activeCriteria(tx);
    });
  }
}
