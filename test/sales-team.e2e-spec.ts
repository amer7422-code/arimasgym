import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { CommissionsResponse } from "../src/commissions/commissions.response";
import { toDbDate, todayIn } from "../src/common/dates";
import type { PrismaService } from "../src/prisma/prisma.service";
import type {
  HandoverListResponse,
  HandoverOptionsResponse,
  HandOverResponse,
  SalesCardResponse,
  SalesTeamResponse,
} from "../src/sales-team/sales-team.response";
import type { TargetsResponse } from "../src/targets/targets.response";
import { shiftMonth } from "../src/targets/targets.rules";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// SALES-TEAM-01: each seller's month in one place, a seller's customers given to others while the sale and its commission
// stay with whoever made it, and the bonus of a reached target on the payslip once.
describe("the sales team (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let month = "";
  let last = "";
  let phone = 249_914_000_000;

  const as = (who: string) => {
    const send = (method: "get" | "put" | "post", url: string) => {
      const http = request(app.getHttpServer());
      return http[method](url)
        .set("Authorization", `Bearer ${tok[who]}`)
        .set("Idempotency-Key", idem());
    };
    return {
      get: (url: string) => send("get", url),
      put: (url: string, body: object) => send("put", url).send(body),
      post: (url: string, body: object = {}) => send("post", url).send(body),
    };
  };
  const team = async (who: string, of = month): Promise<SalesTeamResponse> =>
    (await as(who).get(`/sales-team?branchId=${ids.a}&month=${of}`).expect(200))
      .body;
  const cardUrl = (userId?: string) =>
    `/sales-team/card?branchId=${ids.a}&month=${month}${userId ? `&userId=${userId}` : ""}`;
  const targets = async (who: string, of = month): Promise<TargetsResponse> =>
    (await as(who).get(`/targets?branchId=${ids.a}&month=${of}`).expect(200))
      .body;
  const write = (who: string, list: object[]) =>
    as(who).put("/targets", { branchId: ids.a, month, targets: list });
  const sellerIn = (found: TargetsResponse, userId = "") => {
    const row = found.sellers.find((one) => one.seller?.id === userId);
    if (!row) throw new Error("not on the page");
    return row;
  };
  const rowOf = (found: SalesTeamResponse, userId = "") => {
    const row = found.rows.find((one) => one.person.id === userId);
    if (!row) throw new Error("not in the team");
    return row;
  };
  const sellerOf = async (subscriptionId: string) =>
    (
      await prisma.subscription.findUniqueOrThrow({
        where: { id: subscriptionId },
        select: { sellerId: true },
      })
    ).sellerId;
  /** A new member buys the plan from this person. */
  const sell = async (who: string) => {
    const memberId = (
      await as("owner")
        .post("/members", {
          fullName: `عضو ${(phone += 1)}`,
          phone: `+${phone}`,
          homeBranchId: ids.a,
        })
        .expect(201)
    ).body.id as string;
    const id = (
      await as(who)
        .post("/subscriptions", {
          memberId,
          planId: ids.plan,
          branchId: ids.a,
        })
        .expect(201)
    ).body.id as string;
    return { id, memberId };
  };
  const invoiceOf = async (subscriptionId: string) =>
    (
      await prisma.invoiceLine.findFirstOrThrow({
        where: { subscriptionId },
        select: { invoiceId: true },
      })
    ).invoiceId;
  const collect = async (
    sold: { id: string; memberId: string },
    amount: string,
  ) => {
    await as("owner")
      .post("/payments", {
        memberId: sold.memberId,
        branchId: ids.a,
        invoiceId: await invoiceOf(sold.id),
        amount,
        method: "BANK_TRANSFER",
      })
      .expect(201);
  };
  const commissionOf = async (userId = "") => {
    const found: CommissionsResponse = (
      await as("owner")
        .get(`/commissions?branchId=${ids.a}&month=${month}`)
        .expect(200)
    ).body;
    return found.people.find((one) => one.user.id === userId)?.totals[0]?.total;
  };
  const handOver = (who: string, body: object) =>
    as(who).post("/sales-team/handover", {
      branchId: ids.a,
      fromUserId: ids.sara,
      toUserIds: [ids.omar],
      parts: ["SUBSCRIPTIONS"],
      reason: "انتقال إلى فرع آخر",
      ...body,
    });
  const calculate = async (of: string) => {
    const period = (
      await as("manager")
        .post("/hr/payroll/periods/calculate", {
          branchId: ids.a,
          year: Number(of.slice(0, 4)),
          month: Number(of.slice(5, 7)),
        })
        .expect(200)
    ).body as {
      id: string;
      slips: {
        employeeUserId: string;
        net: string;
        lines: { kind: string; auto: boolean; label: string; amount: string }[];
      }[];
    };
    const slip = period.slips.find((one) => one.employeeUserId === ids.sara);
    return {
      id: period.id,
      net: slip?.net,
      bonus: slip?.lines.find((line) => line.auto && line.kind === "BONUS"),
    };
  };

  async function employ(userId = ""): Promise<void> {
    const startsOn = toDbDate("2020-01-01");
    const profile = await prisma.employeeProfile.create({
      data: { fullName: "موظف المبيعات", userId },
    });
    const period = await prisma.employmentPeriod.create({
      data: { employeeProfileId: profile.id, startsOn },
    });
    await prisma.employmentPlacement.create({
      data: {
        employmentPeriodId: period.id,
        employeeProfileId: profile.id,
        branchId: ids.a ?? "",
        title: "مبيعات",
        isPrimary: true,
        startsOn,
      },
    });
    const contract = await prisma.employeeContract.create({
      data: {
        employeeProfileId: profile.id,
        employmentPeriodId: period.id,
        contractNumber: "ST-1",
        contractType: "EMPLOYMENT",
        status: "ACTIVE",
        createdById: ids.owner ?? "",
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
        createdById: ids.owner ?? "",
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
    const owner = await staffWithToken(app, prisma, "+249974000001", [
      { role: "OWNER" },
    ]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    for (const [key, code, name] of [
      ["a", "STA", "فرع أ"],
      ["b", "STB", "فرع ب"],
    ] as const)
      ids[key] = (
        await as("owner").post("/branches", { code, name }).expect(201)
      ).body.id;
    for (const [key, number, role] of [
      ["manager", "+249974000002", "BRANCH_MANAGER"],
      ["sara", "+249974000003", "RECEPTIONIST"],
      ["omar", "+249974000004", "RECEPTIONIST"],
      ["huda", "+249974000005", "RECEPTIONIST"],
      ["trainer", "+249974000006", "TRAINER"],
      ["accountant", "+249974000007", "ACCOUNTANT"],
    ] as const) {
      const made = await staffWithToken(app, prisma, number, [
        { role, branchId: ids.a ?? "" },
      ]);
      tok[key] = made.token;
      ids[key] = made.userId;
    }
    for (const [role, permission] of [
      ["BRANCH_MANAGER", "hr.payroll.calculate"],
      ["BRANCH_MANAGER", "hr.payroll.read"],
      ["ACCOUNTANT", "hr.payroll.read"],
      ["ACCOUNTANT", "hr.payroll.review"],
    ] as const)
      await prisma.rolePermissionSetting.create({
        data: {
          role,
          branchId: null,
          permission,
          granted: true,
          updatedById: owner.userId,
        },
      });
    await employ(ids.sara);
    ids.plan = (
      await as("owner")
        .post("/plans", {
          name: "شهري",
          durationDays: 30,
          price: "9000.00",
          access: "ALL_BRANCHES",
        })
        .expect(201)
    ).body.id;
    const { timezone } = await prisma.branch.findUniqueOrThrow({
      where: { id: ids.a },
    });
    month = todayIn(timezone).slice(0, 7);
    last = shiftMonth(month, -1);
  });

  afterAll(async () => {
    await app.close();
  });

  it("shows a manager the team without amounts, and a seller their own card only", async () => {
    await write("owner", [
      { sellerId: ids.sara, amount: "18000.00" },
      { sellerId: ids.omar, amount: "9000.00" },
    ]).expect(200);
    await sell("sara");

    await as("trainer").get(`/sales-team?branchId=${ids.a}`).expect(403);
    await as("manager").get(`/sales-team?branchId=${ids.b}`).expect(403);
    await as("manager")
      .get(`/sales-team?branchId=${ids.a}&month=${shiftMonth(month, 1)}`)
      .expect(400);

    const owner = await team("owner");
    expect(owner.can).toEqual({ team: true, handover: true });
    expect(rowOf(owner, ids.sara)).toMatchObject({
      sells: true,
      target: { percent: 50 },
      sales: { sold: "9000.00", target: "18000.00", currency: "SDG" },
    });
    expect(owner.ranking).toMatchObject([
      { rank: 1, person: { id: ids.sara }, percent: 50, reached: false },
      { rank: 2, person: { id: ids.omar }, percent: 0 },
    ]);

    const manager = await team("manager");
    expect(manager.sees.sales).toBe(false);
    expect(rowOf(manager, ids.sara)).toMatchObject({
      target: { percent: 50 },
      sales: null,
    });
    expect(manager.rows.every((row) => row.sales === null)).toBe(true);

    const sara = await team("sara");
    expect(sara).toMatchObject({
      rows: [],
      ranking: [],
      can: { team: false, handover: false },
      mine: { person: { id: ids.sara }, sales: { sold: "9000.00" } },
    });
    const card: SalesCardResponse = (
      await as("sara").get(cardUrl()).expect(200)
    ).body;
    expect(card).toMatchObject({ own: true, place: null });
    await as("sara").get(cardUrl(ids.omar)).expect(403);
    await as("manager").get(cardUrl(ids.trainer)).expect(404);
    expect(
      (await as("manager").get(cardUrl(ids.sara)).expect(200)).body,
    ).toMatchObject({ own: false, place: { rank: 1, of: 2 } });
  });

  it("lets sellers see where they stand once the owner shows it", async () => {
    await as("owner")
      .put("/screen-layouts/salesTeam", {
        columns: { rankingForSellers: "SHOWN" },
      })
      .expect(200);
    const sara = await team("sara");
    expect(sara.rows).toEqual([]);
    expect(sara.ranking.map((one) => one.person.id)).toEqual([
      ids.sara,
      ids.omar,
    ]);
    expect(Object.keys(sara.ranking[0] ?? {}).sort()).toEqual([
      "percent",
      "person",
      "rank",
      "reached",
    ]);

    // Somebody who only hands customers over is not a seller, so no ranking.
    const { id } = await prisma.rolePermissionSetting.create({
      data: {
        role: "ACCOUNTANT",
        branchId: null,
        permission: "sales.team.handover",
        granted: true,
        updatedById: ids.owner ?? "",
      },
    });
    expect(await team("accountant")).toMatchObject({
      rows: [],
      ranking: [],
      mine: null,
      can: { team: false, handover: true },
    });
    await prisma.rolePermissionSetting.delete({ where: { id } });
  });

  it("hands over customers to people who sell here, whole customers, and keeps the sale and its commission", async () => {
    await as("owner")
      .put("/commissions/rates", {
        branchId: ids.a,
        month,
        branch: { active: true, subscriptions: "10" },
      })
      .expect(200);
    const first = await sell("sara");
    const second = await sell("sara");
    await collect(first, "4000.00");
    const lead = (
      await as("owner")
        .post("/leads", {
          branchId: ids.a,
          fullName: "عميل محتمل",
          phone: `+${(phone += 1)}`,
          assignedToId: ids.sara,
        })
        .expect(201)
    ).body.id as string;
    const followUp = await prisma.memberFollowUp.create({
      data: {
        memberId: first.memberId,
        branchId: ids.a ?? "",
        dueAt: new Date(),
        channel: "CALL",
        assignedToId: ids.sara,
        createdById: ids.owner ?? "",
      },
    });

    await as("sara").get(`/sales-team/handover?branchId=${ids.a}`).expect(403);
    await handOver("sara", {}).expect(403);
    const options: HandoverOptionsResponse = (
      await as("manager")
        .get(`/sales-team/handover?branchId=${ids.a}`)
        .expect(200)
    ).body;
    expect(
      options.holders.find((one) => one.person.id === ids.sara),
    ).toMatchObject({
      sells: true,
      subscriptions: 3,
      members: 3,
      openLeads: 1,
      openFollowUps: 1,
    });
    const receivers = options.receivers.map((one) => one.person.id);
    expect(receivers).toEqual(expect.arrayContaining([ids.omar, ids.huda]));
    expect(receivers).not.toContain(ids.trainer);

    await handOver("manager", { toUserIds: [ids.sara] }).expect(400);
    await handOver("manager", { toUserIds: [ids.trainer] }).expect(400);
    await handOver("manager", { toUserIds: [] }).expect(400);
    await handOver("manager", { parts: [] }).expect(400);
    await handOver("manager", { reason: " x " }).expect(400);
    expect(await prisma.sellerHandover.count()).toBe(0);

    const before = sellerIn(await targets("owner"), ids.sara).sold.counted;
    expect(before).toBe("27000.00");
    expect(await commissionOf(ids.sara)).toBe("400.00");

    const done: HandOverResponse = (
      await handOver("manager", {
        toUserIds: [ids.omar, ids.huda],
        parts: ["SUBSCRIPTIONS", "LEADS", "FOLLOW_UPS"],
      }).expect(200)
    ).body;
    const sum = (part: "subscriptions" | "leads" | "followUps") =>
      done.handovers.reduce((total, one) => total + one[part], 0);
    expect([sum("subscriptions"), sum("leads"), sum("followUps")]).toEqual([
      3, 1, 1,
    ]);
    expect(done.handovers).toHaveLength(2);

    // Everything of one customer is with one person, and nothing is left behind.
    const holder = await sellerOf(first.id);
    expect([ids.omar, ids.huda]).toContain(holder);
    expect(
      (
        await prisma.memberFollowUp.findUniqueOrThrow({
          where: { id: followUp.id },
        })
      ).assignedToId,
    ).toBe(holder);
    expect([ids.omar, ids.huda]).toContain(await sellerOf(second.id));
    expect([ids.omar, ids.huda]).toContain(
      (await prisma.lead.findUniqueOrThrow({ where: { id: lead } }))
        .assignedToId,
    );
    await handOver("manager", {}).expect(409);

    // What was sold and what was collected until then stay where they were.
    const after = await targets("owner");
    expect(sellerIn(after, ids.sara).sold.counted).toBe("27000.00");
    expect(sellerIn(after, ids.omar).sold.counted).toBe("0.00");
    expect(await commissionOf(ids.sara)).toBe("400.00");
    // What comes in from then on is the new seller's.
    await collect(first, "5000.00");
    expect(await commissionOf(ids.sara)).toBe("400.00");
    expect(await commissionOf(holder ?? "")).toBe("500.00");

    const listed: HandoverListResponse = (
      await as("manager")
        .get(`/sales-team/handovers?branchId=${ids.a}`)
        .expect(200)
    ).body;
    expect(listed.total).toBe(2);
    expect(listed.items[0]).toMatchObject({
      from: { id: ids.sara },
      by: { id: ids.manager },
      reason: "انتقال إلى فرع آخر",
    });
    expect(
      await prisma.auditLog.count({ where: { action: "SELLER_HANDOVER" } }),
    ).toBe(2);
    expect(
      await prisma.outboxEvent.count({
        where: { eventType: "crm.lead.assigned", aggregateId: lead },
      }),
    ).toBeGreaterThan(0);
  });

  it("writes a bonus for a seller only, and shows it to them and to whoever writes it", async () => {
    const sara = { sellerId: ids.sara, amount: "18000.00" };
    await write("owner", [
      { sellerId: null, amount: "50000.00", bonus: "10.00" },
    ]).expect(400);
    await write("owner", [{ ...sara, bonus: "0" }]).expect(400);
    await write("owner", [{ ...sara, bonus: "-5" }]).expect(400);
    await write("owner", [{ ...sara, bonus: "500" }]).expect(200);

    const owner = await targets("owner");
    expect(owner.can.seeBonuses).toBe(true);
    expect(sellerIn(owner, ids.sara)).toMatchObject({
      target: { bonus: "500.00" },
      bonus: { state: "RUNNING", noEmployeeFile: false },
    });
    expect((await targets("sara")).mine).toMatchObject({
      target: { bonus: "500.00" },
      bonus: { state: "RUNNING" },
    });
    expect(JSON.stringify((await targets("omar")).mine)).not.toContain(
      "500.00",
    );
    // Left out of what is sent, it stays; hidden in the settings, it stays too.
    await write("owner", [{ ...sara, note: "شهر قوي" }]).expect(200);
    const layout = (bonus: string) =>
      as("owner")
        .put("/screen-layouts/targets", { fields: { bonus } })
        .expect(200);
    await layout("HIDDEN");
    await write("owner", [{ ...sara, bonus: "900" }]).expect(200);
    await layout("OPTIONAL");
    expect(sellerIn(await targets("owner"), ids.sara).target?.bonus).toBe(
      "500.00",
    );
  });

  it("pays the bonus of a month that is over once, and freezes it with the month", async () => {
    await prisma.salesTarget.create({
      data: {
        branchId: ids.a ?? "",
        sellerId: ids.sara,
        month: toDbDate(`${last}-01`),
        amount: "9000.00",
        bonus: "500.00",
        currency: "SDG",
        createdById: ids.owner ?? "",
        updatedById: ids.owner ?? "",
      },
    });
    const first = await calculate(last);
    expect(first).toMatchObject({ net: "3000.00", bonus: undefined });
    expect(sellerIn(await targets("owner", last), ids.sara).bonus?.state).toBe(
      "MISSED",
    );

    // A sale of last month. Invoices never change, so the test moves the date of one with their guard off.
    const sold = await sell("sara");
    const invoiceId = await invoiceOf(sold.id);
    await prisma.$executeRawUnsafe(
      "ALTER TABLE invoices DISABLE TRIGGER invoices_immutable",
    );
    try {
      await prisma.$executeRawUnsafe(
        "UPDATE invoices SET issue_date = $1::date WHERE id = $2::uuid",
        `${last}-10`,
        invoiceId,
      );
    } finally {
      await prisma.$executeRawUnsafe(
        "ALTER TABLE invoices ENABLE TRIGGER invoices_immutable",
      );
    }

    const review = () =>
      as("accountant").post(`/hr/payroll/periods/${first.id}/review`);
    expect((await review().expect(409)).body.message).toMatch(
      /sales bonuses .* calculate it again/,
    );
    await calculate(last);
    expect(await calculate(last)).toMatchObject({
      net: "3500.00",
      bonus: { amount: "500.00", label: "مكافأة هدف المبيعات" },
    });
    expect(await prisma.salesTargetBonus.count()).toBe(1);
    expect(sellerIn(await targets("owner", last), ids.sara).bonus?.state).toBe(
      "DRAFT",
    );

    await review().expect(200);
    await as("owner")
      .post(`/hr/payroll/periods/${first.id}/approve`)
      .expect(200);
    await expect(
      prisma.salesTargetBonus.updateMany({ data: { amount: "1.00" } }),
    ).rejects.toThrow();
    await expect(prisma.salesTargetBonus.deleteMany()).rejects.toThrow();

    // Handing the customer over later leaves the paid month as it was.
    await handOver("manager", {}).expect(200);
    expect(await sellerOf(sold.id)).toBe(ids.omar);
    expect(sellerIn(await targets("owner", last), ids.sara)).toMatchObject({
      sold: { counted: "9000.00" },
      progress: { status: "REACHED" },
      bonus: { state: "APPROVED" },
    });
    // This month is not over, so its payslip holds no bonus.
    expect((await calculate(month)).bonus).toBeUndefined();
  });

  it("lets nobody write a bonus for themselves", async () => {
    await prisma.rolePermissionSetting.create({
      data: {
        role: "BRANCH_MANAGER",
        branchId: null,
        permission: "target.manage",
        granted: true,
        updatedById: ids.owner ?? "",
      },
    });
    const own = { sellerId: ids.manager, amount: "1000.00" };
    await write("manager", [{ ...own, bonus: "100" }]).expect(403);
    await write("manager", [own]).expect(200);
    await write("owner", [{ ...own, bonus: "100" }]).expect(200);
    // Once it carries a bonus, the target itself is somebody else's to change.
    await write("manager", [{ ...own, amount: "1.00" }]).expect(403);
    await write("manager", [{ ...own, amount: null }]).expect(403);
  });
});
