import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type {
  AdvancePageResponse,
  AdvancePersonResponse,
  AdvanceResponse,
  MyAdvancesResponse,
} from "../src/advances/advances.response";
import { AdvancesService } from "../src/advances/advances.service";
import { resolveStaffContext } from "../src/auth/staff-scope";
import { toDbDate, todayIn } from "../src/common/dates";
import type { PrismaService } from "../src/prisma/prisma.service";
import { shiftMonth } from "../src/targets/targets.rules";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// ADV-01: part of a month's salary asked for, approved by somebody else, paid out of the drawer, and taken whole from the
// same month's payslip.
describe("salary advances (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok = {
    owner: "",
    manager: "",
    reception: "",
    accountant: "",
    trainer: "",
  };
  const ids = {
    a: "",
    b: "",
    owner: "",
    reception: "",
    trainer: "",
    drawer: "",
    first: "",
    second: "",
    period: "",
  };
  let month = "";

  const as = (token: string) => {
    const send = (method: "get" | "put" | "post", url: string, key = idem()) => {
      const http = request(app.getHttpServer());
      return http[method](url)
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", key);
    };
    return {
      get: (url: string) => send("get", url),
      put: (url: string, body: object) => send("put", url).send(body),
      post: (url: string, body: object = {}, key?: string) =>
        send("post", url, key).send(body),
    };
  };
  const settings = (token: string, body: object) =>
    as(token).put("/advances/settings", { branchId: ids.a, ...body });
  const mine = async (token: string): Promise<MyAdvancesResponse> =>
    (await as(token).get("/advances/me").expect(200)).body;
  const list = async (query = ""): Promise<AdvancePageResponse> =>
    (
      await as(tok.manager)
        .get(`/advances?branchId=${ids.a}${query}`)
        .expect(200)
    ).body;
  const record = async (
    token: string,
    employeeProfileId: string,
    amount: string,
  ): Promise<AdvanceResponse> =>
    (
      await as(token)
        .post("/advances", { branchId: ids.a, employeeProfileId, amount })
        .expect(201)
    ).body;
  const bell = async (token: string) =>
    (
      (await as(token).get("/notifications").expect(200)).body.items as {
        kind: string;
        month?: string;
        count?: number;
      }[]
    ).filter((item) => item.kind.startsWith("advances."));
  const entry = async (sourceType: string, sourceId: string) => {
    const found = await prisma.journalEntry.findFirstOrThrow({
      where: { sourceType, sourceId },
      select: { lines: true },
    });
    return found.lines
      .map((line) => ({
        account: line.accountCode,
        debit: line.debit.toFixed(2),
        credit: line.credit.toFixed(2),
      }))
      .sort((x, y) => x.account.localeCompare(y.account));
  };
  type Payroll = {
    id: string;
    slips: {
      id: string;
      employeeUserId: string;
      basePay: string;
      net: string;
      lines: { id: string; kind: string; amount: string; waived: boolean }[];
    }[];
  };
  const calculate = async (token: string, of: string): Promise<Payroll> =>
    (
      await as(token)
        .post("/hr/payroll/periods/calculate", {
          branchId: ids.a,
          year: Number(of.slice(0, 4)),
          month: Number(of.slice(5, 7)),
        })
        .expect(200)
    ).body;
  const slipOf = (payroll: Payroll, userId: string) => {
    const slip = payroll.slips.find((one) => one.employeeUserId === userId);
    if (!slip) throw new Error("no payslip");
    return {
      ...slip,
      advance: slip.lines.find((line) => line.kind === "ADVANCE"),
    };
  };

  async function employ(
    userId: string,
    fullName: string,
    contractNumber: string,
  ): Promise<string> {
    const startsOn = toDbDate("2020-01-01");
    const profile = await prisma.employeeProfile.create({
      data: { fullName, userId },
    });
    const period = await prisma.employmentPeriod.create({
      data: { employeeProfileId: profile.id, startsOn },
    });
    await prisma.employmentPlacement.create({
      data: {
        employmentPeriodId: period.id,
        employeeProfileId: profile.id,
        branchId: ids.a,
        title: "موظف",
        isPrimary: true,
        startsOn,
      },
    });
    const contract = await prisma.employeeContract.create({
      data: {
        employeeProfileId: profile.id,
        employmentPeriodId: period.id,
        contractNumber,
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
    return profile.id;
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, "+249977000001", [
      { role: "OWNER" },
    ]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    const branch = async (code: string, name: string) =>
      (await as(tok.owner).post("/branches", { code, name }).expect(201)).body
        .id as string;
    ids.a = await branch("ADA", "فرع أ");
    ids.b = await branch("ADB", "فرع ب");
    const staff = (
      number: string,
      role: "BRANCH_MANAGER" | "RECEPTIONIST" | "ACCOUNTANT" | "TRAINER",
    ) => staffWithToken(app, prisma, number, [{ role, branchId: ids.a }]);
    tok.manager = (await staff("+249977000002", "BRANCH_MANAGER")).token;
    tok.accountant = (await staff("+249977000003", "ACCOUNTANT")).token;
    const reception = await staff("+249977000004", "RECEPTIONIST");
    tok.reception = reception.token;
    const trainer = await staff("+249977000005", "TRAINER");
    tok.trainer = trainer.token;
    ids.reception = await employ(reception.userId, "موظفة الاستقبال", "ADV-1");
    ids.trainer = await employ(trainer.userId, "المدرب", "ADV-2");
    for (const [role, permission] of [
      ["BRANCH_MANAGER", "hr.payroll.calculate"],
      ["ACCOUNTANT", "hr.payroll.read"],
      ["ACCOUNTANT", "hr.payroll.review"],
      ["TRAINER", "advance.approve"],
    ] as const)
      await prisma.rolePermissionSetting.create({
        data: {
          role,
          branchId: null,
          permission,
          granted: true,
          updatedById: ids.owner,
        },
      });
    const timezone = (
      await prisma.branch.findUniqueOrThrow({
        where: { id: ids.a },
        select: { timezone: true },
      })
    ).timezone;
    month = todayIn(timezone).slice(0, 7);
  });

  afterAll(async () => {
    await app.close();
  });

  it("is off until the owner switches it on, and only the owner does", async () => {
    expect(await mine(tok.reception)).toMatchObject({
      enabled: false,
      problem: "OFF",
      month,
      items: [],
    });
    await as(tok.reception).post("/advances/me", { amount: "100" }).expect(409);
    await settings(tok.manager, { enabled: true }).expect(403);
    await as(tok.manager)
      .get(`/advances/settings?branchId=${ids.a}`)
      .expect(403);
    await settings(tok.owner, { fromDay: 20, untilDay: 10 }).expect(400);
    await settings(tok.owner, { maxPercent: "0" }).expect(400);
    await settings(tok.owner, { maxPercent: "101" }).expect(400);
    const saved = (await settings(tok.owner, { enabled: true }).expect(200))
      .body;
    expect(saved).toMatchObject({
      enabled: true,
      maxPercent: "30",
      maxPerMonth: 1,
      fromDay: 1,
      untilDay: 31,
      currency: "SDG",
    });
    // The other branch stays as it was.
    expect(
      (
        await as(tok.owner)
          .get(`/advances/settings?branchId=${ids.b}`)
          .expect(200)
      ).body,
    ).toMatchObject({ enabled: false });
  });

  it("keeps a request inside the month's share of the salary, and one is enough", async () => {
    expect(await mine(tok.reception)).toMatchObject({
      limit: "900.00",
      available: "900.00",
      problem: null,
    });
    await as(tok.reception).post("/advances/me", { amount: "0" }).expect(400);
    await as(tok.reception)
      .post("/advances/me", { amount: "900.01" })
      .expect(400);
    // Nobody without a monthly salary in the branch's currency.
    await as(tok.manager).post("/advances/me", { amount: "10" }).expect(400);
    const key = idem();
    const asked = (
      await as(tok.reception)
        .post("/advances/me", { amount: "500", reason: "مصاريف دراسة" }, key)
        .expect(201)
    ).body as AdvanceResponse;
    ids.first = asked.id;
    expect(asked).toMatchObject({
      status: "PENDING",
      month,
      amount: "500.00",
      actions: { approve: false, withdraw: true, pay: false },
    });
    // The same request sent again is the same advance.
    expect(
      (
        await as(tok.reception).post(
          "/advances/me",
          { amount: "500", reason: "مصاريف دراسة" },
          key,
        )
      ).body.id,
    ).toBe(asked.id);
    await as(tok.reception).post("/advances/me", { amount: "10" }).expect(400);
    expect(await mine(tok.reception)).toMatchObject({
      available: "400.00",
      problem: "TIMES",
    });
    expect(await prisma.salaryAdvance.count()).toBe(1);
    expect(await prisma.journalEntry.count()).toBe(0);
  });

  it("is seen by the branch's readers, without telling a salary", async () => {
    await as(tok.reception).get(`/advances?branchId=${ids.a}`).expect(403);
    await as(tok.manager).get(`/advances?branchId=${ids.b}`).expect(403);
    expect(await list()).toMatchObject({
      total: 1,
      waiting: { count: 1, amount: "500.00" },
      toPay: { count: 0, amount: "0.00" },
      owed: { count: 0, amount: "0.00" },
    });
    expect((await list("&status=PAID")).total).toBe(0);
    const people = async (token: string): Promise<AdvancePersonResponse[]> =>
      (await as(token).get(`/advances/people?branchId=${ids.a}`).expect(200))
        .body;
    const forManager = await people(tok.manager);
    expect(forManager).toHaveLength(2);
    expect(
      forManager.find((one) => one.employeeProfileId === ids.reception),
    ).toMatchObject({ available: null, problem: "TIMES" });
    expect(
      (await people(tok.owner)).find(
        (one) => one.employeeProfileId === ids.trainer,
      ),
    ).toMatchObject({ available: "900.00", problem: null });
  });

  it("is approved by somebody else who may, here or in the approvals center", async () => {
    await as(tok.manager).post(`/advances/${ids.first}/approve`).expect(403);
    const center = (
      await as(tok.owner)
        .get("/approvals?status=PENDING&type=SALARY_ADVANCE")
        .expect(200)
    ).body.items as { id: string; actions: object; link: object }[];
    expect(center).toEqual([
      expect.objectContaining({
        id: ids.first,
        link: { kind: "advances" },
        actions: { approve: true, reject: true, withdraw: false },
      }),
    ]);
    expect(await bell(tok.owner)).toEqual([
      expect.objectContaining({ kind: "advances.waiting", count: 1 }),
    ]);
    await as(tok.owner).post(`/advances/${ids.first}/approve`).expect(200);
    await as(tok.owner).post(`/advances/${ids.first}/approve`).expect(409);
    expect(await bell(tok.reception)).toEqual([
      expect.objectContaining({ kind: "advances.approved", month }),
    ]);
    expect(await bell(tok.manager)).toEqual([
      expect.objectContaining({ kind: "advances.to_pay", count: 1 }),
    ]);

    // Also a holder of the approval does not decide their own.
    const own = (
      await as(tok.trainer).post("/advances/me", { amount: "50" }).expect(201)
    ).body as AdvanceResponse;
    expect(own.status).toBe("PENDING");
    expect(own.actions.approve).toBe(false);
    await as(tok.trainer).post(`/advances/${own.id}/approve`).expect(403);
    await as(tok.trainer)
      .post(`/advances/${own.id}/reject`, { note: "لا أحتاجها" })
      .expect(403);
    await as(tok.reception).post(`/advances/${own.id}/withdraw`).expect(404);
    expect(
      (await as(tok.trainer).post(`/advances/${own.id}/withdraw`).expect(200))
        .body.status,
    ).toBe("CANCELLED");
  });

  it("is paid out of the open drawer as money the employee owes", async () => {
    const pay = (token: string, body: object) =>
      as(token).post(`/advances/${ids.first}/pay`, body);
    await pay(tok.reception, { method: "CASH" }).expect(403);
    await pay(tok.manager, { method: "CASH" }).expect(409);
    await pay(tok.manager, { method: "CARD" }).expect(400);
    await pay(tok.manager, { method: "BANK_TRANSFER" }).expect(400);
    ids.drawer = (
      await as(tok.owner)
        .post("/cash-sessions/open", {
          branchId: ids.a,
          openingFloat: "1000.00",
        })
        .expect(201)
    ).body.id;
    expect(
      (await pay(tok.manager, { method: "CASH" }).expect(200)).body,
    ).toMatchObject({
      status: "PAID",
      method: "CASH",
      payslip: null,
      actions: { pay: false, return: true },
    });
    await pay(tok.manager, { method: "CASH" }).expect(409);
    expect(await entry("SALARY_ADVANCE", ids.first)).toEqual([
      { account: "1000", debit: "0.00", credit: "500.00" },
      { account: "1110", debit: "500.00", credit: "0.00" },
    ]);
    expect(await prisma.expense.count()).toBe(0);
    expect((await list()).owed).toEqual({ count: 1, amount: "500.00" });
    expect((await bell(tok.reception)).map((item) => item.kind)).toEqual([
      "advances.paid",
    ]);
  });

  it("is given back into the drawer, and the next one is written for the employee", async () => {
    await as(tok.manager)
      .post(`/advances/${ids.first}/return`, { method: "CASH" })
      .expect(400);
    expect(
      (
        await as(tok.manager)
          .post(`/advances/${ids.first}/return`, {
            method: "CASH",
            reason: "لم تعد تحتاجها",
          })
          .expect(200)
      ).body.status,
    ).toBe("RETURNED");
    expect(await entry("SALARY_ADVANCE_RETURN", ids.first)).toEqual([
      { account: "1000", debit: "500.00", credit: "0.00" },
      { account: "1110", debit: "0.00", credit: "500.00" },
    ]);
    expect((await list()).owed).toEqual({ count: 0, amount: "0.00" });

    // A manager's record waits; whoever may approve it approves it by writing it.
    const waits = await record(tok.manager, ids.reception, "300");
    expect(waits.status).toBe("PENDING");
    await as(tok.owner).post(`/advances/${waits.id}/reject`, {}).expect(400);
    await as(tok.owner)
      .post(`/advances/${waits.id}/reject`, { note: "المبلغ غير صحيح" })
      .expect(200);
    const written = await record(tok.owner, ids.reception, "600");
    expect(written.status).toBe("APPROVED");
    ids.second = written.id;
    await as(tok.manager)
      .post(`/advances/${ids.second}/pay`, { method: "CASH" })
      .expect(200);
    const closed = (
      await as(tok.owner)
        .post(`/cash-sessions/${ids.drawer}/close`, { countedCash: "400.00" })
        .expect(200)
    ).body;
    // 1000 - 500 + 500 - 600.
    expect(closed).toMatchObject({ expectedCash: "400.00" });
  });

  it("is taken whole from the month's payslip, and can wait for the next one", async () => {
    const receptionUser = (
      await prisma.employeeProfile.findUniqueOrThrow({
        where: { id: ids.reception },
      })
    ).userId as string;
    const trainerUser = (
      await prisma.employeeProfile.findUniqueOrThrow({
        where: { id: ids.trainer },
      })
    ).userId as string;
    const payroll = await calculate(tok.owner, month);
    ids.period = payroll.id;
    const slip = slipOf(payroll, receptionUser);
    expect(slip.basePay).toBe("3000.00");
    expect(slip.advance).toMatchObject({ amount: "600.00", waived: false });
    expect(slip.net).toBe("2400.00");
    expect(slipOf(payroll, trainerUser).advance).toBeUndefined();
    await as(tok.manager)
      .post(`/advances/${ids.second}/return`, {
        method: "BANK_TRANSFER",
        reason: "بعد الكشف",
      })
      .expect(409);

    // Paid after the calculation: the month is not reviewed without it.
    const late = await record(tok.owner, ids.trainer, "100");
    await as(tok.manager)
      .post(`/advances/${late.id}/pay`, {
        method: "BANK_TRANSFER",
        reference: "TRX-1",
      })
      .expect(200);
    expect(
      (
        await as(tok.accountant)
          .post(`/hr/payroll/periods/${ids.period}/review`)
          .expect(409)
      ).body.message,
    ).toMatch(/calculate it again/);
    const again = await calculate(tok.owner, month);
    expect(slipOf(again, trainerUser).advance).toMatchObject({
      amount: "100.00",
    });
    expect(slipOf(again, receptionUser).advance).toMatchObject({
      amount: "600.00",
    });

    await as(tok.owner)
      .post(
        `/hr/payroll/periods/${ids.period}/lines/${slipOf(again, receptionUser).advance?.id}/remove`,
        { reason: "طلب الموظفة" },
      )
      .expect(200);
    const postponed = slipOf(await calculate(tok.owner, month), receptionUser);
    expect(postponed.advance).toMatchObject({ amount: "600.00", waived: true });
    expect(postponed.net).toBe("3000.00");
    const row = (await list("&status=PAID")).items.find(
      (one) => one.id === ids.second,
    );
    expect(row?.payslip).toBeNull();
    expect((await list()).owed).toEqual({ count: 2, amount: "700.00" });
  });

  it("closes what was owed when the month is approved, and a postponed one joins the next month", async () => {
    await prisma.rolePermissionSetting.create({
      data: {
        role: "BRANCH_MANAGER",
        branchId: null,
        permission: "hr.payroll.read",
        granted: true,
        updatedById: ids.owner,
      },
    });
    const last = shiftMonth(month, -1);
    const then = new Date(`${last}-10T10:00:00Z`);
    const service = app.get(AdvancesService);
    const owner = resolveStaffContext(ids.owner, [
      { role: "OWNER", branchId: null },
    ]);
    const paidThen = async (employeeProfileId: string, amount: string) => {
      const advance = await service.record(
        owner,
        { branchId: ids.a, employeeProfileId, amount },
        then,
      );
      return service.pay(
        owner,
        advance.id,
        { method: "BANK_TRANSFER", reference: `TRX-${amount}` },
        then,
      );
    };
    const taken = await paidThen(ids.reception, "300");
    await paidThen(ids.trainer, "200");
    const users = new Map(
      (
        await prisma.employeeProfile.findMany({
          select: { id: true, userId: true },
        })
      ).map((one) => [one.id, one.userId as string]),
    );
    const trainerUser = users.get(ids.trainer) as string;

    const payroll = await calculate(tok.manager, last);
    expect(
      slipOf(payroll, users.get(ids.reception) as string).advance,
    ).toMatchObject({ amount: "300.00" });
    await as(tok.manager)
      .post(
        `/hr/payroll/periods/${payroll.id}/lines/${slipOf(payroll, trainerUser).advance?.id}/remove`,
        { reason: "يؤجل شهراً" },
      )
      .expect(200);
    await as(tok.accountant)
      .post(`/hr/payroll/periods/${payroll.id}/review`)
      .expect(200);
    await as(tok.owner)
      .post(`/hr/payroll/periods/${payroll.id}/approve`)
      .expect(200);
    // The whole pay is the expense: 2700 + 3000 left to pay, and 300 paid early.
    expect(await entry("PAYROLL_ACCRUAL", payroll.id)).toEqual([
      { account: "1110", debit: "0.00", credit: "300.00" },
      { account: "2100", debit: "0.00", credit: "5700.00" },
      { account: "5100", debit: "6000.00", credit: "0.00" },
    ]);

    // Frozen with its month.
    await as(tok.owner)
      .post(`/advances/${taken.id}/return`, {
        method: "BANK_TRANSFER",
        reason: "بعد الاعتماد",
      })
      .expect(409);
    await expect(
      prisma.salaryAdvance.update({
        where: { id: taken.id },
        data: { amount: "1" },
      }),
    ).rejects.toThrow();
    expect(
      (await list(`&month=${last}&q=${encodeURIComponent("الاستقبال")}`))
        .items[0]?.payslip,
    ).toEqual({ month: last, approved: true });

    // This month's 100 and last month's postponed 200.
    expect(
      slipOf(await calculate(tok.owner, month), trainerUser).advance,
    ).toMatchObject({ amount: "300.00" });
  });
});
