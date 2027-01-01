import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { addDays, todayIn } from "../src/common/dates";
import {
  type MemoryOtpSender,
  OTP_SENDER,
} from "../src/member-app/otp-sender";
import type { PrismaService } from "../src/prisma/prisma.service";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// FIT-PLANS-01: the library and the templates are one for the club; a member's plans are written by the branch or by the
// member's own trainer; a sale gives the package's templates once the owner turns it on.
describe("workout and meal plans (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let today = "";
  let phone = 101;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) =>
      http().get(url).set("Authorization", `Bearer ${token}`),
    put: (url: string, body: object) =>
      http().put(url).set("Authorization", `Bearer ${token}`).send(body),
    patch: (url: string, body: object) =>
      http().patch(url).set("Authorization", `Bearer ${token}`).send(body),
    // Every step that makes something new carries a key.
    post: (url: string, body: object = {}) =>
      http()
        .post(url)
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", idem())
        .send(body),
  });
  const newMember = async (fullName: string, homeBranchId = ids.a) =>
    (
      await as(tok.owner!)
        .post("/members", {
          fullName,
          phone: `+249972000${phone++}`,
          homeBranchId,
        })
        .expect(201)
    ).body.id as string;
  const sell = async (memberId: string, planId: string, more: object = {}) =>
    (
      await as(tok.owner!)
        .post("/subscriptions", { memberId, planId, branchId: ids.a, ...more })
        .expect(201)
    ).body.id as string;
  // The first member made here, who signs in to the member app, gets +249972000101.
  const workout = (memberId: string, more: object = {}) => ({
    memberId,
    kind: "WORKOUT",
    name: "خطة قوة",
    days: 3,
    startsOn: today,
    lines: [
      { dayNo: 1, exerciseId: ids.squat, sets: 4, reps: "8-10" },
      { dayNo: 3, exerciseId: ids.press, sets: 3, reps: "12" },
    ],
    ...more,
  });
  const plansOf = async (memberId: string, token = tok.owner!) =>
    (await as(token).get(`/members/${memberId}/fitness-plans`).expect(200)).body
      .plans as { kind: string; name: string; state: string }[];

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (
      await staffWithToken(app, prisma, "+249972000001", [{ role: "OWNER" }])
    ).token;
    for (const [key, code] of [
      ["a", "FTA"],
      ["b", "FTB"],
    ] as const)
      ids[key] = (
        await as(tok.owner)
          .post("/branches", { code, name: `فرع ${code}` })
          .expect(201)
      ).body.id;
    const branch = await prisma.branch.findUniqueOrThrow({
      where: { id: ids.a },
    });
    today = todayIn(branch.timezone);
    const staff = async (
      key: string,
      number: string,
      role: "BRANCH_MANAGER" | "RECEPTIONIST" | "TRAINER",
      branchId: string,
    ) => {
      const made = await staffWithToken(app, prisma, number, [
        { role, branchId },
      ]);
      tok[key] = made.token;
      ids[key] = made.userId;
    };
    await staff("manager", "+249972000002", "BRANCH_MANAGER", ids.a!);
    await staff("managerB", "+249972000003", "BRANCH_MANAGER", ids.b!);
    await staff("rec", "+249972000004", "RECEPTIONIST", ids.a!);
    await staff("coach", "+249972000005", "TRAINER", ids.a!);
    await staff("otherCoach", "+249972000006", "TRAINER", ids.a!);
    ids.package = (
      await as(tok.owner)
        .post("/plans", {
          name: "شهر جيم",
          durationDays: 30,
          price: "10000.00",
          access: "HOME_BRANCH",
          branchId: ids.a,
        })
        .expect(201)
    ).body.id;
    ids.member = await newMember("عضو المدرب");
    const sub = await sell(ids.member, ids.package!);
    await prisma.subscription.update({
      where: { id: sub },
      data: { trainerId: ids.coach },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it("keeps one library for the club, written by who may and read by who works with plans", async () => {
    const add = async (name: string, muscleGroup: string) =>
      (
        await as(tok.manager!)
          .post("/fitness/exercises", { name, muscleGroup })
          .expect(201)
      ).body.id as string;
    ids.squat = await add("قرفصاء", "LEGS");
    ids.press = await add("ضغط صدر", "CHEST");
    await as(tok.manager!)
      .post("/fitness/exercises", { name: "قرفصاء", muscleGroup: "LEGS" })
      .expect(409);
    await as(tok.manager!)
      .post("/fitness/exercises", { name: "تمرين", muscleGroup: "NOSE" })
      .expect(400);
    await as(tok.manager!)
      .post("/fitness/exercises", {
        name: "تمرين",
        muscleGroup: "LEGS",
        videoUrl: "http://example.com",
      })
      .expect(400);
    ids.oats = (
      await as(tok.manager!)
        .post("/fitness/meals", {
          name: "شوفان بالحليب",
          slot: "BREAKFAST",
          calories: 350,
          proteinG: 15,
          allergens: "حليب",
        })
        .expect(201)
    ).body.id;
    ids.salad = (
      await as(tok.manager!)
        .post("/fitness/meals", { name: "سلطة", slot: "ANY" })
        .expect(201)
    ).body.id;

    expect(
      (await as(tok.coach!).get("/fitness/exercises").expect(200)).body,
    ).toHaveLength(2);
    expect(
      (await as(tok.managerB!).get("/fitness/meals").expect(200)).body,
    ).toHaveLength(2);
    await as(tok.rec!).get("/fitness/exercises").expect(403);
    await as(tok.rec!).get("/fitness/templates").expect(403);
    await as(tok.coach!)
      .post("/fitness/exercises", { name: "سحب", muscleGroup: "BACK" })
      .expect(403);
  });

  it("makes templates of one kind with their totals", async () => {
    const created = await as(tok.manager!)
      .post("/fitness/templates", {
        kind: "MEAL",
        name: "يوم متوازن",
        days: 1,
        weeks: 2,
        lines: [
          { dayNo: 1, mealId: ids.oats, slot: "BREAKFAST" },
          { dayNo: 1, mealId: ids.salad, slot: "DINNER", amount: "طبق" },
        ],
      })
      .expect(201);
    ids.mealTemplate = created.body.id;
    expect(created.body).toMatchObject({
      lineCount: 2,
      packageCount: 0,
      totals: [{ dayNo: 1, calories: 350, proteinG: 15, incomplete: true }],
    });
    ids.workoutTemplate = (
      await as(tok.manager!)
        .post("/fitness/templates", {
          kind: "WORKOUT",
          name: "مبتدئ",
          days: 2,
          weeks: 4,
          lines: [{ dayNo: 1, exerciseId: ids.squat, sets: 3 }],
        })
        .expect(201)
    ).body.id;
    await as(tok.manager!)
      .post("/fitness/templates", {
        kind: "WORKOUT",
        name: "خطأ",
        days: 1,
        lines: [{ dayNo: 1, mealId: ids.oats }],
      })
      .expect(400);
    await as(tok.manager!)
      .post("/fitness/templates", {
        kind: "WORKOUT",
        name: "خطأ",
        days: 1,
        lines: [{ dayNo: 2, exerciseId: ids.squat }],
      })
      .expect(400);
    const list = await as(tok.coach!)
      .get("/fitness/templates?kind=WORKOUT")
      .expect(200);
    expect(list.body.map((t: { name: string }) => t.name)).toEqual(["مبتدئ"]);
  });

  it("lets a member's own trainer write their plan and nobody else's trainer", async () => {
    const stranger = await newMember("عضو بلا مدرب");
    await sell(stranger, ids.package!);
    const made = await as(tok.coach!)
      .post("/fitness/plans", workout(ids.member!))
      .expect(201);
    ids.plan = made.body.id;
    expect(made.body).toMatchObject({
      state: "CURRENT",
      canManage: true,
      fromPackage: false,
      lineCount: 2,
    });
    expect(made.body.lines[0]).toMatchObject({
      name: "قرفصاء",
      sets: 4,
      reps: "8-10",
      exercise: { muscleGroup: "LEGS" },
    });

    await as(tok.coach!).post("/fitness/plans", workout(stranger)).expect(403);
    await as(tok.otherCoach!).get(`/fitness/plans/${ids.plan}`).expect(403);
    await as(tok.rec!).get(`/members/${ids.member}/fitness-plans`).expect(403);
    await as(tok.managerB!).get(`/fitness/plans/${ids.plan}`).expect(404);

    const list = (token: string) =>
      as(token).get(`/fitness/plans?branchId=${ids.a}&kind=WORKOUT`);
    expect((await list(tok.coach!).expect(200)).body.total).toBe(1);
    expect((await list(tok.otherCoach!).expect(200)).body.total).toBe(0);
    expect((await list(tok.manager!).expect(200)).body.total).toBe(1);
    await list(tok.rec!).expect(403);
    await list(tok.managerB!).expect(403);

    const without = (token: string) =>
      as(token)
        .get(`/fitness/plans/members-without?branchId=${ids.a}&kind=WORKOUT`)
        .expect(200);
    expect(
      (await without(tok.manager!)).body.items.map((m: { id: string }) => m.id),
    ).toEqual([stranger]);
    expect((await without(tok.coach!)).body.total).toBe(0);
  });

  it("keeps one running plan of each kind and never changes an ended one", async () => {
    const next = workout(ids.member!, {
      name: "خطة جديدة",
      endsOn: addDays(today, 5),
    });
    await as(tok.manager!).post("/fitness/plans", next).expect(409);
    const second = await as(tok.manager!)
      .post("/fitness/plans", { ...next, replace: true })
      .expect(201);
    expect(second.body.state).toBe("ENDING");
    expect((await plansOf(ids.member!)).map((p) => [p.name, p.state])).toEqual([
      ["خطة جديدة", "ENDING"],
      ["خطة قوة", "ENDED"],
    ]);
    const { name, days, startsOn, lines } = workout(ids.member!);
    const change = { name, days, startsOn, lines };
    await as(tok.manager!)
      .put(`/fitness/plans/${ids.plan}`, change)
      .expect(409);
    await as(tok.manager!)
      .put(`/fitness/plans/${second.body.id}`, {
        ...change,
        endsOn: addDays(today, -1),
      })
      .expect(400);
    const changed = await as(tok.coach!)
      .put(`/fitness/plans/${second.body.id}`, { ...change, name: "معدلة" })
      .expect(200);
    expect(changed.body).toMatchObject({
      name: "معدلة",
      endsOn: null,
      state: "CURRENT",
    });

    // What the club made required in Settings is asked for.
    await as(tok.owner!)
      .put("/screen-layouts/fitness", { fields: { goal: "REQUIRED" } })
      .expect(200);
    await as(tok.coach!)
      .put(`/fitness/plans/${second.body.id}`, change)
      .expect(400);
    await as(tok.owner!)
      .put("/screen-layouts/fitness", { fields: { goal: "OPTIONAL" } })
      .expect(200);

    // A switched-off exercise stays where it is and cannot be added to another plan.
    await as(tok.manager!)
      .patch(`/fitness/exercises/${ids.press}`, {
        isActive: false,
        name: "ضغط صدر قديم",
      })
      .expect(200);
    await as(tok.coach!)
      .put(`/fitness/plans/${second.body.id}`, { ...change, name: "معدلة" })
      .expect(200);
    const ended = await as(tok.coach!)
      .post(`/fitness/plans/${second.body.id}/end`)
      .expect(200);
    expect(ended.body).toMatchObject({ state: "ENDED", canManage: false });
    await as(tok.coach!)
      .post("/fitness/plans", workout(ids.member!))
      .expect(400);
    await as(tok.manager!)
      .patch(`/fitness/exercises/${ids.press}`, { isActive: true })
      .expect(200);
  });

  it("gives a package's templates on a sale only when the owner turned it on, and never over a running plan", async () => {
    const templates = {
      workoutTemplateId: ids.workoutTemplate,
      mealTemplateId: ids.mealTemplate,
    };
    const url = `/plans/${ids.package}/fitness-templates`;
    await as(tok.owner!)
      .put(url, { ...templates, mealTemplateId: ids.workoutTemplate })
      .expect(400);
    await as(tok.rec!).put(url, templates).expect(403);
    const set = await as(tok.owner!).put(url, templates).expect(200);
    expect(set.body).toMatchObject({
      assignOnSale: false,
      workout: { name: "مبتدئ" },
      meal: { name: "يوم متوازن" },
    });

    const before = await newMember("قبل التفعيل");
    await sell(before, ids.package!);
    expect(await plansOf(before)).toEqual([]);

    await as(tok.owner!)
      .put("/subscription-settings", { assignPlanTemplates: true })
      .expect(200);
    const after = await newMember("بعد التفعيل");
    await as(tok.manager!)
      .post("/fitness/plans", workout(after, { name: "خطة المدرب" }))
      .expect(201);
    await sell(after, ids.package!);
    const given = await prisma.memberFitnessPlan.findMany({
      where: { memberId: after },
      orderBy: { kind: "desc" },
      include: { items: true },
    });
    expect(given).toHaveLength(2);
    expect(given[0]).toMatchObject({
      kind: "WORKOUT",
      name: "خطة المدرب",
      subscriptionId: null,
    });
    expect(given[1]).toMatchObject({ kind: "MEAL", name: "يوم متوازن" });
    expect(given[1]!.subscriptionId).not.toBeNull();
    expect(given[1]!.items).toHaveLength(2);
    expect(given[1]!.endsOn?.toISOString().slice(0, 10)).toBe(
      addDays(today, 13),
    );
  });

  // FIT-PLANS-02.
  it("adds up the plans a reader may see and filters the list by them", async () => {
    const figures = (token: string, kind: string) =>
      as(token).get(
        `/fitness/plans/figures?branchId=${ids.a}&kind=${kind}&days=30`,
      );
    const meals = (await figures(tok.manager!, "MEAL").expect(200)).body;
    // One meal plan so far, the one the sale gave: 350 calories a day.
    expect(meals).toMatchObject({
      running: 1,
      membersWithPlan: 1,
      averageDailyCalories: 350,
      written: 1,
      fromPackage: 1,
      writers: [],
    });
    expect(meals.subscribedMembers).toBeGreaterThan(1);
    expect(meals.calorieBands[0]).toEqual({ from: 0, to: 1199, count: 1 });
    expect(meals.months).toHaveLength(6);
    expect(meals.months.at(-1).month).toBe(today.slice(0, 7));
    expect(meals.most.map((m: { name: string }) => m.name)).toContain(
      "شوفان بالحليب",
    );
    const workouts = (await figures(tok.manager!, "WORKOUT").expect(200)).body;
    expect(workouts).toMatchObject({
      averageDailyCalories: null,
      withVideo: 0,
      calorieBands: [],
    });
    expect(workouts.writers.length).toBeGreaterThan(0);
    // A trainer counts their own members only.
    expect(
      (await figures(tok.coach!, "MEAL").expect(200)).body,
    ).toMatchObject({ running: 0, subscribedMembers: 1, membersWithPlan: 0 });
    await figures(tok.rec!, "MEAL").expect(403);
    await figures(tok.managerB!, "MEAL").expect(403);

    const total = async (more: string, kind = "MEAL") =>
      (
        await as(tok.manager!)
          .get(`/fitness/plans?branchId=${ids.a}&kind=${kind}&${more}`)
          .expect(200)
      ).body.total;
    expect(await total("minCalories=300&maxCalories=400")).toBe(1);
    expect(await total("minCalories=400")).toBe(0);
    expect(await total(`from=${today}&to=${today}`)).toBe(1);
    expect(await total(`to=${addDays(today, -1)}`)).toBe(0);
    expect(await total("video=yes", "WORKOUT")).toBe(0);
    expect(await total("video=no", "WORKOUT")).toBeGreaterThan(0);
    await as(tok.manager!)
      .get(
        `/fitness/plans?branchId=${ids.a}&kind=MEAL&from=${today}&to=${addDays(today, -1)}`,
      )
      .expect(400);
    const row = await as(tok.manager!)
      .get(`/fitness/plans?branchId=${ids.a}&kind=MEAL`)
      .expect(200);
    expect(row.body.items[0].dailyCalories).toBe(350);
    const template = await as(tok.coach!)
      .get("/fitness/templates?kind=MEAL")
      .expect(200);
    expect(template.body[0]).toMatchObject({
      dailyCalories: 350,
      createdBy: { id: ids.manager },
    });
  });

  it("fills the library from a file only when every row is right", async () => {
    const send = (token: string, csv: string, dryRun: boolean) =>
      as(token).post("/fitness/library/import", { kind: "MEAL", dryRun, csv });
    const csv = "name,time,calories\nأرز بالدجاج,الغداء,620.4\nسلطة,ANY,80";
    const checked = await send(tok.manager!, csv, true).expect(200);
    expect(checked.body).toEqual({
      dryRun: true,
      ok: true,
      imported: 0,
      summary: { rows: 2, alreadyThere: 1 },
      errors: [],
    });
    const wrong = await send(
      tok.manager!,
      "name,time\nسمك,DINNER\nخبز,لاحقاً",
      false,
    ).expect(200);
    expect(wrong.body).toMatchObject({ ok: false, imported: 0 });
    expect(wrong.body.errors).toEqual([
      expect.objectContaining({ row: 2, field: "time" }),
    ]);
    expect(
      (await send(tok.manager!, csv, false).expect(200)).body.imported,
    ).toBe(1);
    const names = (await as(tok.coach!).get("/fitness/meals").expect(200)).body;
    expect(names).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "أرز بالدجاج",
          slot: "LUNCH",
          calories: 620,
        }),
      ]),
    );
    expect(names.map((m: { name: string }) => m.name)).not.toContain("سمك");
    await send(tok.coach!, csv, true).expect(403);
  });

  it("shows a member their own plans unless the owner turns it off", async () => {
    const mobile = "+249972000101";
    await http()
      .post("/member/auth/otp/request")
      .send({ phone: mobile })
      .expect(202);
    const code = app.get<MemoryOtpSender>(OTP_SENDER).sent.get(mobile);
    const accessToken = (
      await http()
        .post("/member/auth/otp/verify")
        .send({ phone: mobile, code })
        .expect(200)
    ).body.accessToken as string;
    const none = await as(accessToken).get("/member/fitness-plans").expect(200);
    expect(none.body).toEqual([]);
    await as(tok.owner!)
      .put("/subscription-settings", { memberAppFitnessPlans: false })
      .expect(200);
    await as(accessToken).get("/member/fitness-plans").expect(403);
    await as(tok.owner!)
      .put("/subscription-settings", { memberAppFitnessPlans: true })
      .expect(200);
    await as(tok.coach!)
      .post("/fitness/plans", workout(ids.member!, { note: "اشرب الماء" }))
      .expect(201);
    const mine = await as(accessToken).get("/member/fitness-plans").expect(200);
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0]).toMatchObject({
      kind: "WORKOUT",
      note: "اشرب الماء",
      state: "CURRENT",
    });
    expect(mine.body[0].createdBy).toBeUndefined();
  });
});
