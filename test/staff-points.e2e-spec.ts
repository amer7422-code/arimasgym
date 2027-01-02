import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { toDbDate, todayIn } from "../src/common/dates";
import type {
  PointRulesResponse,
  PointsHistoryResponse,
  PointsMonthResponse,
} from "../src/hr/points/points.response";
import type { PrismaService } from "../src/prisma/prisma.service";
import { shiftMonth } from "../src/targets/targets.rules";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// POINTS-01: points and badges for the staff. Tests run in order and share state.
describe("staff points (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok = { owner: "", manager: "", managerB: "", coach: "", kiosk: "" };
  const ids = {
    a: "",
    b: "",
    managerUser: "",
    coachUser: "",
    manager: "",
    coach: "",
  };
  let month = "";
  let today = "";
  let before = "";
  const VALUES = { onTimeDay: 2, task: 3, target: 30, review: 25 };

  const as = (token: string) => {
    const send = (method: "get" | "put" | "post", url: string) => {
      const server = request(app.getHttpServer());
      return server[method](url)
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", idem());
    };
    return {
      get: (url: string) => send("get", url),
      put: (url: string, body: object) => send("put", url).send(body),
      post: (url: string, body: object = {}) => send("post", url).send(body),
    };
  };
  const read = async (
    token: string,
    of = month,
  ): Promise<PointsMonthResponse> =>
    (
      await as(token)
        .get(`/hr/points?branchId=${ids.a}&month=${of}`)
        .expect(200)
    ).body;
  const give = (token: string, body: object = {}) =>
    as(token).post("/hr/points/awards", {
      branchId: ids.a,
      employeeProfileId: ids.coach,
      badge: "CARE",
      points: 10,
      reason: "ساعد عضواً جديداً",
      ...body,
    });
  const alerts = async (token: string): Promise<string[]> =>
    (
      (await as(token).get("/notifications").expect(200)).body.items as {
        kind: string;
      }[]
    )
      .map((item) => item.kind)
      .filter((kind) => kind === "points.given");

  async function employ(userId: string, fullName: string): Promise<string> {
    const profile = await prisma.employeeProfile.create({
      data: { fullName, userId },
      select: { id: true },
    });
    const startsOn = toDbDate("2020-01-01");
    const period = await prisma.employmentPeriod.create({
      data: { employeeProfileId: profile.id, startsOn },
      select: { id: true },
    });
    await prisma.employmentPlacement.create({
      data: {
        employmentPeriodId: period.id,
        employeeProfileId: profile.id,
        branchId: ids.a,
        title: "Coach",
        isPrimary: true,
        startsOn,
      },
    });
    return profile.id;
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (
      await staffWithToken(app, prisma, "+249975200001", [{ role: "OWNER" }])
    ).token;
    const branch = async (code: string, name: string) =>
      (await as(tok.owner).post("/branches", { code, name }).expect(201)).body
        .id as string;
    ids.a = await branch("PTA", "فرع أ");
    ids.b = await branch("PTB", "فرع ب");
    const manager = await staffWithToken(app, prisma, "+249975200002", [
      { role: "BRANCH_MANAGER", branchId: ids.a },
    ]);
    tok.manager = manager.token;
    ids.managerUser = manager.userId;
    tok.managerB = (
      await staffWithToken(app, prisma, "+249975200003", [
        { role: "BRANCH_MANAGER", branchId: ids.b },
      ])
    ).token;
    const coach = await staffWithToken(app, prisma, "+249975200004", [
      { role: "TRAINER", branchId: ids.a },
    ]);
    tok.coach = coach.token;
    ids.coachUser = coach.userId;
    tok.kiosk = (
      await staffWithToken(app, prisma, "+249975200005", [
        { role: "KIOSK", branchId: ids.a },
      ])
    ).token;
    ids.manager = await employ(manager.userId, "مدير الفرع");
    ids.coach = await employ(coach.userId, "مدرب الفرع");
    const { timezone } = await prisma.branch.findUniqueOrThrow({
      where: { id: ids.a },
    });
    today = todayIn(timezone);
    month = today.slice(0, 7);
    before = shiftMonth(month, -1);
  });

  afterAll(async () => {
    await app.close();
  });

  it("is off until the owner starts it", async () => {
    const off = await read(tok.owner);
    expect(off).toMatchObject({
      values: null,
      people: [],
      mine: null,
      can: { seeAll: true, give: false, rules: true },
    });
    await give(tok.manager).expect(409);
    const rules: PointRulesResponse = (
      await as(tok.owner).get("/hr/points/rules").expect(200)
    ).body;
    expect(rules).toMatchObject({
      from: null,
      isActive: false,
      values: VALUES,
      thisMonth: month,
    });
  });

  it("keeps what each thing is worth to the owner", async () => {
    const body = { isActive: true, ...VALUES };
    await as(tok.manager).put("/hr/points/rules", body).expect(403);
    await as(tok.manager).get("/hr/points/rules").expect(403);
    await as(tok.owner)
      .put("/hr/points/rules", { ...body, task: 51 })
      .expect(400);
    await as(tok.owner)
      .put("/hr/points/rules", {
        isActive: true,
        onTimeDay: 0,
        task: 0,
        target: 0,
        review: 0,
      })
      .expect(400);
    const saved: PointRulesResponse = (
      await as(tok.owner).put("/hr/points/rules", body).expect(200)
    ).body;
    expect(saved).toMatchObject({ from: month, isActive: true });
    // The month before had no points, and still has none.
    expect((await read(tok.owner, before)).values).toBeNull();
  });

  it("counts a task from somebody else done in time, never one's own, and a shared review", async () => {
    const task = (createdById: string, title: string) =>
      prisma.staffTask.create({
        data: {
          branchId: ids.a,
          title,
          status: "DONE",
          assignedToId: ids.coachUser,
          assignedAt: new Date(),
          dueOn: toDbDate(today),
          closedAt: new Date(),
          closedById: ids.coachUser,
          createdById,
        },
      });
    await task(ids.managerUser, "ترتيب الأجهزة");
    await task(ids.coachUser, "مهمة كتبها لنفسه");
    const criterion = await prisma.staffReviewCriterion.create({
      data: { nameAr: "التعاون" },
    });
    const review = await prisma.staffReview.create({
      data: {
        branchId: ids.a,
        employeeProfileId: ids.coach,
        month: toDbDate(`${month}-01`),
        createdById: ids.managerUser,
        updatedById: ids.managerUser,
        scores: {
          create: {
            criterionId: criterion.id,
            nameAr: criterion.nameAr,
            score: 4,
            sortOrder: 0,
          },
        },
      },
    });
    const rowOf = (answer: PointsMonthResponse) =>
      answer.people.find((one) => one.employee.employeeProfileId === ids.coach);
    // A draft about somebody gives nothing, and is not mentioned.
    expect(rowOf(await read(tok.manager))).toMatchObject({
      total: 3,
      work: { tasks: 1, reviewed: false },
    });
    await prisma.staffReview.update({
      where: { id: review.id },
      data: {
        status: "SHARED",
        sharedAt: new Date(),
        sharedById: ids.managerUser,
        facts: {},
      },
    });
    expect(rowOf(await read(tok.manager))).toMatchObject({
      rank: 1,
      parts: { onTimeDay: 0, task: 3, target: 0, review: 20 },
      given: 0,
      total: 23,
      badges: [],
    });
  });

  it("shows a trainer their own only, until the owner shows the ranking", async () => {
    const own = await read(tok.coach);
    expect(own.mine).toMatchObject({ total: 23, own: true });
    expect(own).toMatchObject({
      people: [],
      places: [],
      can: { seeAll: false, give: false, rules: false },
    });
    await as(tok.coach)
      .get(`/hr/points/one?branchId=${ids.a}&employeeProfileId=${ids.manager}`)
      .expect(403);
    await as(tok.coach).get(`/hr/points?branchId=${ids.b}`).expect(403);
    await as(tok.managerB).get(`/hr/points?branchId=${ids.a}`).expect(403);
    await as(tok.kiosk).get(`/hr/points?branchId=${ids.a}`).expect(403);

    await as(tok.owner)
      .put("/screen-layouts/staffPoints", {
        columns: { rankForStaff: "SHOWN" },
      })
      .expect(200);
    const shown = await read(tok.coach);
    expect(shown.people).toEqual([]);
    expect(shown.places.map((one) => [one.fullName, one.total])).toEqual([
      ["مدرب الفرع", 23],
      ["مدير الفرع", 0],
    ]);
    expect(shown.places[0]).not.toHaveProperty("parts");
  });

  it("lets a manager give a badge once a month, never to themself, and take it back", async () => {
    await give(tok.coach).expect(403);
    await give(tok.managerB).expect(403);
    await give(tok.manager, { employeeProfileId: ids.manager }).expect(403);
    await give(tok.manager, { points: 51 }).expect(400);
    await give(tok.manager, { badge: "PUNCTUAL" }).expect(400);
    await give(tok.manager, { reason: "  " }).expect(400);
    await give(tok.manager).expect(201);
    await give(tok.manager).expect(409);

    const mine = (await read(tok.coach)).mine;
    expect(mine).toMatchObject({ given: 10, total: 33, badges: ["CARE"] });
    expect(mine?.awards).toEqual([
      expect.objectContaining({
        badge: "CARE",
        points: 10,
        reason: "ساعد عضواً جديداً",
        canCancel: false,
      }),
    ]);
    expect(await alerts(tok.coach)).toEqual(["points.given"]);
    expect(await alerts(tok.manager)).toEqual([]);

    const id = mine?.awards[0]?.id;
    await as(tok.coach).post(`/hr/points/awards/${id}/cancel`).expect(403);
    await as(tok.managerB).post(`/hr/points/awards/${id}/cancel`).expect(404);
    await as(tok.manager).post(`/hr/points/awards/${id}/cancel`).expect(200);
    await as(tok.manager).post(`/hr/points/awards/${id}/cancel`).expect(409);
    expect((await read(tok.coach)).mine).toMatchObject({
      total: 23,
      badges: [],
    });
    expect(await alerts(tok.coach)).toEqual([]);
    // One that was taken back can be given again.
    await give(tok.manager).expect(201);
  });

  it("keeps the badges of a month that is over", async () => {
    const old = await prisma.staffPointAward.create({
      data: {
        branchId: ids.a,
        employeeProfileId: ids.coach,
        month: toDbDate(`${before}-01`),
        badge: "THANKS",
        points: 5,
        reason: "شهر مضى",
        givenById: ids.managerUser,
      },
    });
    await as(tok.manager)
      .post(`/hr/points/awards/${old.id}/cancel`)
      .expect(409);
  });

  it("decides the badges of a month once it is over, and counts it with its own rules", async () => {
    // As if the points had started a month earlier, with another value.
    await prisma.staffPointRules.create({
      data: {
        month: toDbDate(`${before}-01`),
        isActive: true,
        onTimeDay: 0,
        task: 4,
        target: 0,
        review: 0,
        updatedById: ids.managerUser,
      },
    });
    await prisma.staffTask.createMany({
      data: Array.from({ length: 5 }, (_, index) => ({
        branchId: ids.a,
        title: `مهمة ${index + 1}`,
        status: "DONE",
        assignedToId: ids.coachUser,
        assignedAt: new Date(),
        dueOn: toDbDate(`${before}-10`),
        closedAt: new Date(`${before}-09T10:00:00Z`),
        closedById: ids.coachUser,
        createdById: ids.managerUser,
      })),
    });
    const history: PointsHistoryResponse = (
      await as(tok.coach)
        .get(`/hr/points/one?branchId=${ids.a}&months=2`)
        .expect(200)
    ).body;
    expect(history.months.map((one) => one.month)).toEqual([before, month]);
    expect(history.months[0]).toMatchObject({
      active: true,
      parts: { task: 20, review: 0 },
      given: 5,
      total: 25,
      badges: ["TASKS", "THANKS"],
    });
    expect(history.months[1]).toMatchObject({ total: 33, badges: ["CARE"] });
  });

  it("counts nothing once the owner stops it, and keeps the month before", async () => {
    await as(tok.owner)
      .put("/hr/points/rules", { isActive: false, ...VALUES })
      .expect(200);
    expect((await read(tok.manager)).values).toBeNull();
    expect((await read(tok.manager, before)).values).toMatchObject({ task: 4 });
    await as(tok.manager)
      .get(`/hr/points?branchId=${ids.a}&month=${shiftMonth(month, 1)}`)
      .expect(400);
    const actions = await prisma.auditLog.findMany({
      where: { action: { startsWith: "POINT_" } },
      select: { action: true },
    });
    expect(new Set(actions.map((one) => one.action))).toEqual(
      new Set([
        "POINT_RULES_SAVED",
        "POINT_AWARD_GIVEN",
        "POINT_AWARD_CANCELLED",
      ]),
    );
  });
});
