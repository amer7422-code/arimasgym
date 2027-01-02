import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { addDays, todayIn } from "../src/common/dates";
import type { PrismaService } from "../src/prisma/prisma.service";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// FOLLOW-UP-01: contacts with their results, ready texts, steps that open one after the other, and the two reports.
describe("calls and follow-up (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const ZONE = "Africa/Khartoum";
  const DAY = 86_400_000;
  let phone = 249_976_100_000;

  const as = (who: string) => {
    const signed = (r: request.Test) =>
      r.set("Authorization", `Bearer ${tok[who]}`);
    const http = () => request(app.getHttpServer());
    return {
      get: (url: string) => signed(http().get(url)),
      post: (url: string, body: object = {}) =>
        signed(http().post(url)).set("Idempotency-Key", idem()).send(body),
      put: (url: string, body: object) => signed(http().put(url)).send(body),
      patch: (url: string, body: object) =>
        signed(http().patch(url)).send(body),
      del: (url: string) => signed(http().delete(url)),
    };
  };
  const day = (value: string | Date | null) =>
    value ? todayIn(ZONE, new Date(value)) : null;
  const today = () => todayIn(ZONE);
  const newLead = async (fullName: string, extra: object = {}) =>
    (
      await as("sara")
        .post("/leads", {
          branchId: ids.a,
          fullName,
          phone: `+${++phone}`,
          ...extra,
        })
        .expect(201)
    ).body;
  const newMember = async (fullName: string): Promise<string> =>
    (
      await as("sara")
        .post("/members", {
          fullName,
          phone: `+${++phone}`,
          homeBranchId: ids.a,
        })
        .expect(201)
    ).body.id;
  const leadNow = (id: string) =>
    prisma.lead.findUniqueOrThrow({ where: { id } });
  const openOf = (memberId: string) =>
    prisma.memberFollowUp.findMany({ where: { memberId, status: "OPEN" } });
  const step = (afterDays: number, channel = "CALL", more: object = {}) => ({
    afterDays,
    channel,
    ...more,
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (
      await staffWithToken(app, prisma, "+249976000001", [{ role: "OWNER" }])
    ).token;
    ids.a = (
      await as("owner")
        .post("/branches", { code: "FUA", name: "فرع أ" })
        .expect(201)
    ).body.id;
    ids.b = (
      await as("owner")
        .post("/branches", { code: "FUB", name: "فرع ب" })
        .expect(201)
    ).body.id;
    const person = async (
      key: string,
      number: string,
      role: "BRANCH_MANAGER" | "RECEPTIONIST" | "TRAINER",
      branchId = ids.a,
    ) => {
      const made = await staffWithToken(app, prisma, number, [
        { role, branchId },
      ]);
      tok[key] = made.token;
      ids[key] = made.userId;
    };
    await person("manager", "+249976000002", "BRANCH_MANAGER");
    await person("sara", "+249976000003", "RECEPTIONIST");
    await person("omar", "+249976000004", "RECEPTIONIST");
    await person("trainer", "+249976000005", "TRAINER");
    await person("other", "+249976000006", "RECEPTIONIST", ids.b);
  });

  afterAll(async () => {
    await app.close();
  });

  it("keeps ready texts that only the owner writes and whoever follows up reads", async () => {
    await as("manager").post("/follow-up/templates/starters").expect(403);
    const added = (
      await as("owner").post("/follow-up/templates/starters").expect(200)
    ).body;
    expect(added.templates).toHaveLength(6);
    // A second press adds nothing twice.
    expect(
      (await as("owner").post("/follow-up/templates/starters").expect(200)).body
        .templates,
    ).toHaveLength(6);

    const text = {
      situation: "GENERAL",
      title: "نص عام",
      body: "أهلاً {first_name} من {club}",
    };
    await as("owner")
      .post("/follow-up/templates", { ...text, body: "أهلاً {nmae}" })
      .expect(400);
    await as("sara").post("/follow-up/templates", text).expect(403);
    ids.text = (
      await as("owner").post("/follow-up/templates", text).expect(201)
    ).body.id;
    await as("owner")
      .put(`/follow-up/templates/${ids.text}`, { ...text, isActive: false })
      .expect(200);

    const seen = (await as("sara").get("/follow-up/templates").expect(200))
      .body;
    expect(seen.actions).toEqual({ manage: false });
    expect(seen.templates).toHaveLength(6);
    expect(
      (await as("owner").get("/follow-up/templates").expect(200)).body
        .templates,
    ).toHaveLength(7);
    await as("trainer").get("/follow-up/templates").expect(403);
    await as("owner").del(`/follow-up/templates/${ids.text}`).expect(204);
    await as("owner").del(`/follow-up/templates/${ids.text}`).expect(404);
  });

  it("writes steps in the order of their days, and one set that starts by itself for a branch", async () => {
    const steps = {
      name: "استفسار جديد",
      audience: "LEAD",
      starts: "NEW_LEAD",
      branchId: ids.a,
      steps: [step(0, "WHATSAPP", { note: "رحّب به" }), step(2)],
    };
    await as("manager").post("/follow-up/sequences", steps).expect(403);
    await as("owner")
      .post("/follow-up/sequences", { ...steps, steps: [step(2), step(1)] })
      .expect(400);
    await as("owner")
      .post("/follow-up/sequences", { ...steps, steps: [] })
      .expect(400);
    await as("owner")
      .post("/follow-up/sequences", { ...steps, audience: "MEMBER" })
      .expect(400);
    await as("owner")
      .post("/follow-up/sequences", {
        ...steps,
        steps: [step(0, "CALL", { templateId: ids.a })],
      })
      .expect(400);
    const made = (
      await as("owner").post("/follow-up/sequences", steps).expect(201)
    ).body;
    expect(made).toMatchObject({
      branchName: "فرع أ",
      running: 0,
      isActive: true,
    });
    expect(made.steps[0]).toEqual({
      afterDays: 0,
      channel: "WHATSAPP",
      templateId: null,
      note: "رحّب به",
    });
    ids.leadSteps = made.id;
    await as("owner")
      .post("/follow-up/sequences", { ...steps, name: "أخرى" })
      .expect(409);
    expect(
      (
        await as("sara")
          .get(`/follow-up/sequences?branchId=${ids.a}`)
          .expect(200)
      ).body,
    ).toMatchObject({
      sequences: [{ id: ids.leadSteps }],
      actions: { manage: false },
    });
  });

  it("starts the steps of a new lead by itself, and each contact opens the next one", async () => {
    const lead = await newLead("منى علي", { assignedToId: ids.sara });
    ids.lead = lead.id;
    expect(day(lead.nextFollowUpAt)).toBe(today());
    // A date that staff choose leaves the steps out.
    const chosen = await newLead("هدى حسن", {
      nextFollowUpAt: new Date(Date.now() + 5 * DAY).toISOString(),
    });
    expect(
      await prisma.followUpRun.count({ where: { leadId: chosen.id } }),
    ).toBe(0);

    const runs = (
      await as("sara").get(`/follow-up/runs?branchId=${ids.a}`).expect(200)
    ).body.runs;
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      kind: "LEAD",
      person: { id: ids.lead, name: "منى علي" },
      step: 1,
      steps: 2,
      channel: "WHATSAPP",
      note: "رحّب به",
      byItself: true,
    });

    await as("sara")
      .post(`/leads/${ids.lead}/follow-ups`, {
        channel: "CALL",
        result: "NO_ANSWER",
      })
      .expect(201);
    let now = await leadNow(ids.lead!);
    expect([now.status, now.contactedAt, day(now.nextFollowUpAt)]).toEqual([
      "NEW",
      null,
      addDays(today(), 2),
    ]);
    const first = await prisma.leadFollowUp.findFirstOrThrow({
      where: { leadId: ids.lead },
    });
    expect([first.channel, first.result, first.note, day(first.dueAt)]).toEqual(
      ["CALL", "NO_ANSWER", "", today()],
    );

    await as("sara")
      .post(`/leads/${ids.lead}/follow-ups`, {
        channel: "CALL",
        result: "INTERESTED",
        note: "تريد باقة شهر",
      })
      .expect(201);
    now = await leadNow(ids.lead!);
    expect([now.status, day(now.contactedAt), now.nextFollowUpAt]).toEqual([
      "CONTACTED",
      today(),
      null,
    ]);
    const ended = (
      await as("sara")
        .get(`/follow-up/runs?branchId=${ids.a}&leadId=${ids.lead}`)
        .expect(200)
    ).body.runs;
    expect(ended[0]).toMatchObject({
      status: "FINISHED",
      stopReason: null,
      dueAt: null,
    });
    // A contact says something, as it always had to.
    await as("sara")
      .post(`/leads/${ids.lead}/follow-ups`, { channel: "CALL" })
      .expect(400);
    await as("sara")
      .post(`/leads/${ids.lead}/follow-ups`, {
        channel: "CALL",
        result: "HAPPY",
      })
      .expect(400);
  });

  it("stops the steps of a lead that is lost, and keeps the day it happened", async () => {
    const lead = await newLead("سامي عمر");
    await as("sara").patch(`/leads/${lead.id}`, { status: "LOST" }).expect(200);
    expect(day((await leadNow(lead.id)).lostAt)).toBe(today());
    expect(
      await prisma.followUpRun.findFirst({ where: { leadId: lead.id } }),
    ).toMatchObject({ status: "STOPPED", stopReason: "LOST" });
    await as("sara")
      .post("/follow-up/runs", { sequenceId: ids.leadSteps, leadId: lead.id })
      .expect(409);
  });

  it("opens a member’s steps one after the other, and stops them when the member subscribes", async () => {
    const steps = {
      name: "عودة بعد الانقطاع",
      audience: "MEMBER",
      starts: "MANUAL",
      steps: [step(0), step(3, "WHATSAPP"), step(7)],
    };
    ids.memberSteps = (
      await as("owner").post("/follow-up/sequences", steps).expect(201)
    ).body.id;
    ids.member = await newMember("عضو المتابعة");
    const start = { sequenceId: ids.memberSteps, memberId: ids.member };
    await as("sara")
      .post("/follow-up/runs", { ...start, leadId: ids.lead })
      .expect(400);
    await as("sara")
      .post("/follow-up/runs", { ...start, sequenceId: ids.leadSteps })
      .expect(400);
    await as("other").post("/follow-up/runs", start).expect(404);
    await as("sara")
      .post("/follow-up/runs", { ...start, assignedToId: ids.other })
      .expect(400);
    await as("sara").post("/follow-up/runs", start).expect(201);
    await as("omar").post("/follow-up/runs", start).expect(409);

    let [open] = await openOf(ids.member);
    expect(open).toMatchObject({
      channel: "CALL",
      assignedToId: ids.sara,
      runStep: 0,
      planned: true,
    });
    await as("sara")
      .patch(`/member-follow-ups/${open!.id}`, {
        status: "DONE",
        result: "ANSWERED",
        outcome: "سيعود قريباً",
      })
      .expect(200);
    [open] = await openOf(ids.member);
    expect([open!.channel, open!.runStep, day(open!.dueAt)]).toEqual([
      "WHATSAPP",
      1,
      addDays(today(), 3),
    ]);
    const listed = (
      await as("sara").get(`/members/${ids.member}/follow-ups`).expect(200)
    ).body;
    expect(
      listed.find((one: { id: string }) => one.id === open!.id).step,
    ).toEqual({
      name: "عودة بعد الانقطاع",
      number: 2,
      of: 3,
      templateId: null,
    });

    // The steps that somebody has gone through are switched off, not deleted.
    await as("owner")
      .del(`/follow-up/sequences/${ids.memberSteps}`)
      .expect(409);
    const plan = (
      await as("owner")
        .post("/plans", {
          name: "باقة مجانية",
          durationDays: 30,
          price: "0.00",
          access: "HOME_BRANCH",
          branchId: ids.a,
        })
        .expect(201)
    ).body.id;
    await as("sara")
      .post("/subscriptions", {
        memberId: ids.member,
        planId: plan,
        branchId: ids.a,
      })
      .expect(201);
    expect(await openOf(ids.member)).toHaveLength(0);
    expect(
      await prisma.followUpRun.findFirst({ where: { memberId: ids.member } }),
    ).toMatchObject({ status: "STOPPED", stopReason: "SUBSCRIBED" });
  });

  it("leaves the open follow-up when staff stop the steps", async () => {
    const memberId = await newMember("عضو آخر");
    const run = (
      await as("sara")
        .post("/follow-up/runs", { sequenceId: ids.memberSteps, memberId })
        .expect(201)
    ).body;
    await as("trainer").post(`/follow-up/runs/${run.id}/stop`).expect(403);
    expect(
      (await as("sara").post(`/follow-up/runs/${run.id}/stop`).expect(200))
        .body,
    ).toMatchObject({ status: "STOPPED", stopReason: "STAFF" });
    await as("sara").post(`/follow-up/runs/${run.id}/stop`).expect(409);
    const [open] = await openOf(memberId);
    await as("sara")
      .patch(`/member-follow-ups/${open!.id}`, { status: "DONE" })
      .expect(200);
    expect(await openOf(memberId)).toHaveLength(0);
  });

  it("records a contact that nobody had planned, and plans the next one", async () => {
    const nextDueAt = new Date(Date.now() + 4 * DAY).toISOString();
    const body = {
      channel: "VISIT",
      result: "CALL_LATER",
      note: "مرّ على الاستقبال",
      nextDueAt,
    };
    await as("other").post(`/members/${ids.member}/contacts`, body).expect(404);
    await as("trainer")
      .post(`/members/${ids.member}/contacts`, body)
      .expect(403);
    const made = (
      await as("omar").post(`/members/${ids.member}/contacts`, body).expect(201)
    ).body;
    expect(made).toMatchObject({
      status: "DONE",
      planned: false,
      result: "CALL_LATER",
      outcome: "مرّ على الاستقبال",
      step: null,
    });
    const [open] = await openOf(ids.member!);
    expect(open).toMatchObject({
      assignedToId: ids.omar,
      channel: "VISIT",
      planned: true,
      dueAt: new Date(nextDueAt),
    });
  });

  it("lists every contact for a manager and one’s own for everybody else", async () => {
    const log = async (who: string, more = "") =>
      (
        await as(who)
          .get(
            `/follow-up/contacts?branchId=${ids.a}&from=${today()}&to=${today()}${more}`,
          )
          .expect(200)
      ).body;
    const all = await log("manager");
    // Two with the first lead, one step of each member, and the unplanned visit.
    expect(all.total).toBe(5);
    expect(all.summary).toMatchObject({ withResult: 4, reached: 3 });
    expect(all.staff.map((one: { id: string }) => one.id)).toEqual(
      expect.arrayContaining([ids.sara, ids.omar]),
    );
    const own = await log("omar");
    expect([own.total, own.staff]).toEqual([1, []]);
    expect(own.items[0]).toMatchObject({
      kind: "MEMBER",
      channel: "VISIT",
      dueAt: null,
      person: { id: ids.member },
    });
    // Somebody else's are not reached by asking for them.
    expect((await log("omar", `&staffId=${ids.sara}`)).total).toBe(1);
    expect(
      (await log("manager", `&staffId=${ids.sara}&kind=LEAD&result=NO_ANSWER`))
        .total,
    ).toBe(1);
    expect((await log("manager", "&channel=VISIT")).total).toBe(1);
    expect((await log("manager", "&page=2&pageSize=4")).items).toHaveLength(1);
    await as("other")
      .get(
        `/follow-up/contacts?branchId=${ids.a}&from=${today()}&to=${today()}`,
      )
      .expect(403);
    await as("manager")
      .get(
        `/follow-up/contacts?branchId=${ids.a}&from=2025-01-01&to=${today()}`,
      )
      .expect(400);
  });

  it("tells whether the contacts that were due were made on time, with the days of grace of the branch", async () => {
    const memberId = await newMember("عضو المواعيد");
    const ago = (days: number) => new Date(Date.now() - days * DAY);
    const base = {
      memberId,
      branchId: ids.a!,
      channel: "CALL",
      createdById: ids.sara!,
    };
    await prisma.memberFollowUp.createMany({
      data: [
        {
          ...base,
          assignedToId: ids.omar,
          dueAt: ago(10),
          status: "DONE",
          doneAt: ago(10),
          doneById: ids.omar,
        },
        {
          ...base,
          assignedToId: ids.omar,
          dueAt: ago(10),
          status: "DONE",
          doneAt: ago(9),
          doneById: ids.omar,
        },
        { ...base, assignedToId: ids.sara, dueAt: ago(10) },
        {
          ...base,
          assignedToId: ids.sara,
          dueAt: ago(10),
          status: "CANCELLED",
          doneAt: ago(10),
        },
        {
          ...base,
          assignedToId: ids.sara,
          dueAt: ago(10),
          status: "DONE",
          doneAt: ago(10),
          doneById: ids.sara,
          planned: false,
        },
      ],
    });
    const period = `branchId=${ids.a}&from=${addDays(today(), -12)}&to=${addDays(today(), -8)}`;
    const report = async (who: string) =>
      (await as(who).get(`/follow-up/on-time?${period}`).expect(200)).body;
    expect(await report("manager")).toMatchObject({
      graceDays: 0,
      goalPercent: null,
      total: { onTime: 1, late: 1, missed: 1, waiting: 0 },
      percent: 33,
      ownOnly: false,
      rows: [
        { staff: { id: ids.omar }, percent: 50 },
        { staff: { id: ids.sara }, percent: 0 },
      ],
    });
    expect(await report("omar")).toMatchObject({
      ownOnly: true,
      percent: 50,
      rows: [{ staff: { id: ids.omar } }],
    });

    await as("manager")
      .put("/follow-up/settings", {
        branchId: ids.a,
        graceDays: 1,
        goalPercent: 80,
      })
      .expect(403);
    await as("owner")
      .put("/follow-up/settings", {
        branchId: ids.a,
        graceDays: 8,
        goalPercent: 80,
      })
      .expect(400);
    await as("owner")
      .put("/follow-up/settings", {
        branchId: ids.a,
        graceDays: 1,
        goalPercent: 80,
      })
      .expect(200);
    expect(await report("manager")).toMatchObject({
      graceDays: 1,
      goalPercent: 80,
      total: { onTime: 2, late: 0, missed: 1 },
      percent: 66,
    });
    await as("trainer").get(`/follow-up/on-time?${period}`).expect(403);
  });

  it("shows how far the leads of a period have come, to whoever sees the reports", async () => {
    const url = `/follow-up/funnel?branchId=${ids.a}&from=${today()}&to=${today()}`;
    await as("sara").get(url).expect(403);
    expect((await as("manager").get(url).expect(200)).body).toMatchObject({
      total: 3,
      contacted: 1,
      trial: 0,
      converted: 0,
      lost: 1,
      lostAt: { NEW: 1, CONTACTED: 0, TRIAL: 0 },
      openAt: { NEW: 1, CONTACTED: 1, TRIAL: 0 },
    });
  });

  it("asks for a result where Settings require one", async () => {
    await as("owner")
      .put("/screen-layouts/followUp", { fields: { result: "REQUIRED" } })
      .expect(200);
    await as("sara")
      .post(`/leads/${ids.lead}/follow-ups`, {
        channel: "CALL",
        note: "اتصلت بها",
      })
      .expect(400);
    await as("sara")
      .post(`/members/${ids.member}/contacts`, {
        channel: "CALL",
        note: "اتصلت به",
      })
      .expect(400);
    await as("sara")
      .post(`/leads/${ids.lead}/follow-ups`, {
        channel: "CALL",
        note: "اتصلت بها",
        result: "ANSWERED",
      })
      .expect(201);
  });
});
