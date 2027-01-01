import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { toDbDate, todayIn } from "../src/common/dates";
import type { PrismaService } from "../src/prisma/prisma.service";
import { shiftMonth } from "../src/targets/targets.rules";
import type {
  TargetHistoryResponse,
  TargetsResponse,
} from "../src/targets/targets.response";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// TARGETS-01: a monthly sales target for a branch and for each seller, counted from the same invoices as the sellers report.
describe("sales targets (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok = { owner: "", manager: "", reception: "", trainer: "" };
  const ids = { a: "", b: "", owner: "", manager: "", reception: "", plan: "" };
  let month = "";
  let phone = 500;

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
      post: (url: string, body: object) => send("post", url).send(body),
    };
  };
  const page = async (token: string, of = month): Promise<TargetsResponse> =>
    (
      await as(token)
        .get(`/targets?branchId=${ids.a}&month=${of}`)
        .expect(200)
    ).body;
  const write = (token: string, targets: object[], of = month) =>
    as(token).put("/targets", { branchId: ids.a, month: of, targets });
  const sell = async (token: string) => {
    const member = (
      await as(tok.owner)
        .post("/members", {
          fullName: `عضو ${(phone += 1)}`,
          phone: `+249912000${phone}`,
          homeBranchId: ids.a,
        })
        .expect(201)
    ).body.id as string;
    await as(token)
      .post("/subscriptions", {
        memberId: member,
        planId: ids.plan,
        branchId: ids.a,
      })
      .expect(201);
  };
  const alerts = async (token: string) =>
    (
      (await as(token).get("/notifications").expect(200)).body.items as {
        kind: string;
        percent?: number;
        daysLeft?: number;
      }[]
    ).filter((item) => item.kind.startsWith("targets."));

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, "+249975000001", [
      { role: "OWNER" },
    ]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    const branch = async (code: string, name: string) =>
      (await as(tok.owner).post("/branches", { code, name }).expect(201)).body
        .id as string;
    ids.a = await branch("TGA", "فرع أ");
    ids.b = await branch("TGB", "فرع ب");
    const manager = await staffWithToken(app, prisma, "+249975000002", [
      { role: "BRANCH_MANAGER", branchId: ids.a },
    ]);
    tok.manager = manager.token;
    ids.manager = manager.userId;
    const reception = await staffWithToken(app, prisma, "+249975000003", [
      { role: "RECEPTIONIST", branchId: ids.a },
    ]);
    tok.reception = reception.token;
    ids.reception = reception.userId;
    tok.trainer = (
      await staffWithToken(app, prisma, "+249975000004", [
        { role: "TRAINER", branchId: ids.a },
      ])
    ).token;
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
    const { timezone } = await prisma.branch.findUniqueOrThrow({
      where: { id: ids.a },
    });
    month = todayIn(timezone).slice(0, 7);
  });

  afterAll(async () => {
    await app.close();
  });

  it("is written by the owner only, for people who sell at the branch", async () => {
    await as(tok.trainer).get(`/targets?branchId=${ids.a}`).expect(403);
    await as(tok.manager).get(`/targets?branchId=${ids.b}`).expect(403);
    const mine = [{ sellerId: ids.manager, amount: "1.00" }];
    await write(tok.manager, mine).expect(403);
    await as(tok.manager)
      .post("/targets/copy", { branchId: ids.a, month })
      .expect(403);

    await write(tok.owner, []).expect(400);
    await write(tok.owner, [{ sellerId: null, amount: "0.00" }]).expect(400);
    await write(tok.owner, [...mine, ...mine]).expect(400);
    await write(tok.owner, mine, shiftMonth(month, -1)).expect(400);
    await write(tok.owner, mine, shiftMonth(month, 13)).expect(400);
    // The manager sells in branch A and not in B.
    await as(tok.owner)
      .put("/targets", { branchId: ids.b, month, targets: mine })
      .expect(400);
    expect(await prisma.salesTarget.count()).toBe(0);

    const before = await page(tok.owner);
    expect(before.branch?.target).toBeNull();
    expect(before.can).toEqual({
      manage: true,
      copy: false,
      seeSellers: true,
      seeBonuses: true,
    });
    const sellers = before.sellers.map((row) => row.seller?.id);
    expect(sellers).toEqual(
      expect.arrayContaining([ids.manager, ids.reception]),
    );
  });

  it("counts what each seller sold, and shows each reader what they may see", async () => {
    const saved: TargetsResponse = (
      await write(tok.owner, [
        { sellerId: null, amount: "20000.00" },
        {
          sellerId: ids.manager,
          amount: "9000.00",
          counts: "SUBSCRIPTIONS",
          note: "  ابدأ بالمجددين  ",
        },
        { sellerId: ids.reception, amount: "5000" },
      ]).expect(200)
    ).body;
    expect(saved.sellersTarget).toBe("14000.00");
    await sell(tok.manager);

    const owner = await page(tok.owner);
    expect(owner.branch).toMatchObject({
      seller: null,
      target: { amount: "20000.00", counts: "ALL", note: null },
      sold: { counted: "9000.00", subscriptions: { count: 1 } },
      progress: { percent: 45, remaining: "11000.00" },
    });
    expect(owner.sellers[0]).toMatchObject({
      seller: { id: ids.manager, name: "Staff 0002" },
      target: { counts: "SUBSCRIPTIONS", note: "ابدأ بالمجددين" },
      progress: {
        status: "REACHED",
        percent: 100,
        remaining: "0.00",
        perDay: null,
      },
    });
    expect(owner.sellers[1]).toMatchObject({
      seller: { id: ids.reception },
      progress: { percent: 0, remaining: "5000.00" },
    });

    // The manager has the reports, so the branch's target too; nobody else's.
    const manager = await page(tok.manager);
    expect(manager.branch?.progress?.percent).toBe(45);
    expect(manager.mine?.progress?.status).toBe("REACHED");
    expect(manager).toMatchObject({
      sellers: [],
      sellersTarget: null,
      can: {
        manage: false,
        copy: false,
        seeSellers: false,
        seeBonuses: false,
      },
    });

    const history = (token: string, sellerId?: string) =>
      as(token).get(
        `/targets/history?branchId=${ids.a}${sellerId ? `&sellerId=${sellerId}` : ""}`,
      );
    const own: TargetHistoryResponse = (
      await history(tok.reception, ids.reception).expect(200)
    ).body;
    expect(own.months).toHaveLength(6);
    expect(own.months[5]).toMatchObject({
      month,
      target: "5000.00",
      sold: "0.00",
      percent: 0,
    });
    expect(own.months[4]).toMatchObject({ target: null, percent: null });
    await history(tok.reception, ids.manager).expect(403);
    await history(tok.reception).expect(403);
    await history(tok.owner, ids.manager).expect(200);
  });

  it("opens the branch's target to every seller only from the settings", async () => {
    const before = await page(tok.reception);
    expect(before.branch).toBeNull();
    expect(before.mine?.target?.amount).toBe("5000.00");
    await as(tok.owner)
      .put("/screen-layouts/targets", {
        columns: { branchForSellers: "SHOWN" },
      })
      .expect(200);
    const after = await page(tok.reception);
    expect(after.branch?.sold.counted).toBe("9000.00");
    expect(after.sellers).toEqual([]);
  });

  it("tells whoever reached a target, with a percentage and no amount", async () => {
    const [mine] = await alerts(tok.manager);
    expect(mine).toMatchObject({ kind: "targets.reached", percent: 100 });
    expect(mine?.daysLeft).toBeGreaterThan(0);
    expect(JSON.stringify(mine)).not.toContain("9000");
    // A second and a third sale take the branch past its own target.
    await sell(tok.manager);
    await sell(tok.manager);
    expect(await alerts(tok.owner)).toEqual([
      expect.objectContaining({ kind: "targets.branch_reached", percent: 135 }),
    ]);
  });

  it("keeps what a hidden field held, takes a target off, and records each change", async () => {
    await as(tok.owner)
      .put("/screen-layouts/targets", { fields: { note: "HIDDEN" } })
      .expect(200);
    const changed: TargetsResponse = (
      await write(tok.owner, [
        { sellerId: ids.manager, amount: "30000.00", note: "أخرى" },
        { sellerId: ids.reception, amount: null },
      ]).expect(200)
    ).body;
    const of = (id: string) =>
      changed.sellers.find((row) => row.seller?.id === id);
    expect(of(ids.manager)?.target).toMatchObject({
      amount: "30000.00",
      counts: "SUBSCRIPTIONS",
      note: "ابدأ بالمجددين",
    });
    expect(of(ids.reception)?.target).toBeNull();
    // The same values again change nothing.
    await write(tok.owner, [
      { sellerId: ids.manager, amount: "30000" },
    ]).expect(200);
    const recorded = await prisma.auditLog.findMany({
      where: { entity: "sales_target" },
      select: { action: true, branchId: true },
    });
    expect(recorded.map((row) => row.action).sort()).toEqual([
      "SALES_TARGET_REMOVED",
      "SALES_TARGET_SET",
      "SALES_TARGET_SET",
      "SALES_TARGET_SET",
      "SALES_TARGET_SET",
    ]);
    expect(recorded.every((row) => row.branchId === ids.a)).toBe(true);
  });

  it("copies the month before for whoever has no target yet", async () => {
    const next = shiftMonth(month, 1);
    await write(
      tok.owner,
      [{ sellerId: ids.manager, amount: "12000.00" }],
      next,
    ).expect(200);
    expect((await page(tok.owner, next)).can.copy).toBe(true);
    const copy = (of: string) =>
      as(tok.owner).post("/targets/copy", { branchId: ids.a, month: of });
    expect((await copy(next).expect(200)).body).toEqual({
      copied: 1,
      skipped: 1,
    });
    const after = await page(tok.owner, next);
    expect(after.branch).toMatchObject({
      target: { amount: "20000.00" },
      progress: { status: "NOT_STARTED", percent: 0 },
      previous: { target: "20000.00", sold: "27000.00" },
    });
    expect(after.can.copy).toBe(false);
    expect((await copy(next).expect(200)).body.copied).toBe(0);
    // Two months after the next one, the month before is empty.
    await copy(shiftMonth(month, 3)).expect(400);
  });

  it("asks for this month's targets when the month before had some", async () => {
    const written = { branchId: ids.b, sellerId: null, currency: "SDG" };
    await prisma.salesTarget.create({
      data: {
        ...written,
        month: toDbDate(`${shiftMonth(month, -1)}-01`),
        amount: "100.00",
        createdById: ids.owner,
        updatedById: ids.owner,
      },
    });
    const { timezone } = await prisma.branch.findUniqueOrThrow({
      where: { id: ids.b },
    });
    const day = Number(todayIn(timezone).slice(8, 10));
    const kinds = (await alerts(tok.owner)).map((item) => item.kind);
    // Said in the first ten days of a month only.
    expect(kinds.includes("targets.not_set")).toBe(day <= 10);
  });
});
