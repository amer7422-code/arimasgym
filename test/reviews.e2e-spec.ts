import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { addDays, toDbDate, todayIn } from "../src/common/dates";
import type {
  MyReviewsResponse,
  ReviewCriterion,
  ReviewDetail,
  ReviewHistoryResponse,
  ReviewMonthResponse,
} from "../src/hr/reviews/reviews.response";
import { branchReviewsSource } from "../src/notifications/sources/reviews";
import type { PrismaService } from "../src/prisma/prisma.service";
import { shiftMonth } from "../src/targets/targets.rules";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// REVIEWS-01: a monthly review of each staff member. Tests run in order and share state.
describe("team reviews (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok = { owner: "", manager: "", managerB: "", coach: "", kiosk: "" };
  const ids = {
    a: "",
    b: "",
    owner: "",
    coachUser: "",
    manager: "",
    coach: "",
    noAccount: "",
  };
  let criteria: ReviewCriterion[] = [];
  let month = "";
  let today = "";
  let timezone = "";

  const as = (token: string) => {
    const send = (method: "get" | "put" | "post" | "delete", url: string) => {
      const server = request(app.getHttpServer());
      return server[method](url)
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", idem());
    };
    return {
      get: (url: string) => send("get", url),
      put: (url: string, body: object) => send("put", url).send(body),
      post: (url: string, body: object = {}) => send("post", url).send(body),
      delete: (url: string) => send("delete", url),
    };
  };
  const list = async (token: string): Promise<ReviewMonthResponse> =>
    (
      await as(token)
        .get(`/hr/reviews?branchId=${ids.a}&month=${month}`)
        .expect(200)
    ).body;
  const open = (token: string, employeeProfileId = ids.coach, of = month) =>
    as(token).get(
      `/hr/reviews/one?branchId=${ids.a}&month=${of}&employeeProfileId=${employeeProfileId}`,
    );
  const scores = (...values: number[]) =>
    values.map((score, index) => ({
      criterionId: criteria[index]?.id,
      score,
    }));
  const save = (token: string, body: object) =>
    as(token).put("/hr/reviews", {
      branchId: ids.a,
      month,
      employeeProfileId: ids.coach,
      ...body,
    });
  const alerts = async (token: string) =>
    (
      (await as(token).get("/notifications").expect(200)).body.items as {
        kind: string;
        month?: string;
        count?: number;
      }[]
    ).filter((item) => item.kind.startsWith("reviews."));

  async function employ(
    userId: string | null,
    fullName: string,
  ): Promise<string> {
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
    const owner = await staffWithToken(app, prisma, "+249975100001", [
      { role: "OWNER" },
    ]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    const branch = async (code: string, name: string) =>
      (await as(tok.owner).post("/branches", { code, name }).expect(201)).body
        .id as string;
    ids.a = await branch("RVA", "فرع أ");
    ids.b = await branch("RVB", "فرع ب");
    const manager = await staffWithToken(app, prisma, "+249975100002", [
      { role: "BRANCH_MANAGER", branchId: ids.a },
    ]);
    tok.manager = manager.token;
    tok.managerB = (
      await staffWithToken(app, prisma, "+249975100003", [
        { role: "BRANCH_MANAGER", branchId: ids.b },
      ])
    ).token;
    const coach = await staffWithToken(app, prisma, "+249975100004", [
      { role: "TRAINER", branchId: ids.a },
    ]);
    tok.coach = coach.token;
    ids.coachUser = coach.userId;
    tok.kiosk = (
      await staffWithToken(app, prisma, "+249975100005", [
        { role: "KIOSK", branchId: ids.a },
      ])
    ).token;
    ids.manager = await employ(manager.userId, "مدير الفرع");
    ids.coach = await employ(coach.userId, "مدرب الفرع");
    ids.noAccount = await employ(null, "عامل النظافة");
    ({ timezone } = await prisma.branch.findUniqueOrThrow({
      where: { id: ids.a },
    }));
    today = todayIn(timezone);
    month = today.slice(0, 7);
  });

  afterAll(async () => {
    await app.close();
  });

  it("keeps the items of a review to the owner, one list for the club", async () => {
    const items = [
      { nameAr: "  الالتزام بالمواعيد ", help: "" },
      { nameAr: "جودة العمل", nameEn: "Quality" },
    ];
    await as(tok.manager)
      .put("/hr/reviews/criteria", { criteria: items })
      .expect(403);
    await as(tok.owner)
      .put("/hr/reviews/criteria", { criteria: [] })
      .expect(400);
    await as(tok.owner)
      .put("/hr/reviews/criteria", { criteria: [items[1], items[1]] })
      .expect(400);
    criteria = (
      await as(tok.owner)
        .put("/hr/reviews/criteria", { criteria: items })
        .expect(200)
    ).body;
    expect(criteria).toEqual([
      {
        id: expect.any(String),
        nameAr: "الالتزام بالمواعيد",
        nameEn: null,
        help: null,
      },
      {
        id: expect.any(String),
        nameAr: "جودة العمل",
        nameEn: "Quality",
        help: null,
      },
    ]);
    expect(
      (await as(tok.coach).get("/hr/reviews/criteria").expect(200)).body,
    ).toEqual(criteria);
  });

  it("is written by the manager of the branch, and never about themself", async () => {
    await as(tok.coach).get(`/hr/reviews?branchId=${ids.a}`).expect(403);
    await as(tok.managerB).get(`/hr/reviews?branchId=${ids.a}`).expect(403);
    await as(tok.kiosk).get("/hr/reviews/mine").expect(403);
    await save(tok.coach, { scores: [] }).expect(403);
    await save(tok.managerB, { scores: [] }).expect(403);
    await save(tok.manager, {
      scores: [],
      employeeProfileId: ids.manager,
    }).expect(403);
    await save(tok.manager, { scores: [], month: shiftMonth(month, 1) }).expect(
      400,
    );
    await save(tok.manager, {
      scores: [],
      month: shiftMonth(month, -13),
    }).expect(400);
    await save(tok.manager, { scores: scores(6) }).expect(400);
    await save(tok.manager, {
      scores: [{ criterionId: ids.a, score: 3 }],
    }).expect(400);
    expect(await prisma.staffReview.count()).toBe(0);

    const page = await list(tok.manager);
    expect(page.rows).toHaveLength(3);
    expect(page.can).toEqual({ write: true, criteria: false });
    expect(page.figures).toEqual({
      people: 3,
      drafts: 0,
      shared: 0,
      read: 0,
      average: null,
    });
    expect((await list(tok.owner)).can.criteria).toBe(true);
  });

  it("keeps a draft between whoever writes reviews", async () => {
    const draft: ReviewDetail = (
      await save(tok.manager, {
        scores: scores(4),
        strengths: "  يرحّب بالأعضاء  ",
        privateNote: "نراجع الراتب لاحقاً",
      }).expect(200)
    ).body;
    expect(draft).toMatchObject({
      state: "DRAFT",
      own: false,
      review: {
        average: 4,
        strengths: "يرحّب بالأعضاء",
        improvements: null,
        privateNote: "نراجع الراتب لاحقاً",
        sharedAt: null,
      },
      can: { write: true, reopen: false, remove: true, acknowledge: false },
    });
    expect(draft.criteria).toHaveLength(2);

    // The person it is about is not told that one exists.
    const mine: MyReviewsResponse = (
      await as(tok.coach).get("/hr/reviews/mine").expect(200)
    ).body;
    expect(mine).toEqual({ employeeProfileId: ids.coach, reviews: [] });
    const own: ReviewDetail = (await open(tok.coach).expect(200)).body;
    expect(own).toMatchObject({
      own: true,
      state: "NONE",
      review: null,
      facts: null,
      criteria: [],
    });
    await open(tok.coach, ids.manager).expect(403);
    const id = draft.review?.id as string;
    await as(tok.coach).post(`/hr/reviews/${id}/acknowledge`).expect(404);

    // Whoever only reads reviews is told that there is a draft, and no more.
    await prisma.rolePermissionSetting.create({
      data: {
        role: "BRANCH_MANAGER",
        permission: "hr.reviews.write",
        granted: false,
        updatedById: ids.owner,
      },
    });
    const reader: ReviewDetail = (await open(tok.manager).expect(200)).body;
    expect(reader).toMatchObject({ state: "DRAFT", review: null, facts: null });
    await prisma.rolePermissionSetting.deleteMany({});
    // Two managers on one draft never make two.
    await save(tok.owner, { scores: scores(4) }).expect(200);
    expect(await prisma.staffReview.count()).toBe(1);
  });

  it("is shared when complete, with the month's figures as they are that day", async () => {
    await save(tok.manager, { scores: scores(4), share: true }).expect(400);
    await as(tok.owner)
      .put("/screen-layouts/reviews", { fields: { improvements: "REQUIRED" } })
      .expect(200);
    await save(tok.manager, { scores: scores(4, 5), share: true }).expect(400);

    const task = {
      branchId: ids.a,
      assignedToId: ids.coachUser,
      assignedAt: new Date(),
      createdById: ids.owner,
    };
    const closed = {
      status: "DONE",
      closedAt: new Date(),
      closedById: ids.coachUser,
    };
    await prisma.staffTask.createMany({
      data: [
        { ...task, ...closed, title: "في موعدها", dueOn: toDbDate(today) },
        {
          ...task,
          ...closed,
          title: "بعد موعدها",
          dueOn: toDbDate(addDays(today, -1)),
        },
        { ...task, ...closed, title: "بلا موعد" },
      ],
    });
    await prisma.employeeWarning.create({
      data: {
        employeeProfileId: ids.coach,
        branchId: ids.a,
        level: "VERBAL",
        happenedOn: toDbDate(today),
        reason: "تأخر متكرر",
        issuedById: ids.owner,
      },
    });

    const shared: ReviewDetail = (
      await save(tok.manager, {
        scores: scores(4, 5),
        improvements: "الحضور قبل الوردية",
        share: true,
      }).expect(200)
    ).body;
    expect(shared).toMatchObject({
      state: "SHARED",
      review: { average: 4.5, strengths: "يرحّب بالأعضاء", readAt: null },
      facts: {
        through: today,
        attendance: null,
        tasks: { done: 3, withDay: 2, onTime: 1, overdue: 0 },
        target: null,
        sessions: 0,
        warnings: 1,
      },
      can: { write: false, reopen: true, remove: false },
    });
    // A task finished later does not change what was shared.
    await prisma.staffTask.create({
      data: { ...task, ...closed, title: "لاحقة" },
    });
    expect((await open(tok.manager).expect(200)).body.facts.tasks.done).toBe(3);
    await save(tok.manager, { scores: scores(1, 1) }).expect(409);

    const page = await list(tok.manager);
    expect(page.figures).toEqual({
      people: 3,
      drafts: 0,
      shared: 1,
      read: 0,
      average: 4.5,
    });
  });

  it("counts trainer sessions for a trainer of this branch only", async () => {
    const { userId } = await prisma.employeeProfile.findUniqueOrThrow({
      where: { id: ids.manager },
      select: { userId: true },
    });
    const elsewhere = await prisma.staffAssignment.create({
      data: { userId: userId as string, branchId: ids.b, role: "TRAINER" },
    });
    const manager: ReviewDetail = (
      await open(tok.owner, ids.manager).expect(200)
    ).body;
    expect(manager.facts).toMatchObject({ sessions: null });
    await prisma.staffAssignment.delete({ where: { id: elsewhere.id } });
  });

  it("reaches the employee without the private note, and they answer once", async () => {
    expect(await alerts(tok.coach)).toEqual([
      expect.objectContaining({ kind: "reviews.shared", month }),
    ]);
    const mine: MyReviewsResponse = (
      await as(tok.coach).get("/hr/reviews/mine").expect(200)
    ).body;
    expect(mine.reviews).toEqual([
      expect.objectContaining({ month, average: 4.5, readAt: null }),
    ]);
    const id = mine.reviews[0]?.id as string;
    const own: ReviewDetail = (
      await as(tok.coach).get(`/hr/reviews/mine/${id}`).expect(200)
    ).body;
    expect(own).toMatchObject({
      own: true,
      state: "SHARED",
      review: { strengths: "يرحّب بالأعضاء", privateNote: null },
      facts: { tasks: { done: 3 }, warnings: 1 },
      can: { write: false, reopen: false, remove: false, acknowledge: true },
    });
    // What the settings hide is not sent, and comes back with the switch.
    for (const [strengths, sent] of [
      ["HIDDEN", null],
      ["OPTIONAL", "يرحّب بالأعضاء"],
    ] as const) {
      await as(tok.owner)
        .put("/screen-layouts/reviews", {
          fields: { improvements: "REQUIRED", strengths },
        })
        .expect(200);
      const seen: ReviewDetail = (
        await as(tok.coach).get(`/hr/reviews/mine/${id}`).expect(200)
      ).body;
      expect(seen.review?.strengths).toBe(sent);
      expect(seen.review?.improvements).toBe("الحضور قبل الوردية");
    }
    await as(tok.manager).get(`/hr/reviews/mine/${id}`).expect(404);
    await as(tok.manager).post(`/hr/reviews/${id}/acknowledge`).expect(403);

    // Taken back for a mistake, it is a draft again and the employee no longer sees it.
    await as(tok.manager).post(`/hr/reviews/${id}/reopen`).expect(200);
    expect((await open(tok.coach).expect(200)).body.state).toBe("NONE");
    expect(await alerts(tok.coach)).toEqual([]);
    await save(tok.manager, { scores: scores(5, 5), share: true }).expect(200);

    const read: ReviewDetail = (
      await as(tok.coach)
        .post(`/hr/reviews/${id}/acknowledge`, { reply: " شكراً " })
        .expect(200)
    ).body;
    expect(read).toMatchObject({
      state: "READ",
      review: { average: 5, reply: "شكراً" },
      can: { acknowledge: false },
    });
    await as(tok.coach).post(`/hr/reviews/${id}/acknowledge`).expect(409);
    await as(tok.manager).post(`/hr/reviews/${id}/reopen`).expect(409);
    await as(tok.manager).delete(`/hr/reviews/${id}`).expect(409);
    expect(await alerts(tok.coach)).toEqual([]);
    expect(await alerts(tok.manager)).toContainEqual(
      expect.objectContaining({ kind: "reviews.replied", count: 1 }),
    );
  });

  it("keeps old names and scores when the items change", async () => {
    const [first, second] = criteria;
    // Swapped names, one of them new to the list.
    const next = [
      { id: second?.id, nameAr: first?.nameAr },
      { nameAr: "التعاون مع الفريق" },
    ];
    const changed: ReviewCriterion[] = (
      await as(tok.owner)
        .put("/hr/reviews/criteria", { criteria: next })
        .expect(200)
    ).body;
    expect(changed.map((item) => item.nameAr)).toEqual([
      "الالتزام بالمواعيد",
      "التعاون مع الفريق",
    ]);
    // An item that was taken off cannot be changed from a list that was opened before.
    await as(tok.owner)
      .put("/hr/reviews/criteria", {
        criteria: [{ id: first?.id, nameAr: "قديم" }],
      })
      .expect(409);
    const old: ReviewDetail = (await open(tok.manager).expect(200)).body;
    expect(old.review?.scores.map((one) => one.nameAr)).toEqual([
      "الالتزام بالمواعيد",
      "جودة العمل",
    ]);
    criteria = changed;
  });

  it("counts month by month, and removes a draft only", async () => {
    const before = shiftMonth(month, -1);
    const draft: ReviewDetail = (
      await save(tok.manager, {
        month: before,
        employeeProfileId: ids.noAccount,
        scores: scores(3),
      }).expect(200)
    ).body;
    expect(draft.employee.hasAccount).toBe(false);
    await as(tok.managerB)
      .delete(`/hr/reviews/${draft.review?.id}`)
      .expect(404);
    await as(tok.manager).delete(`/hr/reviews/${draft.review?.id}`).expect(204);
    expect(await prisma.staffReview.count()).toBe(1);

    const history: ReviewHistoryResponse = (
      await as(tok.coach)
        .get(
          `/hr/reviews/history?branchId=${ids.a}&employeeProfileId=${ids.coach}&months=3`,
        )
        .expect(200)
    ).body;
    expect(history.months).toEqual([
      { month: shiftMonth(month, -2), state: "NONE", average: null },
      { month: before, state: "NONE", average: null },
      { month, state: "READ", average: 5 },
    ]);
  });

  it("asks for the reviews of the month before in the first days only", async () => {
    const at = (day: string) =>
      branchReviewsSource.collect({
        prisma,
        now: new Date(`${day}T10:00:00Z`),
        readerId: ids.owner,
        branches: [{ id: ids.a, name: "فرع أ", timezone }],
        truncation: { value: false },
        limits: { endedLookbackDays: 3, whatsappFailedHours: 24 },
      });
    const next = shiftMonth(month, 1);
    const missing = (await at(`${next}-05`)).find(
      (item) => item.kind === "reviews.missing",
    );
    // Two of the three are not shared.
    expect(missing).toMatchObject({ month, count: 2 });
    expect(
      (await at(`${next}-11`)).some((item) => item.kind === "reviews.missing"),
    ).toBe(false);
  });

  it("records each step, without its words", async () => {
    const rows = await prisma.auditLog.findMany({
      where: { entity: "staff_review" },
      select: { action: true, data: true },
    });
    const counts = (action: string) =>
      rows.filter((row) => row.action === action).length;
    expect(counts("HR_REVIEW_SAVED")).toBe(3);
    expect(counts("HR_REVIEW_SHARED")).toBe(2);
    expect(counts("HR_REVIEW_REOPENED")).toBe(1);
    expect(counts("HR_REVIEW_ACKNOWLEDGED")).toBe(1);
    expect(counts("HR_REVIEW_REMOVED")).toBe(1);
    expect(JSON.stringify(rows)).not.toMatch(/شكراً|الراتب|يرحّب/);
  });
});
