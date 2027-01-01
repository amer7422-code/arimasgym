import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { addDays, toDbDate, todayIn } from "../src/common/dates";
import type { PrismaService } from "../src/prisma/prisma.service";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// SMALL-01: duplicate members and their merge, the members list as a file, coupons, payment methods and the how-to library.
describe("the small pages (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok = { owner: "", manager: "", reception: "" };
  const ids = { a: "", b: "", plan: "", other: "" };
  let today = "";
  let phone = 100;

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
      post: (url: string, body: object) => send("post", url).send(body),
      remove: (url: string) => send("delete", url),
    };
  };
  const nextPhone = () => `+249912555${(phone += 1)}`;
  const addMember = async (fullName: string, homeBranchId = ids.a) =>
    (
      await as(tok.owner)
        .post("/members", { fullName, phone: nextPhone(), homeBranchId })
        .expect(201)
    ).body as { id: string; memberNo: number };
  const sell = (token: string, memberId: string, more: object = {}) =>
    as(token).post("/subscriptions", {
      memberId,
      planId: ids.plan,
      branchId: ids.a,
      ...more,
    });
  const pay = (token: string, memberId: string, amount: string, more: object) =>
    as(token).post("/payments", { memberId, branchId: ids.a, amount, ...more });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (
      await staffWithToken(app, prisma, "+249976000001", [{ role: "OWNER" }])
    ).token;
    const branch = async (code: string, name: string) =>
      (await as(tok.owner).post("/branches", { code, name }).expect(201)).body
        .id as string;
    ids.a = await branch("SMA", "فرع أ");
    ids.b = await branch("SMB", "فرع ب");
    tok.manager = (
      await staffWithToken(app, prisma, "+249976000002", [
        { role: "BRANCH_MANAGER", branchId: ids.a },
      ])
    ).token;
    tok.reception = (
      await staffWithToken(app, prisma, "+249976000003", [
        { role: "RECEPTIONIST", branchId: ids.a },
      ])
    ).token;
    const plan = async (name: string) =>
      (
        await as(tok.owner)
          .post("/plans", {
            name,
            durationDays: 30,
            price: "9000.00",
            access: "ALL_BRANCHES",
          })
          .expect(201)
      ).body.id as string;
    ids.plan = await plan("شهري");
    ids.other = await plan("شهري آخر");
    const { timezone } = await prisma.branch.findUniqueOrThrow({
      where: { id: ids.a },
    });
    today = todayIn(timezone);
  });

  afterAll(async () => {
    await app.close();
  });

  it("gives the new rights to the owner only", async () => {
    for (const token of [tok.manager, tok.reception]) {
      await as(token).get("/members/duplicates").expect(403);
      await as(token).get(`/members/export?branchId=${ids.a}`).expect(403);
      await as(token).get("/coupons").expect(403);
      await as(token)
        .put("/payment-methods", {
          branchId: ids.a,
          methods: [
            { method: "CARD", enabled: false, referenceRequired: false },
          ],
        })
        .expect(403);
      await as(token).post("/guides", { title: "شرح", body: "نص" }).expect(403);
      // Reading the ways of paying and the library is for the whole team.
      await as(token).get(`/payment-methods?branchId=${ids.a}`).expect(200);
      await as(token).get(`/payment-methods?branchId=${ids.b}`).expect(403);
      await as(token).get("/guides").expect(200);
    }
  });

  it("merges a duplicate into the member who stays and keeps the old payments where they are", async () => {
    const keep = await addMember("سارة أحمد");
    const copy = await addMember("ساره احمد");
    const sub = (await sell(tok.owner, copy.id).expect(201)).body.id as string;
    await prisma.member.update({
      where: { id: copy.id },
      data: { pointsBalance: 40, email: "sara@example.com" },
    });

    const found = (await as(tok.owner).get("/members/duplicates").expect(200))
      .body;
    expect(found).toMatchObject({
      total: 1,
      pairs: [{ reasons: ["NAME"], actions: { merge: true, dismiss: true } }],
    });
    // The one with the subscription is proposed to stay; the owner may choose the other.
    expect(found.pairs[0].first.id).toBe(copy.id);

    const body = {
      keepId: keep.id,
      duplicateId: copy.id,
      reason: "سُجّل مرتين",
    };
    const preview = async () =>
      (
        await as(tok.owner)
          .get(
            `/members/merge-preview?keepId=${keep.id}&duplicateId=${copy.id}`,
          )
          .expect(200)
      ).body;
    // A file that owes money is not merged.
    expect(await preview()).toMatchObject({
      blockers: ["BALANCE_NOT_ZERO"],
      balances: [{ amount: "9000.00" }],
    });
    await as(tok.owner).post("/members/merge", body).expect(409);
    await pay(tok.owner, copy.id, "9000.00", { method: "CARD" }).expect(201);
    expect(await preview()).toMatchObject({
      blockers: [],
      moves: { subscriptions: 1, points: 40 },
      stays: { payments: 1, invoices: 1 },
      fills: ["EMAIL"],
    });
    await as(tok.owner)
      .post("/members/merge", { ...body, reason: " " })
      .expect(400);
    await as(tok.owner)
      .post("/members/merge", { ...body, duplicateId: keep.id })
      .expect(400);

    const merged = (
      await as(tok.owner).post("/members/merge", body).expect(200)
    ).body;
    expect(merged).toMatchObject({
      keptId: keep.id,
      closedId: copy.id,
      closedMemberNo: copy.memberNo,
      moves: { subscriptions: 1, points: 40 },
    });
    const kept = (await as(tok.owner).get(`/members/${keep.id}`).expect(200))
      .body;
    expect(kept.subscriptions.map((one: { id: string }) => one.id)).toEqual([
      sub,
    ]);
    expect(kept).toMatchObject({
      email: "sara@example.com",
      balance: "0.00",
      mergedInto: null,
      mergedFrom: [{ id: copy.id, memberNo: copy.memberNo }],
    });
    const closed = (await as(tok.owner).get(`/members/${copy.id}`).expect(200))
      .body;
    expect(closed).toMatchObject({
      status: "INACTIVE",
      mergedInto: { id: keep.id },
      mergeReason: "سُجّل مرتين",
      subscriptions: [],
    });
    expect(await prisma.payment.count({ where: { memberId: copy.id } })).toBe(
      1,
    );
    expect(await prisma.payment.count({ where: { memberId: keep.id } })).toBe(
      0,
    );
    expect(
      (await prisma.member.findUniqueOrThrow({ where: { id: keep.id } }))
        .pointsBalance,
    ).toBe(40);
    expect(
      await prisma.auditLog.count({ where: { action: "MEMBER_MERGED" } }),
    ).toBe(2);
    expect(
      await prisma.outboxEvent.count({ where: { eventType: "member.merged" } }),
    ).toBe(1);

    // The closed file is not changed, sold to or merged again, and its number opens the door for the one who stays.
    await as(tok.owner)
      .post(`/members/${copy.id}/transfer`, { homeBranchId: ids.b })
      .expect(409);
    await sell(tok.owner, copy.id).expect(409);
    await as(tok.owner).post("/members/merge", body).expect(409);
    const door = (
      await as(tok.owner)
        .post("/check-ins", { branchId: ids.a, memberNo: copy.memberNo })
        .expect(201)
    ).body;
    expect(door.result).toBe("ALLOWED");
    expect(
      await prisma.accessDecision.count({ where: { memberId: keep.id } }),
    ).toBe(1);

    // The list leaves it out; a search that asks for it says where it went.
    const list = async (more: string) =>
      (
        await as(tok.owner)
          .get(`/members?branchId=${ids.a}&q=${copy.memberNo}${more}`)
          .expect(200)
      ).body.items as { id: string; mergedInto: { id: string } | null }[];
    expect((await list("")).map((one) => one.id)).not.toContain(copy.id);
    const shown = (await list("&includeMerged=true")).find(
      (one) => one.id === copy.id,
    );
    expect(shown?.mergedInto?.id).toBe(keep.id);
  });

  it("remembers two people who only look alike, and finds two subscriptions on the same days", async () => {
    const one = await addMember("منى خالد");
    const two = await addMember("منى خالد", ids.b);
    const total = async () =>
      (await as(tok.owner).get("/members/duplicates").expect(200)).body.total;
    expect(await total()).toBe(1);
    await as(tok.owner)
      .post("/members/duplicates/dismiss", {
        firstId: two.id,
        secondId: one.id,
      })
      .expect(200);
    expect(await total()).toBe(0);

    await sell(tok.owner, one.id).expect(201);
    const next = (
      await sell(tok.owner, one.id, { startDate: addDays(today, 30) }).expect(
        201,
      )
    ).body.id as string;
    const overlaps = async () =>
      (
        await as(tok.reception)
          .get(`/members/subscription-overlaps?branchId=${ids.a}`)
          .expect(200)
      ).body;
    expect(await overlaps()).toMatchObject({ total: 0, rows: [] });
    // An old import could write this; the sale itself refuses it.
    await prisma.subscription.update({
      where: { id: next },
      data: { startDate: toDbDate(addDays(today, 20)) },
    });
    expect(await overlaps()).toMatchObject({
      total: 1,
      overlapByType: false,
      rows: [
        {
          memberId: one.id,
          sameType: true,
          from: addDays(today, 20),
          to: addDays(today, 29),
          days: 10,
        },
      ],
    });
  });

  it("gives the members as rows for a file and writes that in the log", async () => {
    const file = (
      await as(tok.owner).get(`/members/export?branchId=${ids.a}`).expect(200)
    ).body;
    expect(file).toMatchObject({ total: 2, cut: false });
    expect(file.rows[0]).toMatchObject({
      fullName: "سارة أحمد",
      planName: "شهري",
      endDate: addDays(today, 29),
      points: 40,
      balance: "0.00",
    });
    const searched = (
      await as(tok.owner)
        .get(`/members/export?branchId=${ids.a}&q=${encodeURIComponent("منى")}`)
        .expect(200)
    ).body;
    expect(searched.rows).toMatchObject([
      { fullName: "منى خالد", balance: "18000.00" },
    ]);
    expect(
      await prisma.auditLog.count({ where: { action: "MEMBERS_EXPORTED" } }),
    ).toBe(2);
  });

  it("takes a coupon off a sale as often as it may be used", async () => {
    const coupon = {
      code: "new-15",
      name: "عرض الافتتاح",
      kind: "PERCENT",
      value: "15",
      endsOn: addDays(today, 10),
      maxUses: 2,
      maxPerMember: 1,
      planIds: [ids.plan],
    };
    const made = (await as(tok.owner).post("/coupons", coupon).expect(201))
      .body;
    expect(made).toMatchObject({
      code: "NEW-15",
      state: "ACTIVE",
      uses: 0,
      actions: { remove: true },
    });
    await as(tok.owner).post("/coupons", coupon).expect(409);
    await as(tok.owner)
      .post("/coupons", { ...coupon, code: "TOO-MUCH", value: "101" })
      .expect(400);

    const check = async (more: object) =>
      (
        await as(tok.reception)
          .post("/coupons/check", {
            code: "New-15",
            branchId: ids.a,
            planId: ids.plan,
            ...more,
          })
          .expect(200)
      ).body;
    expect(await check({})).toMatchObject({
      problem: null,
      price: "9000.00",
      discount: "1350.00",
      finalPrice: "7650.00",
    });
    expect((await check({ planId: ids.other })).problem).toBe("OTHER_PACKAGE");
    expect((await check({ code: "NOPE" })).problem).toBe("NOT_FOUND");
    expect((await check({ price: "8000.00" })).problem).toBe("WITH_DISCOUNT");

    // Staff without the right to give a discount may still take a coupon.
    const buyer = await addMember("هدى علي");
    await sell(tok.reception, buyer.id, {
      couponCode: "NEW-15",
      planId: ids.other,
    }).expect(400);
    const sold = (
      await sell(tok.reception, buyer.id, { couponCode: " new-15" }).expect(201)
    ).body;
    expect(sold.price).toBe("7650.00");
    const saved = await prisma.subscription.findUniqueOrThrow({
      where: { id: sold.id },
    });
    expect(saved).toMatchObject({ couponId: made.id, couponCode: "NEW-15" });
    expect(saved.couponDiscount.toFixed(2)).toBe("1350.00");
    expect(saved.discountAmount?.toFixed(2)).toBe("0.00");
    expect((await check({ memberId: buyer.id })).problem).toBe("MEMBER_LIMIT");

    // Adding a member with the last use of it: the payment must be the price after the coupon.
    const enroll = (amount: string) =>
      as(tok.owner).post("/enrollments", {
        branchId: ids.a,
        member: { fullName: "ليلى عمر", phone: nextPhone() },
        subscription: {
          planId: ids.plan,
          couponCode: "NEW-15",
          paymentMode: "FULL",
          payments: [{ method: "CARD", amount }],
        },
      });
    await enroll("9000.00").expect(400);
    expect((await enroll("7650.00").expect(201)).body).toMatchObject({
      balance: "0.00",
    });
    expect((await check({})).problem).toBe("USED_UP");

    const one = (await as(tok.owner).get("/coupons").expect(200)).body
      .coupons[0];
    expect(one).toMatchObject({
      state: "USED_UP",
      uses: 2,
      given: [{ amount: "2700.00" }],
      actions: { edit: true, remove: false },
    });
    // What was sold with it stays true.
    await as(tok.owner)
      .put(`/coupons/${made.id}`, { ...coupon, value: "20" })
      .expect(409);
    await as(tok.owner).remove(`/coupons/${made.id}`).expect(409);
    await as(tok.owner)
      .put(`/coupons/${made.id}`, { ...coupon, isActive: false })
      .expect(200);
    expect((await check({})).problem).toBe("OFF");
  });

  it("takes only the ways of paying the branch keeps, with their reference", async () => {
    const set = (methods: object[]) =>
      as(tok.owner).put("/payment-methods", { branchId: ids.a, methods });
    const way = (
      method: string,
      enabled: boolean,
      referenceRequired = false,
    ) => ({
      method,
      enabled,
      referenceRequired,
    });
    await set(
      ["CASH", "CARD", "BANK_TRANSFER", "MOBILE_WALLET"].map((method) =>
        way(method, false),
      ),
    ).expect(400);
    const saved = (
      await set([way("CARD", false), way("BANK_TRANSFER", true, true)]).expect(
        200,
      )
    ).body;
    expect(saved.methods).toEqual([
      way("CASH", true),
      way("CARD", false),
      way("BANK_TRANSFER", true, true),
      way("MOBILE_WALLET", true),
    ]);

    const payer = await addMember("رنا سالم");
    await sell(tok.owner, payer.id).expect(201);
    const take = (method: string, reference?: string) =>
      pay(tok.reception, payer.id, "1000.00", {
        method,
        ...(reference ? { reference } : {}),
      });
    await take("CARD").expect(400);
    await take("BANK_TRANSFER").expect(400);
    await take("BANK_TRANSFER", "TR-77").expect(201);
    await take("MOBILE_WALLET").expect(201);
    // The other branch keeps all four.
    const other = (
      await as(tok.owner).get(`/payment-methods?branchId=${ids.b}`).expect(200)
    ).body;
    expect(
      other.methods.every((rule: { enabled: boolean }) => rule.enabled),
    ).toBe(true);
  });

  it("keeps a library that the team reads and the owner writes", async () => {
    await as(tok.owner).post("/guides", { title: "بلا محتوى" }).expect(400);
    await as(tok.owner)
      .post("/guides", { title: "رابط", videoUrl: "http://example.com/v" })
      .expect(400);
    const guide = (
      await as(tok.owner)
        .post("/guides", {
          title: "فتح الصندوق",
          section: "الاستقبال",
          body: "الخطوة الأولى\nالخطوة الثانية",
        })
        .expect(201)
    ).body;
    await as(tok.owner)
      .post("/guides", {
        title: "مسودة",
        videoUrl: "https://example.com/v",
        isPublished: false,
      })
      .expect(201);
    const read = async (token: string) =>
      (await as(token).get("/guides").expect(200)).body;
    expect(await read(tok.reception)).toMatchObject({
      guides: [{ id: guide.id, body: "الخطوة الأولى\nالخطوة الثانية" }],
      actions: { manage: false },
    });
    expect((await read(tok.owner)).guides).toHaveLength(2);
    await as(tok.owner)
      .put(`/guides/${guide.id}`, { title: "فتح الدرج", body: "نص" })
      .expect(200);
    await as(tok.owner).remove(`/guides/${guide.id}`).expect(204);
    await as(tok.owner).remove(`/guides/${guide.id}`).expect(404);
    expect((await read(tok.reception)).guides).toEqual([]);
  });
});
