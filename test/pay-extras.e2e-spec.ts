import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { resolveStaffContext } from "../src/auth/staff-scope";
import { localMidnightUtc, toDbDate, todayIn } from "../src/common/dates";
import { AllowancesService } from "../src/pay-extras/allowances.service";
import type {
  AllowanceResponse,
  AllowancesResponse,
  MyPayExtrasResponse,
  OvertimeMonthResponse,
  OvertimeResponse,
} from "../src/pay-extras/pay-extras.response";
import type { PrismaService } from "../src/prisma/prisma.service";
import { shiftMonth } from "../src/targets/targets.rules";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// PAY-EXTRAS-01: the time after a shift is counted by the attendance and paid once a manager approves it; a fixed allowance
// is written by one person, approved by another, and joins every payslip. Both are lines of the month's payroll.
describe("fixed allowances and approved overtime (e2e)", () => {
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
    manager: "",
    receptionUser: "",
    trainerUser: "",
    reception: "",
    trainer: "",
    period: "",
  };
  /** The overtime of each day, by the shift it follows. */
  const shifts = { long: "", late: "", trainer: "" };
  let timezone = "";
  let month = "";
  let last = "";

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
      post: (url: string, body: object = {}) => send("post", url).send(body),
    };
  };
  const settings = (token: string, body: object) =>
    as(token).put("/overtime/settings", { branchId: ids.a, ...body });
  const overtime = async (
    of = last,
    token = tok.manager,
  ): Promise<OvertimeMonthResponse> =>
    (await as(token).get(`/overtime?branchId=${ids.a}&month=${of}`).expect(200))
      .body;
  const day = async (shiftId: string): Promise<OvertimeResponse> => {
    const found = (await overtime()).items.find(
      (one) => one.shiftId === shiftId,
    );
    if (!found) throw new Error("no overtime for this shift");
    return found;
  };
  const decide = (
    token: string,
    shiftId: string,
    step: "approve" | "reject",
    body: object = {},
  ) => as(token).post(`/overtime/shifts/${shiftId}/${step}`, body);
  const undo = async (token: string, shiftId: string) =>
    as(token).post(`/overtime/${(await day(shiftId)).id}/undo`);
  const allowances = async (): Promise<AllowancesResponse> =>
    (await as(tok.manager).get(`/allowances?branchId=${ids.a}`).expect(200))
      .body;
  const bell = async (token: string) =>
    (
      (await as(token).get("/notifications").expect(200)).body.items as {
        kind: string;
        count?: number;
      }[]
    ).filter((item) => /^(overtime|allowances)\./.test(item.kind));
  type Payroll = {
    id: string;
    slips: {
      id: string;
      employeeUserId: string;
      net: string;
      lines: {
        id: string;
        kind: string;
        label: string;
        amount: string;
        waived: boolean;
      }[];
    }[];
  };
  const calculate = async (of: string): Promise<Payroll> =>
    (
      await as(tok.manager)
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
    const line = (kind: string) => slip.lines.find((one) => one.kind === kind);
    return {
      net: slip.net,
      overtime: line("OVERTIME"),
      allowance: line("ALLOWANCE"),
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

  // A shift from 10:00 to 18:00 that the person came to, and left `minutes` after its end.
  async function worked(
    employeeProfileId: string,
    date: string,
    minutes: number,
    overtimeAllowed = true,
  ): Promise<string> {
    const at = (minute: number) =>
      new Date(localMidnightUtc(date, timezone).getTime() + minute * 60_000);
    const shift = await prisma.employeeShift.create({
      data: {
        employeeProfileId,
        branchId: ids.a,
        workDate: toDbDate(date),
        name: "صباحية",
        color: "#6366f1",
        startsAt: at(600),
        endsAt: at(1080),
        overtimeAllowed,
      },
    });
    await prisma.employeeAttendanceEvent.createMany({
      data: [
        { type: "IN" as const, occurredAt: at(600) },
        { type: "OUT" as const, occurredAt: at(1080 + minutes) },
      ].map((event) => ({
        ...event,
        employeeProfileId,
        branchId: ids.a,
        source: "MANUAL" as const,
      })),
    });
    return shift.id;
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, "+249978000001", [
      { role: "OWNER" },
    ]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    const branch = async (code: string, name: string) =>
      (await as(tok.owner).post("/branches", { code, name }).expect(201)).body
        .id as string;
    ids.a = await branch("PXA", "فرع أ");
    ids.b = await branch("PXB", "فرع ب");
    const staff = (
      number: string,
      role: "BRANCH_MANAGER" | "RECEPTIONIST" | "ACCOUNTANT" | "TRAINER",
    ) => staffWithToken(app, prisma, number, [{ role, branchId: ids.a }]);
    const manager = await staff("+249978000002", "BRANCH_MANAGER");
    tok.manager = manager.token;
    ids.manager = manager.userId;
    tok.accountant = (await staff("+249978000003", "ACCOUNTANT")).token;
    const reception = await staff("+249978000004", "RECEPTIONIST");
    tok.reception = reception.token;
    ids.receptionUser = reception.userId;
    const trainer = await staff("+249978000005", "TRAINER");
    tok.trainer = trainer.token;
    ids.trainerUser = trainer.userId;
    ids.reception = await employ(reception.userId, "موظفة الاستقبال", "PX-1");
    ids.trainer = await employ(trainer.userId, "المدرب", "PX-2");
    for (const [role, permission] of [
      ["BRANCH_MANAGER", "hr.payroll.calculate"],
      ["BRANCH_MANAGER", "hr.payroll.read"],
      ["ACCOUNTANT", "hr.payroll.read"],
      ["ACCOUNTANT", "hr.payroll.review"],
      ["TRAINER", "overtime.approve"],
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
    timezone = (
      await prisma.branch.findUniqueOrThrow({
        where: { id: ids.a },
        select: { timezone: true },
      })
    ).timezone;
    month = todayIn(timezone).slice(0, 7);
    last = shiftMonth(month, -1);

    shifts.long = await worked(ids.reception, `${last}-10`, 120);
    await worked(ids.reception, `${last}-11`, 20);
    await worked(ids.reception, `${last}-12`, 120, false);
    shifts.late = await worked(ids.reception, `${last}-13`, 60);
    shifts.trainer = await worked(ids.trainer, `${last}-10`, 60);
  });

  afterAll(async () => {
    await app.close();
  });

  it("counts nothing until the owner switches it on, and only the owner does", async () => {
    expect(await overtime()).toMatchObject({
      enabled: false,
      items: [],
      waiting: { count: 0, minutes: 0 },
    });
    await decide(tok.manager, shifts.long, "approve").expect(409);
    await settings(tok.manager, { overtimeEnabled: true }).expect(403);
    await as(tok.manager)
      .get(`/overtime/settings?branchId=${ids.a}`)
      .expect(403);
    await settings(tok.owner, { dayPercent: "301" }).expect(400);
    await settings(tok.owner, { hoursPerDay: "0" }).expect(400);
    await settings(tok.owner, { nightFromMinute: 1440 }).expect(400);
    const saved = (
      await settings(tok.owner, {
        overtimeEnabled: true,
        allowancesEnabled: true,
      }).expect(200)
    ).body;
    expect(saved).toMatchObject({
      overtimeEnabled: true,
      allowancesEnabled: true,
      dayPercent: "35",
      nightPercent: "70",
      nightFromMinute: 1140,
      nightUntilMinute: 420,
      minMinutes: 30,
      hoursPerDay: "8",
      withAllowances: true,
      currency: "SDG",
      templatesWithOvertime: 0,
    });
    // The other branch stays as it was.
    expect(
      (
        await as(tok.owner)
          .get(`/overtime/settings?branchId=${ids.b}`)
          .expect(200)
      ).body,
    ).toMatchObject({ overtimeEnabled: false, allowancesEnabled: false });
  });

  it("reads the time after a shift from the attendance, when the shift allows it and it is long enough", async () => {
    await as(tok.reception).get(`/overtime?branchId=${ids.a}`).expect(403);
    await as(tok.manager).get(`/overtime?branchId=${ids.b}`).expect(403);
    const all = await overtime();
    expect(all.items.map((one) => one.shiftId).sort()).toEqual(
      [shifts.long, shifts.late, shifts.trainer].sort(),
    );
    expect(all.waiting).toEqual({ count: 3, minutes: 240 });
    // An hour before 19:00 and an hour after it.
    expect(await day(shifts.long)).toMatchObject({
      id: null,
      state: "WAITING",
      minutes: 120,
      dayMinutes: 60,
      nightMinutes: 60,
      workDate: `${last}-10`,
      amount: null,
      actions: { decide: true, undo: false },
    });
    expect((await overtime(month)).waitingBefore).toBe(3);

    const own = (
      await as(tok.reception).get(`/overtime/me?month=${last}`).expect(200)
    ).body as MyPayExtrasResponse;
    expect(own).toMatchObject({
      overtimeEnabled: true,
      waitingMinutes: 180,
      approvedMinutes: 0,
      allowances: [],
    });
    expect(own.overtime.every((one) => !one.actions.decide)).toBe(true);

    const center = (
      await as(tok.manager)
        .get("/approvals?status=PENDING&type=OVERTIME")
        .expect(200)
    ).body.items as { id: string }[];
    expect(center).toHaveLength(3);
    expect(center).toContainEqual(
      expect.objectContaining({
        id: shifts.long,
        link: { kind: "overtime" },
        detail: `${last}-10 · 2:00`,
        actions: { approve: true, reject: true, withdraw: false },
      }),
    );
    expect(await bell(tok.manager)).toEqual([
      expect.objectContaining({ kind: "overtime.waiting", count: 3 }),
    ]);
  });

  it("is decided by somebody else, in whole or in part, once, and can be taken back", async () => {
    await decide(tok.reception, shifts.long, "approve").expect(403);
    // Also a holder of the approval does not decide their own.
    await decide(tok.trainer, shifts.trainer, "approve").expect(403);
    await decide(tok.manager, shifts.long, "approve", { minutes: 121 }).expect(
      400,
    );
    await decide(tok.manager, shifts.long, "reject").expect(400);

    expect(
      (await decide(tok.manager, shifts.long, "approve").expect(200)).body,
    ).toMatchObject({
      state: "APPROVED",
      approvedMinutes: 120,
      payslip: null,
      changed: false,
    });
    await decide(tok.manager, shifts.long, "approve").expect(409);
    await decide(tok.manager, shifts.long, "reject", {
      note: "قرار ثان",
    }).expect(409);

    expect(
      (
        await decide(tok.manager, shifts.trainer, "reject", {
          note: "لم يُطلب منه",
        }).expect(200)
      ).body,
    ).toMatchObject({
      state: "REJECTED",
      approvedMinutes: 0,
      note: "لم يُطلب منه",
    });
    expect((await undo(tok.manager, shifts.trainer)).status).toBe(200);
    expect(
      (
        await decide(tok.manager, shifts.trainer, "approve", {
          minutes: 30,
        }).expect(200)
      ).body,
    ).toMatchObject({ minutes: 60, approvedMinutes: 30, dayMinutes: 30 });

    expect(await overtime()).toMatchObject({
      waiting: { count: 1, minutes: 60 },
      approved: { count: 2, minutes: 150 },
      rejected: { count: 0 },
    });
    expect(await bell(tok.reception)).toEqual([
      expect.objectContaining({ kind: "overtime.decided", count: 1 }),
    ]);
  });

  it("takes an allowance from one person and an approval from another", async () => {
    const body = {
      branchId: ids.a,
      employeeProfileId: ids.reception,
      name: "بدل سكن",
      amount: "200",
      startsMonth: month,
    };
    await as(tok.reception).get(`/allowances?branchId=${ids.a}`).expect(403);
    await as(tok.reception).post("/allowances", body).expect(403);
    await as(tok.manager)
      .post("/allowances", { ...body, startsMonth: last })
      .expect(400);
    await as(tok.manager)
      .post("/allowances", { ...body, endsMonth: last })
      .expect(400);
    await as(tok.manager)
      .post("/allowances", { ...body, amount: "0" })
      .expect(400);
    expect(
      (
        await as(tok.manager)
          .get(`/allowances/people?branchId=${ids.a}`)
          .expect(200)
      ).body,
    ).toHaveLength(2);

    const written = (
      await as(tok.manager).post("/allowances", body).expect(201)
    ).body as AllowanceResponse;
    expect(written).toMatchObject({
      status: "PENDING",
      state: "WAITING",
      amount: "200.00",
      endsMonth: null,
      actions: { approve: false, withdraw: true, stop: false },
    });
    await as(tok.manager).post(`/allowances/${written.id}/approve`).expect(403);
    expect(await bell(tok.owner)).toContainEqual(
      expect.objectContaining({ kind: "allowances.waiting", count: 1 }),
    );
    await as(tok.owner)
      .post(`/allowances/${written.id}/reject`, {})
      .expect(400);
    await as(tok.manager)
      .post(`/allowances/${written.id}/withdraw`)
      .expect(200);

    // Whoever may approve still needs somebody else for what they wrote.
    const own = (await as(tok.owner).post("/allowances", body).expect(201))
      .body as AllowanceResponse;
    await as(tok.owner).post(`/allowances/${own.id}/approve`).expect(403);
    await as(tok.owner)
      .post(`/allowances/${own.id}/reject`, { note: "كُتب للتجربة" })
      .expect(200);
    expect((await allowances()).monthTotal).toBe("0.00");
  });

  it("puts both on the payslip as lines, and asks for a new calculation when they change", async () => {
    // Written last month, when it could still start then.
    const then = new Date(`${last}-05T10:00:00Z`);
    const manager = resolveStaffContext(ids.manager, [
      { role: "BRANCH_MANAGER", branchId: ids.a },
    ]);
    const approved = async (
      employeeProfileId: string,
      name: string,
      amount: string,
    ): Promise<string> => {
      const { id } = await app.get(AllowancesService).record(
        manager,
        {
          branchId: ids.a,
          employeeProfileId,
          name,
          amount,
          startsMonth: last,
        },
        then,
      );
      await as(tok.owner).post(`/allowances/${id}/approve`).expect(200);
      return id;
    };
    const transport = await approved(ids.reception, "بدل مواصلات", "300");
    expect(await allowances()).toMatchObject({
      monthTotal: "300.00",
      waiting: 0,
    });

    const first = await calculate(last);
    ids.period = first.id;
    const reception = slipOf(first, ids.receptionUser);
    expect(reception.allowance).toMatchObject({
      label: "بدل مواصلات",
      amount: "300.00",
    });
    // (3000 + 300) / 30 / 8 = 13.75 an hour: one by day at 135%, one by night at 170%.
    expect(reception.overtime).toMatchObject({ amount: "41.94" });
    expect(reception.net).toBe("3341.94");
    // 3000 / 30 / 8 = 12.50 an hour: half of one by day.
    expect(slipOf(first, ids.trainerUser)).toMatchObject({
      net: "3008.44",
      overtime: { amount: "8.44" },
    });
    expect(await day(shifts.long)).toMatchObject({
      amount: "41.94",
      payslip: { month: last, approved: false },
    });

    const review = () =>
      as(tok.accountant).post(`/hr/payroll/periods/${ids.period}/review`);
    expect((await undo(tok.manager, shifts.trainer)).status).toBe(200);
    await decide(tok.manager, shifts.trainer, "approve").expect(200);
    expect((await review().expect(409)).body.message).toMatch(
      /overtime .* calculate it again/,
    );
    expect(slipOf(await calculate(last), ids.trainerUser).net).toBe("3016.88");

    await approved(ids.trainer, "بدل هاتف", "100");
    expect((await review().expect(409)).body.message).toMatch(
      /allowances .* calculate it again/,
    );
    // The allowance counts in the pay of an hour: 3100 / 30 / 8.
    expect(slipOf(await calculate(last), ids.trainerUser)).toMatchObject({
      net: "3117.44",
      overtime: { amount: "17.44" },
    });

    // Its last month is the one being paid, so this month's payslip has none.
    expect(
      (
        await as(tok.owner)
          .post(`/allowances/${transport}/stop`, { lastMonth: last })
          .expect(200)
      ).body,
    ).toMatchObject({ state: "ENDED", endsMonth: last });
    await review().expect(200);
    expect((await undo(tok.manager, shifts.long)).status).toBe(409);
  });

  it("keeps what an approved month paid, and pays what is approved late with the next month", async () => {
    await as(tok.owner)
      .post(`/hr/payroll/periods/${ids.period}/approve`)
      .expect(200);
    const accrual = await prisma.journalEntry.findFirstOrThrow({
      where: { sourceType: "PAYROLL_ACCRUAL", sourceId: ids.period },
      select: { lines: true },
    });
    expect(
      accrual.lines
        .map((line) => [
          line.accountCode,
          line.debit.toFixed(2),
          line.credit.toFixed(2),
        ])
        .sort(),
    ).toEqual([
      ["2100", "0.00", "6459.38"],
      ["5100", "6459.38", "0.00"],
    ]);
    expect((await undo(tok.manager, shifts.long)).status).toBe(409);
    await expect(
      prisma.overtimeApproval.updateMany({
        where: { shiftId: shifts.long },
        data: { dayMinutes: 1 },
      }),
    ).rejects.toThrow();

    await decide(tok.manager, shifts.late, "approve").expect(200);
    const next = slipOf(await calculate(month), ids.receptionUser);
    expect(next.overtime).toMatchObject({ amount: "16.88" });
    expect(next.allowance).toBeUndefined();
    expect(await day(shifts.late)).toMatchObject({
      payslip: { month, approved: false },
    });
  });

  it("leaves overtime off a payslip without paying it, and pays what was approved after a switch off", async () => {
    await settings(tok.owner, {
      overtimeEnabled: false,
      allowancesEnabled: false,
    }).expect(200);
    const payroll = await calculate(month);
    // The trainer's allowance goes on, but the branch no longer pays any.
    expect(slipOf(payroll, ids.trainerUser).allowance).toBeUndefined();
    const line = slipOf(payroll, ids.receptionUser).overtime;
    expect(line).toMatchObject({ amount: "16.88", waived: false });
    await as(tok.manager)
      .post(`/hr/payroll/periods/${payroll.id}/lines/${line?.id}/remove`, {
        reason: "يُراجع مع الموظفة",
      })
      .expect(200);
    const after = slipOf(await calculate(month), ids.receptionUser);
    expect(after.overtime).toMatchObject({ waived: true });
    expect(after.net).toBe("3000.00");
  });
});
