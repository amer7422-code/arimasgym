import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { addDays, todayIn } from "../src/common/dates";
import type { PrismaService } from "../src/prisma/prisma.service";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// TRN-FILE-01: a trainer's file and certificates, planning sessions with their trainer, marking them done or missed,
// and the month's report.
describe("the trainer's file and schedule (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};

  const http = () => request(app.getHttpServer());
  const as = (token: string) => {
    const send = (
      method: "get" | "post" | "put" | "delete",
      url: string,
      body?: object,
      key?: string,
    ) => {
      const r = http()[method](url).set("Authorization", `Bearer ${token}`);
      if (key) r.set("Idempotency-Key", key);
      return body ? r.send(body) : r;
    };
    return {
      get: (url: string) => send("get", url),
      post: (url: string, body: object = {}, key?: string) =>
        send("post", url, body, key),
      put: (url: string, body: object) => send("put", url, body),
      delete: (url: string) => send("delete", url),
    };
  };
  // The branch's own days, so a run near midnight asks for the same ones as the server.
  let timezone = "UTC";
  const day = (offset: number) => addDays(todayIn(timezone), offset);
  const plan = (body: object, token = tok.manager) =>
    as(token).post(
      "/trainers/appointments",
      { branchId: ids.a, minute: 1080, duration: 60, ...body },
      idem(),
    );
  const planned = async (body: object, token?: string): Promise<string> =>
    (await plan(body, token).expect(201)).body.created[0].id;
  const step = (id: string, name: string, body: object, token = tok.manager) =>
    as(token).post(`/trainers/appointments/${id}/${name}`, body);
  // As if its time has come.
  const begin = (id: string) =>
    prisma.trainerAppointment.update({
      where: { id },
      data: {
        startsAt: new Date(Date.now() - 1000),
        endsAt: new Date(Date.now() + 3_600_000),
      },
    });
  const left = async (sub: string) =>
    (await prisma.subscription.findUniqueOrThrow({ where: { id: sub } }))
      .remainingTrainerSessions;
  const stateOf = async (id: string) =>
    (await prisma.trainerAppointment.findUniqueOrThrow({ where: { id } }))
      .status;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (
      await staffWithToken(app, prisma, "+249972000001", [{ role: "OWNER" }])
    ).token;
    for (const [key, code] of [
      ["a", "TFA"],
      ["b", "TFB"],
    ])
      ids[key] = (
        await as(tok.owner)
          .post("/branches", { code, name: `فرع ${code}` })
          .expect(201)
      ).body.id;
    ({ timezone } = await prisma.branch.findUniqueOrThrow({
      where: { id: ids.a },
    }));
    const staff = async (
      phone: string,
      role: "BRANCH_MANAGER" | "RECEPTIONIST" | "TRAINER",
      branchId: string,
    ) => staffWithToken(app, prisma, phone, [{ role, branchId }]);
    tok.manager = (await staff("+249972000002", "BRANCH_MANAGER", ids.a)).token;
    tok.rec = (await staff("+249972000003", "RECEPTIONIST", ids.a)).token;
    tok.managerB = (
      await staff("+249972000004", "BRANCH_MANAGER", ids.b)
    ).token;
    const sami = await staff("+249972000005", "TRAINER", ids.a);
    const huda = await staff("+249972000006", "TRAINER", ids.a);
    tok.sami = sami.token;
    tok.huda = huda.token;
    ids.sami = sami.userId;
    ids.huda = huda.userId;
    const newPlan = async (body: object) =>
      (
        await as(tok.owner)
          .post("/plans", {
            durationDays: 30,
            price: "30000.00",
            access: "HOME_BRANCH",
            branchId: ids.a,
            trainerSessions: 3,
            ...body,
          })
          .expect(201)
      ).body.id as string;
    const byCompletion = await newPlan({ name: "تدريب خاص" });
    const atTheDoor = await newPlan({
      name: "تدريب مع الحضور",
      trainerSessionDeductionMode: "ON_EACH_CHECK_IN",
    });
    for (const [n, planId, trainerId] of [
      [1, byCompletion, ids.sami],
      [2, byCompletion, ids.sami],
      [3, atTheDoor, ids.sami],
      [4, byCompletion, undefined],
    ] as const) {
      ids[`m${n}`] = (
        await as(tok.rec)
          .post("/members", {
            fullName: `عضو ${n}`,
            phone: `+24997200010${n}`,
            homeBranchId: ids.a,
          })
          .expect(201)
      ).body.id;
      ids[`s${n}`] = (
        await as(tok.rec)
          .post(
            "/subscriptions",
            { memberId: ids[`m${n}`], planId, branchId: ids.a, trainerId },
            idem(),
          )
          .expect(201)
      ).body.id;
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it("opens a trainer's file for the managers of the branch and for the trainer alone", async () => {
    const url = (id: string) => `/trainers/${id}/file?branchId=${ids.a}`;
    const body = (await as(tok.manager).get(url(ids.sami)).expect(200)).body;
    expect(body).toMatchObject({
      trainer: { id: ids.sami, available: true },
      profile: { specialities: [], bio: null, experienceSince: null },
      certificates: [],
      load: { activeMembers: 3, branchMembers: 3, sessionsLeft: 9 },
      can: { manageProfile: false, plan: true },
    });
    const own = (await as(tok.sami).get(url(ids.sami)).expect(200)).body;
    expect(own.can).toEqual({ manageProfile: false, plan: true });
    await as(tok.huda).get(url(ids.sami)).expect(403);
    await as(tok.rec).get(url(ids.sami)).expect(403);
    await as(tok.managerB).get(url(ids.sami)).expect(403);
    await as(tok.owner)
      .get(`/trainers/${ids.sami}/file?branchId=${ids.b}`)
      .expect(404);
  });

  it("keeps the file and the certificates, for whoever may write them", async () => {
    const profile = {
      branchId: ids.a,
      specialities: ["قوة", " قوة ", "إصابات"],
      bio: "  يدرّب المبتدئين  ",
      experienceSince: 2015,
    };
    await as(tok.manager)
      .put(`/trainers/${ids.sami}/profile`, profile)
      .expect(403);
    await as(tok.owner)
      .put(`/trainers/${ids.sami}/profile`, {
        ...profile,
        experienceSince: 2099,
      })
      .expect(400);
    const saved = await as(tok.owner)
      .put(`/trainers/${ids.sami}/profile`, profile)
      .expect(200);
    expect(saved.body).toMatchObject({
      specialities: ["قوة", "إصابات"],
      bio: "يدرّب المبتدئين",
      experienceSince: 2015,
    });

    const certificates = `/trainers/${ids.sami}/certificates`;
    await as(tok.owner)
      .post(certificates, {
        branchId: ids.a,
        title: "إسعافات أولية",
        issuedOn: "2026-05-01",
        expiresOn: "2026-04-01",
      })
      .expect(400);
    const added = (
      await as(tok.owner)
        .post(certificates, {
          branchId: ids.a,
          title: "إسعافات أولية",
          expiresOn: day(20),
        })
        .expect(201)
    ).body;
    expect(added.state).toBe("SOON");
    await as(tok.manager)
      .delete(`${certificates}/${added.id}?branchId=${ids.a}`)
      .expect(403);
    const changed = await as(tok.owner)
      .put(`${certificates}/${added.id}`, {
        branchId: ids.a,
        title: "إسعافات أولية",
        issuer: "الهلال الأحمر",
      })
      .expect(200);
    expect(changed.body).toMatchObject({
      issuer: "الهلال الأحمر",
      state: "NO_END",
    });
    // Another trainer's address does not reach it.
    await as(tok.owner)
      .delete(
        `/trainers/${ids.huda}/certificates/${added.id}?branchId=${ids.a}`,
      )
      .expect(404);
    await as(tok.owner)
      .delete(`${certificates}/${added.id}?branchId=${ids.a}`)
      .expect(204);
    expect(
      (
        await as(tok.owner)
          .get(`/trainers/${ids.huda}/file?branchId=${ids.a}`)
          .expect(200)
      ).body.knownSpecialities,
    ).toEqual(expect.arrayContaining(["قوة", "إصابات"]));
  });

  it("plans sessions, every week too, and refuses what cannot be", async () => {
    const weekly = (
      await plan({ subscriptionId: ids.s1, date: day(1), weeks: 2 }).expect(201)
    ).body;
    expect(weekly.created).toHaveLength(2);
    expect(weekly.created[0]).toMatchObject({
      trainerId: ids.sami,
      start: "18:00",
      end: "19:00",
      status: "PLANNED",
      takesSession: true,
      problem: null,
    });
    const refused = async (body: object, code: string, token?: string) =>
      expect((await plan(body, token).expect(409)).body.message).toMatch(
        new RegExp(`^${code}`),
      );
    await refused(
      { subscriptionId: ids.s2, date: day(1), minute: 1110 },
      "TRAINER_BUSY",
    );
    await refused(
      { subscriptionId: ids.s2, date: day(0), minute: 0 },
      "PAST",
    );
    await refused(
      { subscriptionId: ids.s2, date: day(40) },
      "OUTSIDE_SUBSCRIPTION",
    );
    await refused({ subscriptionId: ids.s4, date: day(1) }, "NO_TRAINER");
    await plan({ subscriptionId: ids.s2, date: day(1) }, tok.rec).expect(403);
    await plan({ subscriptionId: ids.s2, date: day(1) }, tok.huda).expect(403);

    // Three sessions in the package, two of them planned: one more fits.
    const rest = (
      await plan({
        subscriptionId: ids.s1,
        date: day(2),
        minute: 600,
        weeks: 3,
      }).expect(201)
    ).body;
    expect(rest.created).toHaveLength(1);
    expect(rest.skipped.map((row: { problem: string }) => row.problem)).toEqual(
      ["NO_SESSIONS_LEFT", "NO_SESSIONS_LEFT"],
    );
    // Nothing is taken by planning.
    expect(await left(ids.s1)).toBe(3);

    // The trainer plans for their own members, and moves into a free hour only.
    const mine = await planned(
      { subscriptionId: ids.s2, date: day(3) },
      tok.sami,
    );
    const moved = await step(
      mine,
      "move",
      { date: day(1), minute: 1080, duration: 60 },
      tok.sami,
    ).expect(409);
    expect(moved.body.message).toMatch(/^TRAINER_BUSY/);
    await step(mine, "move", { date: day(3), minute: 660, duration: 45 })
      .expect(200)
      .expect((res) => {
        expect(res.body).toMatchObject({ start: "11:00", end: "11:45" });
      });
    await step(mine, "cancel", { reason: "طلب العضو" }, tok.huda).expect(403);
    await step(mine, "cancel", { reason: "طلب العضو" }).expect(200);
    await step(mine, "cancel", { reason: "طلب العضو" }).expect(409);
  });

  it("shows the week to the managers and to the trainer, each what is theirs", async () => {
    const week = `branchId=${ids.a}&from=${day(0)}&to=${day(6)}`;
    const all = (
      await as(tok.manager).get(`/trainers/schedule?${week}`).expect(200)
    ).body;
    expect(all.trainers).toHaveLength(2);
    expect(all.appointments.length).toBeGreaterThanOrEqual(3);
    expect(all.can).toEqual({ planAll: true, planOwn: false });
    const huda = (
      await as(tok.huda).get(`/trainers/schedule?${week}`).expect(200)
    ).body;
    expect(huda.trainers.map((row: { id: string }) => row.id)).toEqual([
      ids.huda,
    ]);
    expect(huda.appointments).toEqual([]);
    await as(tok.huda)
      .get(`/trainers/schedule?${week}&trainerId=${ids.sami}`)
      .expect(403);
    await as(tok.rec).get(`/trainers/schedule?${week}`).expect(403);
    await as(tok.manager)
      .get(`/trainers/schedule?branchId=${ids.a}&from=${day(0)}&to=${day(60)}`)
      .expect(400);
  });

  it("marks a session done through the same record as the member's file, and back", async () => {
    const id = await planned({
      subscriptionId: ids.s2,
      date: day(4),
      minute: 480,
    });
    const early = await step(id, "done", {}, tok.sami).expect(409);
    expect(early.body.message).toMatch(/^NOT_STARTED/);
    await begin(id);
    const done = await step(id, "done", {}, tok.sami).expect(200);
    expect(done.body).toMatchObject({ status: "DONE", sessionRecorded: true });
    expect(await left(ids.s2)).toBe(2);
    await step(id, "done", {}, tok.sami).expect(409);
    expect(await left(ids.s2)).toBe(2);
    // A recorded session is taken back with its own reason, not from the schedule.
    await step(id, "reopen", {}).expect(409);
    const { sessionId } = await prisma.trainerAppointment.findUniqueOrThrow({
      where: { id },
    });
    await as(tok.manager)
      .post(`/trainer-sessions/${sessionId}/reverse`, { reason: "سُجلت خطأ" })
      .expect(200);
    expect(await stateOf(id)).toBe("PLANNED");
    expect(await left(ids.s2)).toBe(3);

    // Recorded from the member's file, the planned one of the day closes by itself.
    await as(tok.manager)
      .post(
        `/subscriptions/${ids.s2}/trainer-sessions`,
        { branchId: ids.a },
        idem(),
      )
      .expect(201);
    expect(await stateOf(id)).toBe("DONE");
    expect(await left(ids.s2)).toBe(2);
  });

  it("takes nothing when the package's sessions go at the door", async () => {
    const id = await planned({
      subscriptionId: ids.s3,
      date: day(5),
      minute: 540,
    });
    await begin(id);
    const done = await step(id, "done", {}).expect(200);
    expect(done.body).toMatchObject({
      status: "DONE",
      takesSession: false,
      sessionRecorded: false,
    });
    expect(await left(ids.s3)).toBe(3);
    await step(id, "reopen", {}, tok.sami).expect(403);
    await step(id, "reopen", {}).expect(200);
    await step(id, "done", {}).expect(200);
  });

  it("gives a missed session one other time", async () => {
    const id = await planned({
      subscriptionId: ids.s2,
      date: day(6),
      minute: 480,
    });
    await begin(id);
    await step(id, "missed", {}, tok.sami).expect(200);
    expect(await left(ids.s2)).toBe(2);
    const period = `branchId=${ids.a}&from=${day(-1)}&to=${day(1)}`;
    const list = async () =>
      (await as(tok.manager).get(`/trainers/missed?${period}`).expect(200))
        .body;
    expect(await list()).toMatchObject({ waiting: 1 });
    const other = { subscriptionId: ids.s2, minute: 780, makeUpForId: id };
    const instead = await planned({ ...other, date: day(7) });
    expect(
      (await plan({ ...other, date: day(8) }).expect(409)).body.message,
    ).toMatch(/^ALREADY_MADE_UP/);
    expect(await list()).toMatchObject({ waiting: 0 });
    const file = (
      await as(tok.manager)
        .get(`/trainers/appointments/member/${ids.m2}?branchId=${ids.a}`)
        .expect(200)
    ).body;
    expect(file.map((row: { id: string }) => row.id)).toEqual([instead]);
    // Cancelled, the missed one waits for another time again.
    await step(instead, "cancel", { reason: "سافر العضو" }).expect(200);
    expect(await list()).toMatchObject({ waiting: 1 });
  });

  it("says when the member has moved to another trainer", async () => {
    const [first] = await prisma.trainerAppointment.findMany({
      where: { subscriptionId: ids.s1, status: "PLANNED" },
      orderBy: { startsAt: "asc" },
    });
    await prisma.subscription.update({
      where: { id: ids.s1 },
      data: { trainerId: ids.huda },
    });
    await begin(first.id);
    const refused = await step(first.id, "done", {}).expect(409);
    expect(refused.body.message).toMatch(/^TRAINER_CHANGED/);
    const rows = (
      await as(tok.manager)
        .get(`/trainers/appointments/member/${ids.m1}?branchId=${ids.a}`)
        .expect(200)
    ).body;
    expect(rows[0].problem).toBe("TRAINER_CHANGED");
    await prisma.subscription.update({
      where: { id: ids.s1 },
      data: { trainerId: ids.sami },
    });
  });

  it("puts the day, the busy hours and the month together", async () => {
    const today = (
      await as(tok.manager).get(`/trainers/today?branchId=${ids.a}`).expect(200)
    ).body;
    const sami = today.trainers.find(
      (row: { id: string }) => row.id === ids.sami,
    );
    expect(
      sami.rows.find(
        (row: { subscriptionId: string }) => row.subscriptionId === ids.s2,
      ),
    ).toMatchObject({ sessionsToday: 1, cameAt: null });

    const hours = (
      await as(tok.manager)
        .get(
          `/trainers/hours?branchId=${ids.a}&from=${day(-1)}&to=${day(14)}&trainerId=${ids.sami}`,
        )
        .expect(200)
    ).body;
    expect(hours.total).toBe(
      hours.cells.reduce(
        (sum: number, cell: { count: number }) => sum + cell.count,
        0,
      ),
    );
    expect(hours.total).toBeGreaterThanOrEqual(4);

    const month = day(0).slice(0, 7);
    const url = `/trainers/${ids.sami}/report?branchId=${ids.a}&month=${month}`;
    const report = (await as(tok.sami).get(url).expect(200)).body;
    expect(report).toMatchObject({
      month,
      sessions: 1,
      takenBack: 1,
      members: 1,
      done: 2,
      missed: 1,
      attendanceRate: 67,
      newSubscriptions: 3,
      renewals: 0,
      renewalsMarked: false,
      renewalRate: null,
    });
    expect(report.series).toHaveLength(6);
    expect(report.series.at(-1)).toEqual({ month, sessions: 1 });
    await as(tok.huda).get(url).expect(403);
    await as(tok.manager)
      .get(`/trainers/${ids.sami}/report?branchId=${ids.a}&month=2026-13`)
      .expect(400);
  });
});
