import type { PrismaService } from "../../prisma/prisma.service";
import type { ReviewCriterion } from "./reviews.response";

/** REVIEWS-01: the items a review scores now, in their order. */
export function activeCriteria(
  db: Pick<PrismaService, "staffReviewCriterion">,
): Promise<ReviewCriterion[]> {
  return db.staffReviewCriterion.findMany({
    where: { isActive: true },
    select: { id: true, nameAr: true, nameEn: true, help: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
}
