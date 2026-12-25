import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { todayIn } from "../src/common/dates";
import type { PrismaService } from "../src/prisma/prisma.service";
import { createTestApp, resetDatabase, staffWithToken } from "./helpers";

// LEADS-02: a staff member for each lead: who may choose whom, the filter, the comparison and the alert.
describe("a staff member for each lead (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let phone = 249_975_100_000;

  const as = (token: string) => ({
    get: (url: string) =>
      request(app.getHttpServer())
        .get(url)
        .set("Authorization", `Bearer ${token}`),
    post: (url: string, body: object) =>
      request(app.getHttpServer())
        .post(url)
        .set("Authorization", `Bearer ${token}`)
        .send(body),
    put: (url: string, body: object) =>
      request(app.getHttpServer())
        .put(url)
        .set("Authorization", `Bearer ${token}`)
        .send(body),
    patch: (url: string, body: object) =>
      request(app.getHttpServer())
        .patch(url)
        .set("Authorization", `Bearer ${token}`)
        .send(body),
  });
  const newLead = async (
    token: string,
    fullName: string,
    extra: object = {},
  ): Promise<string> =>
    (
      await as(token)
        .post("/leads", {
          branchId: ids.a,
          fullName,
          phone: `+${++phone}`,
          ...extra,
        })
        .expect(201)
    ).body.id;
  const give = (
    token: string,
    leadIds: string[],
    assignedToId: string | null,
    branchId = ids.a,
  ) => as(token).post("/leads/assign", { branchId, leadIds, assignedToId });
  const holder = async (id: string) =>
    (await prisma.lead.findUniqueOrThrow({ where: { id } })).assignedToId;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (
      await staffWithToken(app, prisma, "+249975000001", [{ role: "OWNER" }])
    ).token;
    ids.a = (
      await as(tok.owner)
        .post("/branches", { code: "LAA", name: "فرع أ" })
        .expect(201)
    ).body.id;
    ids.b = (
      await as(tok.owner)
        .post("/branches", { code: "LAB", name: "فرع ب" })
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
    await person("manager", "+249975000002", "BRANCH_MANAGER");
    await person("sara", "+249975000003", "RECEPTIONIST");
    await person("omar", "+249975000004", "RECEPTIONIST");
    await person("trainer", "+249975000005", "TRAINER");
    await person("other", "+249975000006", "RECEPTIONIST", ids.b);
  });

  afterAll(async () => {
    await app.close();
  });

  it("records a lead for oneself, or for others with lead.assign", async () => {
    ids.first = await newLead(tok.sara!, "منى علي", { assignedToId: ids.sara });
    await as(tok.sara!)
      .post("/leads", {
        branchId: ids.a,
        fullName: "هدى حسن",
        phone: "+249975200001",
        assignedToId: ids.omar,
      })
      .expect(403);
    ids.second = await newLead(tok.manager!, "هدى حسن", {
      assignedToId: ids.omar,
    });
    ids.third = await newLead(tok.sara!, "سامي عمر");
    expect([
      await holder(ids.first),
      await holder(ids.second),
      await holder(ids.third),
    ]).toEqual([ids.sara, ids.omar, null]);
    // A trainer does not work on leads, and staff of another branch do not work on these.
    for (const id of [ids.trainer, ids.other]) {
      await as(tok.manager!)
        .post("/leads", {
          branchId: ids.a,
          fullName: "نور صالح",
          phone: "+249975200002",
          assignedToId: id,
        })
        .expect(400);
    }
  });

  it("lists who can look after the leads, with what each has", async () => {
    const seen = (
      await as(tok.sara!).get(`/leads/staff?branchId=${ids.a}`).expect(200)
    ).body;
    expect(seen).toMatchObject({ canAssign: false, unassigned: 1 });
    const names = seen.staff.map((one: { id: string }) => one.id);
    expect(names).toEqual(
      expect.arrayContaining([ids.manager, ids.sara, ids.omar]),
    );
    expect(names).not.toContain(ids.trainer);
    expect(names).not.toContain(ids.other);
    expect(
      seen.staff.find((one: { id: string }) => one.id === ids.sara),
    ).toEqual({
      id: ids.sara,
      name: "Staff 0003",
      eligible: true,
      open: 1,
      overdue: 0,
    });
    expect(
      (await as(tok.manager!).get(`/leads/staff?branchId=${ids.a}`).expect(200))
        .body.canAssign,
    ).toBe(true);
    await as(tok.trainer!).get(`/leads/staff?branchId=${ids.a}`).expect(403);
    await as(tok.sara!).get(`/leads/staff?branchId=${ids.b}`).expect(403);
  });

  it("lets a person take a free lead and give back their own, never a colleague’s", async () => {
    await give(tok.sara!, [ids.second!], ids.sara!).expect(403);
    await give(tok.sara!, [ids.second!], null).expect(403);
    await give(tok.sara!, [ids.third!], ids.omar!).expect(403);
    expect(
      (await give(tok.sara!, [ids.third!], ids.sara!).expect(200)).body,
    ).toEqual({ assigned: 1, skipped: 0 });
    expect(
      (await give(tok.sara!, [ids.third!], null).expect(200)).body,
    ).toEqual({ assigned: 1, skipped: 0 });
    expect(await holder(ids.third!)).toBeNull();
    expect(
      await prisma.auditLog.count({
        where: { action: "LEAD_ASSIGNED", entity: "lead", entityId: ids.third },
      }),
    ).toBe(2);
    expect(
      await prisma.outboxEvent.count({
        where: { eventType: "crm.lead.assigned", aggregateId: ids.third },
      }),
    ).toBe(2);
  });

  it("gives several open leads at once and leaves closed ones as they are", async () => {
    const lost = await newLead(tok.omar!, "ليلى آدم", {
      assignedToId: ids.omar,
    });
    await as(tok.omar!).patch(`/leads/${lost}`, { status: "LOST" }).expect(200);
    expect(
      (
        await give(
          tok.manager!,
          [ids.second!, ids.third!, lost],
          ids.sara!,
        ).expect(200)
      ).body,
    ).toEqual({ assigned: 2, skipped: 1 });
    expect([
      await holder(ids.second!),
      await holder(ids.third!),
      await holder(lost),
    ]).toEqual([ids.sara, ids.sara, ids.omar]);
    await give(tok.manager!, [lost], ids.sara!).expect(404);
    await give(tok.manager!, [ids.second!], ids.trainer!).expect(400);
    await give(tok.owner!, [ids.second!], ids.other!, ids.b).expect(404);
    await as(tok.manager!)
      .post("/leads/assign", { branchId: ids.a, leadIds: [ids.second] })
      .expect(400);
    await as(tok.manager!)
      .post("/leads/assign", {
        branchId: ids.a,
        leadIds: [],
        assignedToId: null,
      })
      .expect(400);
    expect(
      (await give(tok.manager!, [ids.third!], null).expect(200)).body.assigned,
    ).toBe(1);
  });

  it("narrows the list, the stages and the calendar to one person, or to the leads nobody has", async () => {
    const list = async (assignedTo: string) =>
      (
        await as(tok.sara!)
          .get(`/leads?branchId=${ids.a}&assignedTo=${assignedTo}`)
          .expect(200)
      ).body.items;
    expect(
      (await list(ids.sara!)).map((lead: { id: string }) => lead.id).sort(),
    ).toEqual([ids.first, ids.second].sort());
    expect((await list(ids.sara!))[0].assignedTo).toEqual({
      id: ids.sara,
      name: "Staff 0003",
    });
    expect(await list("none")).toEqual([
      expect.objectContaining({ id: ids.third, assignedTo: null }),
    ]);
    await as(tok.sara!)
      .get(`/leads?branchId=${ids.a}&assignedTo=someone`)
      .expect(400);

    const board = (
      await as(tok.sara!)
        .get(`/leads/board?branchId=${ids.a}&assignedTo=${ids.sara}`)
        .expect(200)
    ).body;
    expect(board.stages.map((stage: { count: number }) => stage.count)).toEqual(
      [2, 0, 0, 0, 0],
    );
    await prisma.lead.update({
      where: { id: ids.first },
      data: { nextFollowUpAt: new Date("2027-03-10T09:00:00.000Z") },
    });
    const month = async (assignedTo: string) =>
      (
        await as(tok.sara!)
          .get(
            `/leads/calendar?branchId=${ids.a}&month=2027-03&assignedTo=${assignedTo}`,
          )
          .expect(200)
      ).body.items.length;
    expect([await month(ids.sara!), await month(ids.omar!)]).toEqual([1, 0]);
  });

  it("compares staff in the report, and tells each reader which late follow-ups are theirs", async () => {
    await as(tok.omar!)
      .post(`/leads/${ids.third}/follow-ups`, { note: "اتصلت به" })
      .expect(201);
    await prisma.lead.update({
      where: { id: ids.second },
      data: { nextFollowUpAt: new Date(Date.now() - 3 * 86_400_000) },
    });
    const today = todayIn(
      (await prisma.branch.findUniqueOrThrow({ where: { id: ids.a } }))
        .timezone,
    );
    const { staff } = (
      await as(tok.manager!)
        .get(`/leads/funnel?branchId=${ids.a}&from=${today}&to=${today}`)
        .expect(200)
    ).body;
    expect(staff).toEqual([
      {
        id: ids.sara,
        name: "Staff 0003",
        total: 2,
        contacted: 0,
        converted: 0,
        lost: 0,
        followUps: 0,
        open: 2,
        overdue: 1,
      },
      {
        id: ids.omar,
        name: "Staff 0004",
        total: 1,
        contacted: 1,
        converted: 0,
        lost: 1,
        followUps: 1,
        open: 0,
        overdue: 0,
      },
      {
        id: null,
        name: null,
        total: 1,
        contacted: 1,
        converted: 0,
        lost: 0,
        followUps: 0,
        open: 1,
        overdue: 0,
      },
    ]);
    const card = async (token: string) =>
      (await as(token).get("/notifications").expect(200)).body.items.find(
        (item: { kind: string }) => item.kind === "leads.follow_up_due",
      );
    expect(await card(tok.sara!)).toMatchObject({ count: 1, mineCount: 1 });
    expect(await card(tok.omar!)).not.toHaveProperty("mineCount");
  });

  it("gives every lead of a file to one person, and asks for one when Settings require it", async () => {
    const file = (token: string, extra: object, dryRun = false) =>
      as(token).post("/leads/import", {
        branchId: ids.a,
        dryRun,
        csv: `full_name,phone\nعلي حسن,+${++phone}`,
        ...extra,
      });
    expect(
      (await file(tok.manager!, { assignedToId: ids.omar }).expect(200)).body,
    ).toMatchObject({ ok: true, imported: 1 });
    expect(
      await prisma.lead.count({
        where: { fullName: "علي حسن", assignedToId: ids.omar },
      }),
    ).toBe(1);

    await as(tok.owner!)
      .put("/screen-layouts/leads", { fields: { assignedTo: "REQUIRED" } })
      .expect(200);
    await file(tok.manager!, {}, true).expect(400);
    const refused = await as(tok.sara!)
      .post("/leads", {
        branchId: ids.a,
        fullName: "نور صالح",
        phone: "+249975200003",
      })
      .expect(400);
    expect(refused.body.message).toEqual([
      "assignedToId is required on the leads screen",
    ]);
    await as(tok.sara!)
      .post("/leads", {
        branchId: ids.a,
        fullName: "نور صالح",
        phone: "+249975200003",
        assignedToId: ids.sara,
      })
      .expect(201);
  });

  it("keeps someone who left on the list while they still have open leads", async () => {
    await prisma.user.update({
      where: { id: ids.omar },
      data: { status: "DISABLED" },
    });
    const { staff } = (
      await as(tok.manager!).get(`/leads/staff?branchId=${ids.a}`).expect(200)
    ).body;
    expect(
      staff.find((one: { id: string }) => one.id === ids.omar),
    ).toMatchObject({ eligible: false, open: 1 });
    const [held] = await prisma.lead.findMany({
      where: { assignedToId: ids.omar, status: "NEW" },
    });
    await give(tok.manager!, [held!.id], ids.omar!).expect(400);
    await give(tok.manager!, [held!.id], ids.manager!).expect(200);
    const after = (
      await as(tok.manager!).get(`/leads/staff?branchId=${ids.a}`).expect(200)
    ).body.staff;
    expect(after.some((one: { id: string }) => one.id === ids.omar)).toBe(
      false,
    );
  });
});
