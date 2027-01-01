import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, type Coupon } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  canAccessBranch,
  type StaffContext,
} from "../auth/staff-scope";
import { fromDbDate, isDateString, toDbDate, todayIn } from "../common/dates";
import { fmt, toMoney } from "../common/money";
import { PrismaService } from "../prisma/prisma.service";
import {
  isReturningMember,
  pastSubscriptions,
  readRenewSettings,
  returningPriceFor,
} from "../subscriptions/renew-rules";
import {
  couponInputProblem,
  couponState,
  couponValue,
  type CouponKind,
} from "./coupon.rules";
import { checkCoupon, couponTerms, USED } from "./coupon.store";
import type { CheckCouponDto, SaveCouponDto } from "./coupons.dto";
import type {
  CouponCheckResponse,
  CouponResponse,
  CouponsResponse,
} from "./coupons.response";

// SMALL-01: coupons. A coupon only lowers the price of a package sale; nothing is written to the ledger but the sale itself,
// at the price after the coupon. It is not a discount staff gave: those keep their own permission, limit and reason.

type Given = { currency: string; amount: Prisma.Decimal };
/** uses: the sales that still count. sold: every sale it was ever on, so a coupon with a past is never deleted. */
type Used = { uses: number; sold: number; given: Given[] };
const UNUSED: Used = { uses: 0, sold: 0, given: [] };

@Injectable()
export class CouponsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<CouponsResponse> {
    const [coupons, branches] = await Promise.all([
      this.prisma.coupon.findMany({ orderBy: { createdAt: "desc" } }),
      this.prisma.branch.findMany({
        where: { isActive: true },
        select: { currency: true, timezone: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);
    const today = todayIn(branches[0]?.timezone ?? "UTC");
    const used = await this.usedBy(coupons.map((coupon) => coupon.id));
    return {
      today,
      coupons: coupons.map((coupon) =>
        this.view(coupon, today, used.get(coupon.id)),
      ),
      currencies: [...new Set(branches.map((b) => b.currency))].sort(),
    };
  }

  async create(
    staff: StaffContext,
    dto: SaveCouponDto,
  ): Promise<CouponResponse> {
    const data = await this.clean(dto);
    return this.saving(async (tx) => {
      const coupon = await tx.coupon.create({
        data: { ...data, createdById: staff.userId, updatedById: staff.userId },
      });
      await this.record(tx, "COUPON_CREATED", coupon);
      return this.view(coupon, await this.today(tx));
    });
  }

  // A coupon that was used keeps its code, kind and value: the sales made with it say what it was.
  async update(
    staff: StaffContext,
    id: string,
    dto: SaveCouponDto,
  ): Promise<CouponResponse> {
    const data = await this.clean(dto);
    return this.saving(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "coupons" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const before = await tx.coupon.findUnique({ where: { id } });
      if (!before) throw new NotFoundException("Coupon not found");
      const sold = await tx.subscription.count({ where: { couponId: id } });
      const same =
        before.code === data.code &&
        before.kind === data.kind &&
        before.value.equals(data.value) &&
        before.currency === data.currency;
      if (sold > 0 && !same)
        throw new ConflictException(
          "This coupon was used: its code and its discount stay as they are",
        );
      const coupon = await tx.coupon.update({
        where: { id },
        data: { ...data, updatedById: staff.userId },
      });
      await this.record(tx, "COUPON_UPDATED", coupon, before);
      const used = await this.usedBy([id], tx);
      return this.view(coupon, await this.today(tx), used.get(id));
    });
  }

  async remove(id: string): Promise<void> {
    await this.saving(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "coupons" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const coupon = await tx.coupon.findUnique({ where: { id } });
      if (!coupon) throw new NotFoundException("Coupon not found");
      const sold = await tx.subscription.count({ where: { couponId: id } });
      if (sold > 0)
        throw new ConflictException(
          "This coupon was used: turn it off instead of deleting it",
        );
      await tx.coupon.delete({ where: { id } });
      await this.record(tx, "COUPON_DELETED", coupon);
    });
  }

  // What a code would take off, for the sale forms. The sale checks it again.
  async check(
    staff: StaffContext,
    dto: CheckCouponDto,
  ): Promise<CouponCheckResponse> {
    assertBranch(staff, dto.branchId);
    const [branch, plan, member] = await Promise.all([
      this.prisma.branch.findUnique({
        where: { id: dto.branchId },
        select: { id: true, currency: true, timezone: true },
      }),
      this.prisma.plan.findUnique({
        where: { id: dto.planId },
        include: { branchPrices: { where: { branchId: dto.branchId } } },
      }),
      dto.memberId
        ? this.prisma.member.findUnique({
            where: { id: dto.memberId },
            select: { id: true, homeBranchId: true },
          })
        : null,
    ]);
    if (!branch) throw new NotFoundException("Branch not found");
    if (
      dto.memberId &&
      (!member || !canAccessBranch(staff, member.homeBranchId))
    )
      throw new NotFoundException("Member not found");
    if (!plan || (plan.branchId && plan.branchId !== branch.id))
      throw new BadRequestException("Plan is not sold at this branch");
    // The same list price as the sale: the branch's own, or the package's when the currencies match.
    const own = plan.branchPrices[0];
    const list = own ?? (plan.currency === branch.currency ? plan : null);
    if (!list)
      throw new BadRequestException(
        "Plan has no price in this branch currency",
      );
    const today = todayIn(branch.timezone);
    const base = member
      ? await this.basePrice(member.id, plan, list, today)
      : list.price;
    const price = dto.price ? toMoney(dto.price) : base;
    const answer = await checkCoupon(this.prisma, {
      code: dto.code,
      memberId: member?.id ?? null,
      today,
      planId: plan.id,
      branchId: branch.id,
      currency: list.currency,
      price,
      discounted: price.lessThan(base),
    });
    return {
      problem: answer.problem,
      code: dto.code,
      name: answer.problem ? null : (answer.coupon?.name ?? null),
      currency: list.currency,
      price: fmt(price),
      discount: answer.discount ? fmt(answer.discount) : null,
      finalPrice: fmt(answer.discount ? price.minus(answer.discount) : price),
    };
  }

  // A returning customer's price is not a discount staff gave (SUB-RENEW-01).
  private async basePrice(
    memberId: string,
    plan: { returningPrice: Prisma.Decimal | null; currency: string },
    list: { price: Prisma.Decimal; currency: string },
    today: string,
  ): Promise<Prisma.Decimal> {
    const settings = await readRenewSettings(this.prisma);
    const past = await pastSubscriptions(this.prisma, memberId);
    const returning = isReturningMember(settings, past, today)
      ? returningPriceFor(plan, list)
      : null;
    return returning ?? list.price;
  }

  private async clean(dto: SaveCouponDto) {
    const problem = couponInputProblem(dto);
    if (problem) throw new BadRequestException(problem);
    for (const date of [dto.startsOn, dto.endsOn])
      if (date && !isDateString(date))
        throw new BadRequestException("The dates of the coupon are not valid");
    const planIds = dto.planIds ?? [];
    const branchIds = dto.branchIds ?? [];
    const [plans, branches] = await Promise.all([
      this.prisma.plan.count({ where: { id: { in: planIds } } }),
      this.prisma.branch.count({ where: { id: { in: branchIds } } }),
    ]);
    if (plans !== planIds.length)
      throw new BadRequestException("One of the packages was not found");
    if (branches !== branchIds.length)
      throw new BadRequestException("One of the branches was not found");
    return {
      code: dto.code,
      name: dto.name,
      kind: dto.kind,
      value: toMoney(dto.value),
      currency: dto.kind === "AMOUNT" ? (dto.currency ?? null) : null,
      startsOn: dto.startsOn ? toDbDate(dto.startsOn) : null,
      endsOn: dto.endsOn ? toDbDate(dto.endsOn) : null,
      maxUses: dto.maxUses ?? null,
      maxPerMember: dto.maxPerMember ?? null,
      planIds,
      branchIds,
      combinable: dto.combinable ?? false,
      isActive: dto.isActive ?? true,
      note: dto.note ?? null,
    };
  }

  private async saving<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(run);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ConflictException("Another coupon has this code");
      throw error;
    }
  }

  private async record(
    tx: Prisma.TransactionClient,
    action: string,
    coupon: Coupon,
    before?: Coupon,
  ): Promise<void> {
    const terms = (row: Coupon) => {
      const { value, ...rest } = couponTerms(row);
      return {
        ...rest,
        planIds: [...rest.planIds],
        branchIds: [...rest.branchIds],
        code: row.code,
        name: row.name,
        value: couponValue(row.kind, value),
      };
    };
    await this.audit.record(
      {
        action,
        entity: "coupon",
        entityId: coupon.id,
        data: {
          ...terms(coupon),
          ...(before ? { before: terms(before) } : {}),
        },
      },
      tx,
    );
  }

  private async today(tx: Prisma.TransactionClient): Promise<string> {
    const branch = await tx.branch.findFirst({
      where: { isActive: true },
      select: { timezone: true },
      orderBy: { createdAt: "asc" },
    });
    return todayIn(branch?.timezone ?? "UTC");
  }

  private async usedBy(
    ids: string[],
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<Map<string, Used>> {
    const [sold, rows] = await Promise.all([
      db.subscription.groupBy({
        by: ["couponId"],
        where: { couponId: { in: ids } },
        _count: { _all: true },
      }),
      db.subscription.groupBy({
        by: ["couponId", "currency"],
        where: { couponId: { in: ids }, ...USED },
        _count: { _all: true },
        _sum: { couponDiscount: true },
      }),
    ]);
    const used = new Map<string, Used>();
    for (const row of sold)
      if (row.couponId)
        used.set(row.couponId, { uses: 0, sold: row._count._all, given: [] });
    for (const row of rows) {
      const one = row.couponId ? used.get(row.couponId) : undefined;
      if (!one) continue;
      one.uses += row._count._all;
      if (row._sum.couponDiscount)
        one.given.push({
          currency: row.currency,
          amount: row._sum.couponDiscount,
        });
    }
    return used;
  }

  private view(
    row: Coupon,
    today: string,
    used: Used = UNUSED,
  ): CouponResponse {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      kind: row.kind as CouponKind,
      value: couponValue(row.kind, row.value),
      currency: row.currency,
      startsOn: row.startsOn ? fromDbDate(row.startsOn) : null,
      endsOn: row.endsOn ? fromDbDate(row.endsOn) : null,
      maxUses: row.maxUses,
      maxPerMember: row.maxPerMember,
      planIds: row.planIds,
      branchIds: row.branchIds,
      combinable: row.combinable,
      isActive: row.isActive,
      note: row.note,
      state: couponState(couponTerms(row), used.uses, today),
      uses: used.uses,
      given: used.given.map((one) => ({
        currency: one.currency,
        amount: fmt(one.amount),
      })),
      actions: { edit: true, remove: used.sold === 0 },
    };
  }
}
