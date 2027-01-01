import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { toDbDate, todayIn } from "../src/common/dates";
import {
  ownTrainerTargetSource,
  trainersBehindSource,
  trainerTargetsNotSetSource,
} from "../src/notifications/sources/trainer-targets";
import type { NotificationSource } from "../src/notifications/sources/types";
import type { PrismaService } from "../src/prisma/prisma.service";
import { monthSpan, shiftMonth } from "../src/targets/targets.rules";
import type {
  TrainerTargetHistoryResponse,
  TrainerTargetRow,
  TrainerTargetsResponse,
} from "../src/trainer-targets/trainer-targets.response";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// TRN-TARGETS-01: a month's target for each trainer, counted from the recorded sessions and renewals, whose bonus reaches
// the payslip once, after the month is over, and is frozen with it.
describe("trainers' targets (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok = {
    owner: "",
    manager: "",
    accountant: "",
    reception: "",
    trainer: "",
    coach: "",
  };
  const ids = {
    a: "",
    b: "",
    owner: "",
    reception: "",
    trainer: "",
    coach: "",
    plan: "",
    member: "",
    sub: "",
    session: "",
    period: "",
  };
  let timezone = "";
  let month = "";
  let last = "";
  let key = 0;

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
  const page = async (
    token: string,
    of = month,
  ): Promise<TrainerTargetsResponse> =>
    (
      await as(token)
        .get(`/trainer-targets?branchId=${ids.a}&month=${of}`)
        .expect(200)
    ).body;
  const write = (token: string, targets: object[], of = month) =>
    as(token).put("/trainer-targets", {
      branchId: ids.a,
      month: of,
      targets,
    });
  const copy = (of: string) =>
    as(tok.owner).post("/trainer-targets/copy", { branchId: ids.a, month: of });
  const rowOf = (
    found: TrainerTargetsResponse,
    trainerId: string,
  ): TrainerTargetRow => {
    const row = found.trainers.find((one) => one.trainer.id === trainerId);
    if (!row) throw new Error("not on the page");
    return row;
  };
  const sell = async (): Promise<string> =>
    (
      await as(tok.owner)
        .post("/subscriptions", {
          memberId: ids.member,
          planId: ids.plan,
          branchId: ids.a,
        })
        .expect(201)
    ).body.id as string;
  const session = (
    sourceReference: string,
    sourceType = "TRAINING_COMPLETED",
    date?: string,
  ) =>
    prisma.trainerSessionConsumption.create({
      data: {
        subscriptionId: ids.sub,
        branchId: ids.a,
        idempotencyKey: `trainer-target-${(key += 1)}`,
        sourceType,
        sourceReference,
        ...(date ? { createdAt: new Date(`${date}T12:00:00Z`) } : {}),
      },
    });
  const calculate = async (of: string) =>
    (
      await as(tok.manager)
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
        lines: {
          id: string;
          kind: string;
          auto: boolean;
          amount: string;
          waived: boolean;
        }[];
      }[];
    };
  const slipIn = (found: Awaited<ReturnType<typeof calculate>>) => {
    const slip = found.slips.find((one) => one.employeeUserId === ids.trainer);
    return {
      net: slip?.net,
      bonus: slip?.lines.find((line) => line.auto && line.kind === "BONUS"),
    };
  };
  const review = () =>
    as(tok.accountant).post(`/hr/payroll/periods/${ids.period}/review`);
  const bell = (source: NotificationSource, readerId: string, date: string) =>
    source.collect({
      prisma,
      now: new Date(`${date}T12:00:00Z`),
      readerId,
      branches: [{ id: ids.a, name: "فرع أ", timezone }],
      truncation: { value: false },
      limits: { endedLookbackDays: 3, whatsappFailedHours: 24 },
    });

  async function employ(userId: string): Promise<void> {
    const startsOn = toDbDate("2020-01-01");
    const profile = await prisma.employeeProfile.create({
      data: { fullName: "المدرب", userId },
    });
    const period = await prisma.employmentPeriod.create({
      data: { employeeProfileId: profile.id, startsOn },
    });
    await prisma.employmentPlacement.create({
      data: {
        employmentPeriodId: period.id,
        employeeProfileId: profile.id,
        branchId: ids.a,
        title: "مدرب",
        isPrimary: true,
        startsOn,
      },
    });
    const contract = await prisma.employeeContract.create({
      data: {
        employeeProfileId: profile.id,
        employmentPeriodId: period.id,
        contractNumber: "TT-1",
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
    const owner = await staffWithToken(app, prisma, "+249979000001", [
      { role: "OWNER" },
    ]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    const branch = async (code: string, name: string) =>
      (await as(tok.owner).post("/branches", { code, name }).expect(201)).body
        .id as string;
    ids.a = await branch("TTA", "فرع أ");
    ids.b = await branch("TTB", "فرع ب");
    const staff = (
      number: string,
      role: "BRANCH_MANAGER" | "RECEPTIONIST" | "ACCOUNTANT" | "TRAINER",
    ) => staffWithToken(app, prisma, number, [{ role, branchId: ids.a }]);
    tok.manager = (await staff("+249979000002", "BRANCH_MANAGER")).token;
    tok.accountant = (await staff("+249979000003", "ACCOUNTANT")).token;
    const reception = await staff("+249979000004", "RECEPTIONIST");
    tok.reception = reception.token;
    ids.reception = reception.userId;
    const trainer = await staff("+249979000005", "TRAINER");
    tok.trainer = trainer.token;
    ids.trainer = trainer.userId;
    const coach = await staff("+249979000006", "TRAINER");
    tok.coach = coach.token;
    ids.coach = coach.userId;
    await employ(ids.trainer);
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
    ids.member = (
      await as(tok.owner)
        .post("/members", {
          fullName: "عضو المدرب",
          phone: "+249913000001",
          homeBranchId: ids.a,
        })
        .expect(201)
    ).body.id;
    // A subscription with the trainer that ended in the middle of last month.
    ids.sub = await sell();
    await prisma.subscription.update({
      where: { id: ids.sub },
      data: {
        trainerId: ids.trainer,
        startDate: toDbDate(`${last}-01`),
        endDate: toDbDate(`${last}-15`),
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it("shows nothing before the first target, and only to who may look", async () => {
    const empty = await page(tok.owner);
    expect(empty).toMatchObject({
      mine: null,
      ranking: [],
      can: { manage: true, copy: false, seeAll: true, seeBonuses: true },
    });
    expect(empty.trainers.map((row) => row.trainer.id).sort()).toEqual(
      [ids.trainer, ids.coach].sort(),
    );
    expect(empty.trainers.every((row) => row.target === null)).toBe(true);
    await as(tok.reception)
      .get(`/trainer-targets?branchId=${ids.a}`)
      .expect(403);
    await as(tok.manager).get(`/trainer-targets?branchId=${ids.b}`).expect(403);
  });

  it("takes targets from the owner only, for trainers of the branch, in months that are not over", async () => {
    const one = { trainerId: ids.trainer, sessions: 10 };
    await write(tok.manager, [one]).expect(403);
    await write(tok.trainer, [one]).expect(403);
    await write(tok.owner, [one], last).expect(400);
    await write(tok.owner, [one], shiftMonth(month, 13)).expect(400);
    await write(tok.owner, [{ trainerId: ids.owner, sessions: 1 }]).expect(403);
    await write(tok.owner, [{ trainerId: ids.reception, sessions: 1 }]).expect(
      400,
    );
    for (const wrong of [
      { sessions: 0 },
      { sessions: 2001 },
      { sessions: 1.5 },
      { renewalPercent: 101 },
      { bonus: "0" },
      { bonus: "-5" },
    ])
      await write(tok.owner, [{ ...one, ...wrong }]).expect(400);
    expect(await prisma.trainerTarget.count()).toBe(0);

    const saved: TrainerTargetsResponse = (
      await write(tok.owner, [
        {
          ...one,
          renewalPercent: 50,
          bonus: "500",
          note: "  ركّز على التجديد ",
        },
        { trainerId: ids.coach, sessions: 1 },
      ]).expect(200)
    ).body;
    expect(rowOf(saved, ids.trainer).target).toMatchObject({
      sessions: 10,
      renewalPercent: 50,
      bonus: "500.00",
      currency: "SDG",
      note: "ركّز على التجديد",
    });
    // Saved as it was: nothing new is logged.
    const logged = () =>
      prisma.auditLog.count({ where: { action: "TRAINER_TARGET_SET" } });
    expect(await logged()).toBe(2);
    await write(tok.owner, [{ ...one, bonus: "500.00" }]).expect(200);
    expect(await logged()).toBe(2);
  });

  it("counts the sessions of the month without the ones taken back", async () => {
    await session(ids.trainer);
    const undone = await session(ids.trainer);
    await session(undone.id, "REVERSAL");
    await session(ids.coach);
    const all = await page(tok.owner);
    expect(rowOf(all, ids.trainer)).toMatchObject({
      done: { sessions: 1, ended: 0, renewed: 0, renewalShare: null },
      progress: { percent: 10, remaining: 9, renewalReached: null },
      bonus: { state: "RUNNING", noEmployeeFile: false },
    });
    expect(rowOf(all, ids.coach)).toMatchObject({
      progress: { status: "REACHED", percent: 100 },
      bonus: null,
    });
    expect(all.ranking.map((one) => [one.rank, one.trainer.id])).toEqual([
      [1, ids.coach],
      [2, ids.trainer],
    ]);
  });

  it("shows a trainer their own target and bonus, and a manager everybody's without the bonuses", async () => {
    const mine = await page(tok.trainer);
    expect(mine).toMatchObject({
      trainers: [],
      ranking: [],
      can: { manage: false, copy: false, seeAll: false, seeBonuses: false },
    });
    expect(mine.mine).toMatchObject({
      target: { bonus: "500.00" },
      bonus: { state: "RUNNING" },
    });
    await as(tok.trainer)
      .get(`/trainer-targets/history?branchId=${ids.a}&trainerId=${ids.coach}`)
      .expect(403);

    const manager = await page(tok.manager);
    expect(manager.can).toMatchObject({ seeAll: true, seeBonuses: false });
    expect(rowOf(manager, ids.trainer)).toMatchObject({
      target: { sessions: 10, bonus: null },
      bonus: null,
    });

    // The owner can let trainers see where they stand.
    await as(tok.owner)
      .put("/screen-layouts/trainerTargets", {
        columns: { rankingForTrainers: "SHOWN" },
      })
      .expect(200);
    const shown = await page(tok.trainer);
    expect(shown.trainers).toEqual([]);
    expect(shown.ranking.map((one) => one.trainer.id)).toEqual([
      ids.coach,
      ids.trainer,
    ]);
    expect(JSON.stringify(shown.ranking)).not.toContain("bonus");
  });

  it("keeps what is written in a field that the settings hide", async () => {
    const layout = (bonus: string) =>
      as(tok.owner)
        .put("/screen-layouts/trainerTargets", { fields: { bonus } })
        .expect(200);
    await layout("HIDDEN");
    await write(tok.owner, [
      { trainerId: ids.trainer, sessions: 10, bonus: "900" },
    ]).expect(200);
    expect(rowOf(await page(tok.owner), ids.trainer).target?.bonus).toBe(
      "500.00",
    );
    await layout("OPTIONAL");
  });

  it("tells a trainer in the last days, managers how many are behind, and the owner of a month without targets", async () => {
    const end = monthSpan(month).to;
    expect(await bell(ownTrainerTargetSource, ids.trainer, end)).toMatchObject([
      { kind: "targets.trainer_behind", percent: 10, daysLeft: 1 },
    ]);
    expect(
      await bell(ownTrainerTargetSource, ids.trainer, `${month}-02`),
    ).toEqual([]);
    expect(await bell(ownTrainerTargetSource, ids.coach, end)).toMatchObject([
      { kind: "targets.trainer_reached", percent: 100 },
    ]);
    const behind = await bell(trainersBehindSource, ids.owner, end);
    expect(behind).toMatchObject([
      { kind: "targets.trainers_behind", count: 1, daysLeft: 1 },
    ]);
    // Somebody's own is not counted twice.
    expect(await bell(trainersBehindSource, ids.trainer, end)).toEqual([]);
    const next = shiftMonth(month, 1);
    expect(
      await bell(trainerTargetsNotSetSource, ids.owner, `${next}-02`),
    ).toMatchObject([{ kind: "targets.trainers_not_set" }]);
    expect(
      await bell(trainerTargetsNotSetSource, ids.owner, `${next}-11`),
    ).toEqual([]);
    expect(JSON.stringify(behind)).not.toContain("bonus");
  });

  it("copies the month before for whoever has none, and takes a target off", async () => {
    const next = shiftMonth(month, 1);
    expect((await copy(next).expect(200)).body).toEqual({
      copied: 2,
      skipped: 0,
    });
    expect((await copy(next).expect(200)).body).toEqual({
      copied: 0,
      skipped: 2,
    });
    await copy(shiftMonth(month, 4)).expect(400);
    const ahead = await page(tok.owner, next);
    expect(rowOf(ahead, ids.trainer)).toMatchObject({
      target: { sessions: 10, renewalPercent: 50, bonus: "500.00" },
      progress: { status: "NOT_STARTED" },
    });
    await write(
      tok.owner,
      [{ trainerId: ids.trainer, sessions: null }],
      next,
    ).expect(200);
    expect(rowOf(await page(tok.owner, next), ids.trainer).target).toBeNull();
    expect(
      await prisma.auditLog.count({
        where: { action: "TRAINER_TARGET_REMOVED" },
      }),
    ).toBe(1);
  });

  it("puts a bonus on the payslip once the month is over and every part is reached", async () => {
    const target = (
      trainerId: string,
      sessions: number,
      renewalPercent: number | null,
      bonus: string,
    ) =>
      prisma.trainerTarget.create({
        data: {
          branchId: ids.a,
          trainerId,
          month: toDbDate(`${last}-01`),
          sessions,
          renewalPercent,
          bonus,
          currency: "SDG",
          createdById: ids.owner,
          updatedById: ids.owner,
        },
      });
    await target(ids.trainer, 2, 50, "500.00");
    await target(ids.coach, 1, null, "300.00");
    await session(ids.trainer, "TRAINING_COMPLETED", `${last}-10`);
    ids.session = (
      await session(ids.trainer, "TRAINING_COMPLETED", `${last}-11`)
    ).id;
    await session(ids.coach, "TRAINING_COMPLETED", `${last}-12`);

    // The sessions are there, but the member whose subscription ended has not renewed.
    const first = await calculate(last);
    ids.period = first.id;
    expect(slipIn(first)).toEqual({ net: "3000.00", bonus: undefined });
    const before = await page(tok.owner, last);
    expect(before.can.manage).toBe(false);
    expect(rowOf(before, ids.trainer)).toMatchObject({
      done: { sessions: 2, ended: 1, renewed: 0, renewalShare: 0 },
      progress: { status: "MISSED", percent: 0, renewalReached: false },
      bonus: { state: "MISSED" },
    });
    // Reached, with nobody to pay: payroll knows people by their employee file.
    expect(rowOf(before, ids.coach).bonus).toEqual({
      state: "WAITING",
      noEmployeeFile: true,
    });

    await sell();
    expect((await review().expect(409)).body.message).toMatch(
      /trainer bonuses .* calculate it again/,
    );
    const second = slipIn(await calculate(last));
    expect(second).toMatchObject({
      net: "3500.00",
      bonus: { amount: "500.00", waived: false },
    });
    expect(rowOf(await page(tok.owner, last), ids.trainer).bonus?.state).toBe(
      "DRAFT",
    );

    // Calculating again neither doubles it nor brings back one that was left out.
    await as(tok.manager)
      .post(
        `/hr/payroll/periods/${ids.period}/lines/${second.bonus?.id}/remove`,
        {
          reason: "اتفاق مع المدرب",
        },
      )
      .expect(200);
    expect(slipIn(await calculate(last))).toMatchObject({
      net: "3000.00",
      bonus: { waived: true },
    });
    expect((await page(tok.trainer, last)).mine?.bonus?.state).toBe("LEFT_OUT");
    await prisma.payrollSlipLine.updateMany({
      where: { kind: "BONUS", auto: true },
      data: { waived: false, waiveReason: null },
    });
    expect(slipIn(await calculate(last)).net).toBe("3500.00");
    expect(await prisma.trainerTargetBonus.count()).toBe(1);
  });

  it("freezes what an approved month paid, and pays no target twice", async () => {
    await review().expect(200);
    await as(tok.owner)
      .post(`/hr/payroll/periods/${ids.period}/approve`)
      .expect(200);
    await expect(
      prisma.trainerTargetBonus.updateMany({ data: { amount: "1.00" } }),
    ).rejects.toThrow();
    await expect(prisma.trainerTargetBonus.deleteMany()).rejects.toThrow();

    // A session taken back later leaves the paid month as it was.
    await session(ids.session, "REVERSAL");
    expect(rowOf(await page(tok.owner, last), ids.trainer)).toMatchObject({
      done: { sessions: 2, ended: 1, renewed: 1 },
      progress: { status: "REACHED" },
      bonus: { state: "APPROVED" },
    });
    const history: TrainerTargetHistoryResponse = (
      await as(tok.trainer)
        .get(`/trainer-targets/history?branchId=${ids.a}&months=3`)
        .expect(200)
    ).body;
    expect(history.months.map((one) => one.month)).toEqual([
      shiftMonth(month, -2),
      last,
      month,
    ]);
    expect(history.months[1]).toMatchObject({
      target: 2,
      renewalPercent: 50,
      sessions: 2,
      renewalShare: 100,
      status: "REACHED",
    });

    // This month is not over, so its payslip holds no bonus, and last month's is not paid again.
    expect(slipIn(await calculate(month)).bonus).toBeUndefined();
    expect(await prisma.trainerTargetBonus.count()).toBe(1);
  });
});
