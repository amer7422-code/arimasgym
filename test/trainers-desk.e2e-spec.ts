import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { PrismaService } from "../src/prisma/prisma.service";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// TRN-TEAM-01: one branch's trainers together: their members, the members with no trainer, moving many at once, the
// sessions of a period and the trainers compared.
describe("the trainers of a branch (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) =>
      http().get(url).set("Authorization", `Bearer ${token}`),
    post: (url: string, body: object = {}, key?: string) => {
      const r = http().post(url).set("Authorization", `Bearer ${token}`);
      return (key ? r.set("Idempotency-Key", key) : r).send(body);
    },
  });
  const load = async () =>
    (await as(tok.manager).get(`/trainers/load?branchId=${ids.a}`).expect(200))
      .body;
  const members = async (trainerId?: string) =>
    (
      await as(tok.manager)
        .get(
          `/trainers/members?branchId=${ids.a}${trainerId ? `&trainerId=${trainerId}` : ""}`,
        )
        .expect(200)
    ).body;
  const move = (body: object, token = tok.manager) =>
    as(token).post("/trainers/move", { branchId: ids.a, ...body });
  const trainerOf = async (sub: string) =>
    (await prisma.subscription.findUniqueOrThrow({ where: { id: sub } }))
      .trainerId;
  const day = (offset: number) =>
    new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (
      await staffWithToken(app, prisma, "+249971000001", [{ role: "OWNER" }])
    ).token;
    for (const [key, code] of [
      ["a", "TDA"],
      ["b", "TDB"],
    ])
      ids[key] = (
        await as(tok.owner)
          .post("/branches", { code, name: `فرع ${code}` })
          .expect(201)
      ).body.id;
    const staff = async (
      phone: string,
      role: "BRANCH_MANAGER" | "RECEPTIONIST" | "TRAINER",
      branchId: string,
    ) => staffWithToken(app, prisma, phone, [{ role, branchId }]);
    tok.manager = (await staff("+249971000002", "BRANCH_MANAGER", ids.a)).token;
    tok.rec = (await staff("+249971000003", "RECEPTIONIST", ids.a)).token;
    tok.managerB = (
      await staff("+249971000004", "BRANCH_MANAGER", ids.b)
    ).token;
    ids.sami = (await staff("+249971000005", "TRAINER", ids.a)).userId;
    ids.huda = (await staff("+249971000006", "TRAINER", ids.a)).userId;
    ids.far = (await staff("+249971000007", "TRAINER", ids.b)).userId;
    const plan = (
      await as(tok.owner)
        .post("/plans", {
          name: "تدريب خاص",
          durationDays: 30,
          price: "30000.00",
          access: "HOME_BRANCH",
          branchId: ids.a,
          trainerSessions: 3,
        })
        .expect(201)
    ).body.id;
    for (const [n, trainerId] of [
      [1, ids.sami],
      [2, ids.sami],
      [3, undefined],
    ] as const) {
      ids[`m${n}`] = (
        await as(tok.rec)
          .post("/members", {
            fullName: `عضو ${n}`,
            phone: `+24997100010${n}`,
            homeBranchId: ids.a,
          })
          .expect(201)
      ).body.id;
      ids[`s${n}`] = (
        await as(tok.rec)
          .post(
            "/subscriptions",
            {
              memberId: ids[`m${n}`],
              planId: plan,
              branchId: ids.a,
              trainerId,
            },
            idem(),
          )
          .expect(201)
      ).body.id;
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it("opens for whoever may edit subscriptions in the branch", async () => {
    for (const path of ["load", "members"])
      await as(tok.rec).get(`/trainers/${path}?branchId=${ids.a}`).expect(403);
    await as(tok.managerB).get(`/trainers/load?branchId=${ids.a}`).expect(403);
    await as(tok.manager).get("/trainers/load").expect(400);
  });

  it("shows each trainer with their members, and who has sessions and no trainer", async () => {
    const body = await load();
    expect(body).toMatchObject({ capacity: 40, unassigned: 1 });
    // The trainer of the other branch is not here.
    expect(body.trainers.map((row: { id: string }) => row.id).sort()).toEqual(
      [ids.sami, ids.huda].sort(),
    );
    expect(
      body.trainers.find((row: { id: string }) => row.id === ids.sami),
    ).toMatchObject({
      available: true,
      activeMembers: 2,
      branchMembers: 2,
      frozen: 0,
      sessionsLeft: 6,
      endingSoon: 0,
    });
    expect((await members(ids.sami)).count).toBe(2);
    expect((await members()).rows).toEqual([
      expect.objectContaining({
        subscriptionId: ids.s3,
        sessionsLeft: 3,
        locked: false,
        status: "ACTIVE",
      }),
    ]);
  });

  it("moves members once, to a trainer of the branch, and keeps a line for each", async () => {
    await move({
      fromTrainerId: ids.sami,
      toTrainerId: ids.far,
      subscriptionIds: [ids.s1],
    }).expect(400);
    await move({
      fromTrainerId: ids.sami,
      toTrainerId: ids.sami,
      subscriptionIds: [ids.s1],
    }).expect(400);
    await move(
      { toTrainerId: ids.huda, subscriptionIds: [ids.s3] },
      tok.rec,
    ).expect(403);

    // One that has no trainer is not among this trainer's members, so it stays.
    const body = {
      fromTrainerId: ids.sami,
      toTrainerId: ids.huda,
      subscriptionIds: [ids.s1, ids.s3],
      reason: "إجازة المدرب",
    };
    expect((await move(body).expect(200)).body).toEqual({
      moved: 1,
      skipped: 1,
    });
    expect(await trainerOf(ids.s1)).toBe(ids.huda);
    expect(await trainerOf(ids.s3)).toBeNull();
    // Sent again, nobody is left to move.
    expect((await move(body).expect(200)).body).toEqual({
      moved: 0,
      skipped: 2,
    });
    const lines = await prisma.auditLog.findMany({
      where: { action: "SUBSCRIPTION_EDITED", entityId: ids.s1 },
    });
    expect(lines).toHaveLength(1);
    expect(lines[0].data).toMatchObject({
      trainerId: ids.huda,
      trainerIdFrom: ids.sami,
      reason: "إجازة المدرب",
    });
  });

  it("asks before a trainer goes past the most members one takes", async () => {
    await prisma.subscriptionSettings.upsert({
      where: { id: 1 },
      update: { trainerCapacity: 1 },
      create: { id: 1, trainerCapacity: 1 },
    });
    const body = { toTrainerId: ids.huda, subscriptionIds: [ids.s3] };
    const refused = await move(body).expect(409);
    expect(refused.body.message).toMatch(/^OVER_CAPACITY/);
    expect(await trainerOf(ids.s3)).toBeNull();
    expect(
      (await move({ ...body, overCapacity: true }).expect(200)).body,
    ).toEqual({ moved: 1, skipped: 0 });
    expect((await load()).unassigned).toBe(0);
  });

  it("still shows the members of a trainer who is no longer one here", async () => {
    await prisma.staffAssignment.deleteMany({ where: { userId: ids.sami } });
    const gone = (await load()).trainers.find(
      (row: { id: string }) => row.id === ids.sami,
    );
    expect(gone).toMatchObject({ available: false, branchMembers: 1 });
  });

  it("lists the sessions of a period and compares the trainers", async () => {
    const complete = async (sub: string) =>
      (
        await as(tok.manager)
          .post(
            `/subscriptions/${sub}/trainer-sessions`,
            { branchId: ids.a },
            idem(),
          )
          .expect(201)
      ).body.id as string;
    const kept = await complete(ids.s1);
    const undone = await complete(ids.s3);
    await as(tok.manager)
      .post(`/trainer-sessions/${undone}/reverse`, { reason: "سُجلت بالخطأ" })
      .expect(200);
    const period = `branchId=${ids.a}&from=${day(-1)}&to=${day(1)}`;
    const log = (
      await as(tok.manager).get(`/trainers/sessions?${period}`).expect(200)
    ).body;
    expect(log.count).toBe(2);
    expect(
      log.rows.find((row: { id: string }) => row.id === kept),
    ).toMatchObject({
      trainerId: ids.huda,
      source: "TRAINING_COMPLETED",
      reversed: false,
    });
    expect(
      log.rows.find((row: { id: string }) => row.id === undone).reversed,
    ).toBe(true);
    const compared = (
      await as(tok.manager).get(`/trainers/compare?${period}`).expect(200)
    ).body;
    expect(compared.renewalsMarked).toBe(false);
    expect(compared.rows[0]).toMatchObject({
      trainerId: ids.huda,
      sessions: 1,
      takenBack: 1,
      members: 1,
      newSubscriptions: 2,
      renewals: 0,
    });
    await as(tok.manager)
      .get(`/trainers/sessions?branchId=${ids.a}&from=${day(1)}&to=${day(-1)}`)
      .expect(400);
  });
});
