import { BadRequestException, ConflictException } from "@nestjs/common";
import type { Coupon, Prisma } from "@prisma/client";
import { fromDbDate } from "../common/dates";
import type { PrismaService } from "../prisma/prisma.service";
import {
  COUPON_PROBLEMS,
  couponCode,
  couponDiscount,
  couponProblem,
  type CouponProblem,
  type CouponSale,
  type CouponTerms,
} from "./coupon.rules";

// SMALL-01: reading a coupon for a sale. The form asks with checkCoupon; the sale takes it with takeCoupon, which holds the
// coupon until the sale is saved, so its last use cannot be sold twice.

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;

export const couponTerms = (row: Coupon): CouponTerms => ({
  kind: row.kind,
  value: row.value,
  currency: row.currency,
  startsOn: row.startsOn ? fromDbDate(row.startsOn) : null,
  endsOn: row.endsOn ? fromDbDate(row.endsOn) : null,
  maxUses: row.maxUses,
  maxPerMember: row.maxPerMember,
  planIds: row.planIds,
  branchIds: row.branchIds,
  combinable: row.combinable,
  isActive: row.isActive,
});

// A sale that was cancelled gives its use back. One that was transferred or changed to another package is closed as
// cancelled too, but it was sold, so it still counts.
export const USED: Prisma.SubscriptionWhereInput = {
  OR: [
    { status: { not: "CANCELLED" } },
    { transferredOut: { isNot: null } },
    { changedOut: { isNot: null } },
  ],
};

export interface CouponQuestion extends Omit<
  CouponSale,
  "uses" | "memberUses"
> {
  code: string;
  /** Null for somebody who is being added now. */
  memberId: string | null;
}

export interface CouponAnswer {
  problem: CouponProblem | null;
  coupon: Coupon | null;
  discount: Prisma.Decimal | null;
}

export async function checkCoupon(
  db: Db,
  question: CouponQuestion,
): Promise<CouponAnswer> {
  const coupon = await db.coupon.findUnique({
    where: { code: couponCode(question.code) },
  });
  if (!coupon) return { problem: "NOT_FOUND", coupon: null, discount: null };
  const [uses, memberUses] = await Promise.all([
    db.subscription.count({ where: { couponId: coupon.id, ...USED } }),
    question.memberId
      ? db.subscription.count({
          where: { couponId: coupon.id, memberId: question.memberId, ...USED },
        })
      : 0,
  ]);
  const terms = couponTerms(coupon);
  const problem = couponProblem(terms, { ...question, uses, memberUses });
  return {
    problem,
    coupon,
    discount: problem ? null : couponDiscount(terms, question.price),
  };
}

export async function takeCoupon(
  tx: Tx,
  question: CouponQuestion,
): Promise<{ id: string; code: string; discount: Prisma.Decimal }> {
  await tx.$queryRaw`SELECT "id" FROM "coupons" WHERE "code" = ${couponCode(question.code)} FOR UPDATE`;
  const { problem, coupon, discount } = await checkCoupon(tx, question);
  if (problem || !coupon || !discount) {
    const message = COUPON_PROBLEMS[problem ?? "NOT_FOUND"];
    if (problem === "USED_UP" || problem === "MEMBER_LIMIT")
      throw new ConflictException(message);
    throw new BadRequestException(message);
  }
  return { id: coupon.id, code: coupon.code, discount };
}
