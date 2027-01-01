import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import {
  claimCommissions,
  freeCommissions,
} from "../src/commissions/commission-payroll";
import type {
  CommissionDetailResponse,
  CommissionPerson,
  CommissionRatesResponse,
  CommissionsResponse,
} from "../src/commissions/commissions.response";
import { toDbDate, todayIn } from "../src/common/dates";
import type { PrismaService } from "../src/prisma/prisma.service";
import { shiftMonth } from "../src/targets/targets.rules";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// COMM-01: a percentage of what is collected and an amount for each trainer session, taken back with the money, paid once on
// the payslip and frozen with it.
describe("commissions (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok = { owner: "", manager: "", reception: "", trainer: "" };
  const ids = {
    a: "",
    b: "",
    owner: "",
    manager: "",
    reception: "",
    trainer: "",
    plan: "",
    sub: "",
    period: "",
    slip: "",
    session: "",
  };
  let month = "";
  let phone = 600;

  const as = (token: string) => {
    const send = (method: "get" | "put" | "post", url: string) => {
      const http = request(app.getHttpServer());
      return http[method](url)
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", idem());
    };
    return {
      get: (url: string) => send("get", url),
      put: (url: string, body: object) => send("put", url).send(body),
      post: (url: string, body: object) => send("post", url).send(body),
    };
  };
  const page = async (
    token: string,
    of = month,
  ): Promise<CommissionsResponse> =>
    (
      await as(token)
        .get(`/commissions?branchId=${ids.a}&month=${of}`)
        .expect(200)
    ).body;
  const detail = async (
    token: string,
    userId?: string,
  ): Promise<CommissionDetailResponse> =>
    (
      await as(token)
        .get(
          `/commissions/detail?branchId=${ids.a}&month=${month}${userId ? `&userId=${userId}` : ""}`,
        )
        .expect(200)
    ).body;
  const rates = (token: string, body: object, of = month) =>
    as(token).put("/commissions/rates", {
      branchId: ids.a,
      month: of,
      ...body,
    });
  const personOn = (
    found: CommissionsResponse,
    userId: string,
  ): CommissionPerson => {
    const one = found.people.find((person) => person.user.id === userId);
    if (!one) throw new Error("not on the page");
    return one;
  };
  /** A member buys the plan from this person; the id of the subscription. */
  const sell = async (token: string): Promise<string> => {
    const member = (
      await as(tok.owner)
        .post("/members", {
          fullName: `عضو ${(phone += 1)}`,
          phone: `+249912000${phone}`,
          homeBranchId: ids.a,
        })
        .expect(201)
    ).body.id as string;
    return (
      await as(token)
        .post("/subscriptions", {
          memberId: member,
          planId: ids.plan,
          branchId: ids.a,
        })
        .expect(201)
    ).body.id as string;
  };
  const collect = async (subscriptionId: string, amount: string) => {
    const line = await prisma.invoiceLine.findFirstOrThrow({
      where: { subscriptionId },
      select: { invoice: { select: { id: true, memberId: true } } },
    });
    await as(tok.owner)
      .post("/payments", {
        memberId: line.invoice.memberId,
        branchId: ids.a,
        invoiceId: line.invoice.id,
        amount,
        method: "BANK_TRANSFER",
      })
      .expect(201);
  };
  const calculate = async () =>
    (
      await as(tok.owner)
        .post("/hr/payroll/periods/calculate", {
          branchId: ids.a,
          year: Number(month.slice(0, 4)),
          month: Number(month.slice(5, 7)),
        })
        .expect(200)
    ).body as {
      id: string;
      slips: {
        id: string;
        employeeUserId: string;
        basePay: string;
        net: string;
        lines: {
          id: string;
          kind: string;
          auto: boolean;
          amount: string;
          waived: boolean;
        }[];
      }[];
    };
  const commissionLine = (found: Awaited<ReturnType<typeof calculate>>) =>
    found.slips
      .find((slip) => slip.employeeUserId === ids.reception)
      ?.lines.find((line) => line.kind === "COMMISSION");

  async function employ(userId: string): Promise<void> {
    const startsOn = toDbDate("2020-01-01");
    const profile = await prisma.employeeProfile.create({
      data: { fullName: "موظف الاستقبال", userId },
    });
    const period = await prisma.employmentPeriod.create({
      data: { employeeProfileId: profile.id, startsOn },
    });
    await prisma.employmentPlacement.create({
      data: {
        employmentPeriodId: period.id,
        employeeProfileId: profile.id,
        branchId: ids.a,
        title: "استقبال",
        isPrimary: true,
        startsOn,
      },
    });
    const contract = await prisma.employeeContract.create({
      data: {
        employeeProfileId: profile.id,
        employmentPeriodId: period.id,
        contractNumber: "COMM-1",
        contractType: "EMPLOYMENT",
        status: "ACTIVE",
        createdById: ids.owner,
      },
    });
    await prisma.employeeContractVersion.create({
      data: {
        contractId: contract.id,
        version: 1,
        startsOn,
        employmentType: "FULL_TIME",
        compensationType: "SALARY",
        compensationAmount: "3000.00",
        compensationCurrency: "SDG",
        compensationFrequency: "MONTHLY",
        status: "APPROVED",
        createdById: ids.owner,
        submittedById: ids.owner,
        submittedAt: new Date(),
        approvedById: ids.owner,
        approvedAt: new Date(),
      },
    });
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, "+249976000001", [
      { role: "OWNER" },
    ]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    const branch = async (code: string, name: string) =>
      (await as(tok.owner).post("/branches", { code, name }).expect(201)).body
        .id as string;
    ids.a = await branch("CMA", "فرع أ");
    ids.b = await branch("CMB", "فرع ب");
    const staff = async (
      number: string,
      role: "BRANCH_MANAGER" | "RECEPTIONIST" | "TRAINER",
    ) => staffWithToken(app, prisma, number, [{ role, branchId: ids.a }]);
    const manager = await staff("+249976000002", "BRANCH_MANAGER");
    tok.manager = manager.token;
    ids.manager = manager.userId;
    const reception = await staff("+249976000003", "RECEPTIONIST");
    tok.reception = reception.token;
    ids.reception = reception.userId;
    const trainer = await staff("+249976000004", "TRAINER");
    tok.trainer = trainer.token;
    ids.trainer = trainer.userId;
    ids.plan = (
      await as(tok.owner)
        .post("/plans", {
          name: "شهري",
          durationDays: 30,
          price: "9000.00",
          access: "ALL_BRANCHES",
        })
        .expect(201)
    ).body.id;
    await employ(ids.reception);
    const { timezone } = await prisma.branch.findUniqueOrThrow({
      where: { id: ids.a },
    });
    month = todayIn(timezone).slice(0, 7);
  });

  afterAll(async () => {
    await app.close();
  });

  it("pays nothing until the owner switches it on", async () => {
    ids.sub = await sell(tok.reception);
    await collect(ids.sub, "4000.00");
    const before = await page(tok.owner);
    expect(before).toMatchObject({
      startsOn: null,
      active: false,
      people: [],
      totals: [],
      can: { seeAll: true, manage: true },
    });
    expect(commissionLine(await calculate())).toBeUndefined();
    expect(await prisma.commissionEntry.count()).toBe(0);
  });

  it("takes rates from the owner only, for people who earn here, and never for a month that is over", async () => {
    const branch = { active: true, subscriptions: "10" };
    await rates(tok.manager, { branch }).expect(403);
    await as(tok.manager)
      .get(`/commissions/rates?branchId=${ids.a}`)
      .expect(403);
    await as(tok.manager).get(`/commissions?branchId=${ids.b}`).expect(403);
    await rates(tok.owner, {}).expect(400);
    await rates(tok.owner, { branch }, shiftMonth(month, -1)).expect(400);
    await rates(tok.owner, { branch }, shiftMonth(month, 13)).expect(400);
    await rates(tok.owner, {
      branch: { active: true, subscriptions: "100.01" },
    }).expect(400);
    await rates(tok.owner, {
      branch: { active: true, sessionAmount: "-5" },
    }).expect(400);
    await rates(tok.owner, {
      people: [{ userId: ids.owner, active: true, subscriptions: "50" }],
    }).expect(403);
    expect(await prisma.commissionRate.count()).toBe(0);

    const saved: CommissionRatesResponse = (
      await rates(tok.owner, {
        branch: {
          active: true,
          subscriptions: "10",
          shop: "5",
          sessionAmount: "50",
        },
        people: [{ userId: ids.manager, active: false }],
      }).expect(200)
    ).body;
    expect(saved.branch).toMatchObject({
      active: true,
      subscriptions: "10.00",
      renewals: null,
      sessionAmount: "50.00",
      fromMonth: month,
    });
    expect(
      saved.people.find((one) => one.user.id === ids.manager)?.rates,
    ).toMatchObject({ active: false });
    expect(saved.renewalsMarked).toBe(false);
    // Saved as it was: nothing new is written, and nothing new is logged.
    const logged = () =>
      prisma.auditLog.count({ where: { action: "COMMISSION_RATES_SET" } });
    expect(await logged()).toBe(2);
    await rates(tok.owner, {
      branch: {
        active: true,
        subscriptions: "10",
        shop: "5",
        sessionAmount: "50",
      },
    }).expect(200);
    expect(await logged()).toBe(2);
  });

  it("counts what was collected and not what was sold, and shows each reader their own", async () => {
    const all = await page(tok.owner);
    expect(personOn(all, ids.reception)).toMatchObject({
      totals: [
        {
          currency: "SDG",
          total: "400.00",
          kinds: { SUBSCRIPTION: "400.00", SHOP: "0.00" },
          states: { WAITING: "400.00" },
        },
      ],
      waitingFor: "NOT_CALCULATED",
      rates: { subscriptions: "10.00", own: false },
    });
    // Left out by name, though the manager sold and was paid.
    await collect(await sell(tok.manager), "9000.00");
    expect((await page(tok.owner)).people.map((one) => one.user.id)).toEqual([
      ids.reception,
    ]);

    const mine = await page(tok.reception);
    expect(mine.people).toEqual([]);
    expect(mine.totals).toEqual([]);
    expect(mine.mine?.totals[0]?.total).toBe("400.00");
    expect((await detail(tok.reception)).rows).toMatchObject([
      {
        source: "ALLOCATION",
        base: "4000.00",
        rate: "10.00",
        amount: "400.00",
      },
    ]);
    await as(tok.reception)
      .get(
        `/commissions/detail?branchId=${ids.a}&month=${month}&userId=${ids.manager}`,
      )
      .expect(403);
  });

  it("pays a trainer for each session, and takes it back with the session", async () => {
    await prisma.subscription.update({
      where: { id: ids.sub },
      data: { trainerId: ids.trainer },
    });
    const session = (
      key: string,
      sourceType: string,
      sourceReference: string | null,
    ) =>
      prisma.trainerSessionConsumption.create({
        data: {
          subscriptionId: ids.sub,
          branchId: ids.a,
          idempotencyKey: key,
          sourceType,
          sourceReference,
        },
      });
    ids.session = (
      await session("comm-1", "TRAINING_COMPLETED", ids.trainer)
    ).id;
    // Taken at the door before the trainer was written on it: the subscription's trainer.
    await session("comm-2", "CHECK_IN", null);
    expect((await page(tok.trainer)).mine).toMatchObject({
      totals: [{ total: "100.00", kinds: { SESSION: "100.00" } }],
      waitingFor: "NO_EMPLOYEE_FILE",
    });
    await session("comm-3", "REVERSAL", ids.session);
    expect((await page(tok.trainer)).mine?.totals[0]?.total).toBe("50.00");
    expect((await detail(tok.trainer)).rows.map((row) => row.amount)).toEqual(
      expect.arrayContaining(["50.00", "50.00", "-50.00"]),
    );
  });

  it("puts it on the payslip once, however often the month is calculated", async () => {
    const first = await calculate();
    ids.period = first.id;
    const slip = first.slips.find(
      (one) => one.employeeUserId === ids.reception,
    );
    ids.slip = slip?.id ?? "";
    expect(commissionLine(first)).toMatchObject({
      auto: true,
      amount: "400.00",
      waived: false,
    });
    expect(Number(slip?.net)).toBe(Number(slip?.basePay) + 400);

    await collect(ids.sub, "1000.00");
    const second = await calculate();
    expect(commissionLine(second)?.amount).toBe("500.00");
    await calculate();
    expect(await prisma.commissionEntry.count()).toBe(2);
    expect(personOn(await page(tok.owner), ids.reception)).toMatchObject({
      totals: [
        { total: "500.00", states: { DRAFT: "500.00", WAITING: "0.00" } },
      ],
      waitingFor: null,
    });
    // The same payment cannot be written twice, not even by hand.
    const entry = await prisma.commissionEntry.findFirstOrThrow();
    await expect(
      prisma.commissionEntry.create({ data: { ...entry, id: randomUUID() } }),
    ).rejects.toThrow();
  });

  it("stays out of the salary once it is left out with a reason", async () => {
    const line = commissionLine(await calculate());
    await as(tok.owner)
      .post(`/hr/payroll/periods/${ids.period}/lines/${line?.id}/remove`, {
        reason: "اتفاق خاص",
      })
      .expect(200);
    const again = await calculate();
    expect(commissionLine(again)).toMatchObject({
      amount: "500.00",
      waived: true,
    });
    expect(personOn(await page(tok.owner), ids.reception).totals[0]).toMatchObject({
      total: "0.00",
      states: { WAIVED: "500.00" },
    });
    await prisma.payrollSlipLine.updateMany({
      where: { slipId: ids.slip, kind: "COMMISSION" },
      data: { waived: false, waiveReason: null },
    });
  });

  it("is frozen with the approved month, and what goes back is taken from the next payslip", async () => {
    await calculate();
    // The month is not over, so it is approved here by hand and not through the page.
    await prisma.payrollPeriod.update({
      where: { id: ids.period },
      data: {
        status: "APPROVED",
        reviewedById: ids.manager,
        reviewedAt: new Date(),
        approvedById: ids.owner,
        approvedAt: new Date(),
      },
    });
    await expect(prisma.commissionEntry.deleteMany()).rejects.toThrow();

    // Another seller and another rate now: what was given comes back from whoever got it, as it was.
    await prisma.subscription.update({
      where: { id: ids.sub },
      data: { sellerId: ids.owner },
    });
    await rates(tok.owner, {
      branch: { active: true, subscriptions: "30", sessionAmount: "50" },
    }).expect(200);
    await as(tok.owner)
      .post(`/subscriptions/${ids.sub}/cancel`, { reason: "خطأ في التسجيل" })
      .expect(200);
    expect(personOn(await page(tok.owner), ids.reception)).toMatchObject({
      totals: [
        {
          total: "0.00",
          states: { APPROVED: "500.00", WAITING: "-500.00" },
        },
      ],
      waitingFor: "NEXT_PAYSLIP",
    });

    const next = shiftMonth(month, 1);
    const old = await prisma.payrollSlip.findUniqueOrThrow({
      where: { id: ids.slip },
    });
    const later = await prisma.payrollPeriod.create({
      data: {
        branchId: ids.a,
        year: Number(next.slice(0, 4)),
        month: Number(next.slice(5, 7)),
        currency: "SDG",
        dayDivisor: "THIRTY",
        calculatedById: ids.owner,
        calculatedAt: new Date(),
      },
    });
    const slip = await prisma.payrollSlip.create({
      data: {
        periodId: later.id,
        employeeProfileId: old.employeeProfileId,
        contractVersionId: old.contractVersionId,
        monthlySalary: old.monthlySalary,
        dayRate: old.dayRate,
        contractDays: old.contractDays,
        basePay: old.basePay,
        net: old.basePay,
      },
    });
    const claim = () =>
      prisma.$transaction(async (tx) => {
        await freeCommissions(tx, later.id);
        return claimCommissions(tx, {
          branchId: ids.a,
          month: next,
          currency: "SDG",
          slips: [{ id: slip.id, userId: ids.reception }],
        });
      });
    expect((await claim()).get(slip.id)?.toFixed(2)).toBe("-500.00");
    expect((await claim()).get(slip.id)?.toFixed(2)).toBe("-500.00");
    // Another currency holds none of it.
    const foreign = await prisma.$transaction(async (tx) => {
      await freeCommissions(tx, later.id);
      return claimCommissions(tx, {
        branchId: ids.a,
        month: next,
        currency: "USD",
        slips: [{ id: slip.id, userId: ids.reception }],
      });
    });
    expect(foreign.size).toBe(0);
  });
});
