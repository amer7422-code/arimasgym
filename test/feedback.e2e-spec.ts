import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { addDays, toDbDate, todayIn } from "../src/common/dates";
import { type MemoryOtpSender, OTP_SENDER } from "../src/member-app/otp-sender";
import type { PrismaService } from "../src/prisma/prisma.service";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// CARE-01: staff record complaints and suggestions and follow their own; the manager reads the branch's list, gives the
// cases and answers them. Nobody sees a case about themselves.
describe("complaints and suggestions (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let today = "";
  const MOBILE = "+249974000101";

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
  const words = (more: object = {}) => ({
    branchId: ids.a,
    kind: "COMPLAINT",
    category: "EQUIPMENT",
    details: "جهاز المشي متوقف منذ أسبوع",
    ...more,
  });
  const record = async (token: string, more: object = {}) =>
    (await as(token).post("/feedback", words(more)).expect(201)).body as {
      id: string;
      feedbackNo: number;
      status: string;
    };
  const listed = async (token: string, more = "") =>
    (
      (await as(token).get(`/feedback?branchId=${ids.a}${more}`).expect(200))
        .body.items as { id: string }[]
    ).map((row) => row.id);
  const layout = (body: object) =>
    as(tok.owner!).put("/screen-layouts/feedback", body).expect(200);

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (
      await staffWithToken(app, prisma, "+249974000001", [{ role: "OWNER" }])
    ).token;
    for (const [key, code] of [
      ["a", "FBA"],
      ["b", "FBB"],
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
      role: "BRANCH_MANAGER" | "RECEPTIONIST" | "TRAINER" | "ACCOUNTANT",
      branchId: string,
    ) => {
      const made = await staffWithToken(app, prisma, number, [
        { role, branchId },
      ]);
      tok[key] = made.token;
      ids[key] = made.userId;
    };
    await staff("manager", "+249974000002", "BRANCH_MANAGER", ids.a!);
    await staff("managerB", "+249974000003", "BRANCH_MANAGER", ids.b!);
    await staff("rec", "+249974000004", "RECEPTIONIST", ids.a!);
    await staff("coach", "+249974000005", "TRAINER", ids.a!);
    await staff("accountant", "+249974000006", "ACCOUNTANT", ids.a!);
    ids.member = (
      await as(tok.owner)
        .post("/members", {
          fullName: "منى عثمان",
          phone: MOBILE,
          homeBranchId: ids.a,
        })
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it("records a case once for the member, a visitor or nobody named", async () => {
    const key = idem();
    const twice = () =>
      http()
        .post("/feedback")
        .set("Authorization", `Bearer ${tok.rec}`)
        .set("Idempotency-Key", key)
        .send(words({ memberId: ids.member }))
        .expect(201);
    const first = (await twice()).body;
    expect((await twice()).body.id).toBe(first.id);
    expect(first).toMatchObject({
      status: "NEW",
      source: "STAFF",
      priority: "NORMAL",
      member: { id: ids.member, fullName: "منى عثمان" },
      createdBy: { id: ids.rec },
      can: { manage: false, work: false, note: true },
    });
    ids.first = first.id;
    expect(await prisma.memberFeedback.count()).toBe(1);

    const visitor = await record(tok.rec!, {
      kind: "SUGGESTION",
      contactName: "زائر",
      contactPhone: "+249 912 345 678",
    });
    ids.visitor = visitor.id;
    expect(
      (await as(tok.rec!).get(`/feedback/${visitor.id}`).expect(200)).body
        .contactPhone,
    ).toBe("+249912345678");
    await as(tok.rec!)
      .post("/feedback", words({ contactPhone: "+249912345678" }))
      .expect(400);
    await as(tok.rec!)
      .post(
        "/feedback",
        words({ memberId: ids.member, contactName: "منى عثمان" }),
      )
      .expect(400);
    await as(tok.rec!)
      .post("/feedback", words({ dueOn: addDays(today, -1) }))
      .expect(400);
    await as(tok.rec!)
      .post("/feedback", words({ details: "لا" }))
      .expect(400);
    await as(tok.accountant!).post("/feedback", words()).expect(403);
    await as(tok.managerB!).post("/feedback", words()).expect(403);
  });

  it("shows each reader their own cases, and the branch's list to the manager", async () => {
    expect(await listed(tok.manager!)).toEqual([ids.first, ids.visitor]);
    expect(await listed(tok.rec!)).toEqual([ids.first, ids.visitor]);
    expect(await listed(tok.coach!)).toEqual([]);
    await as(tok.coach!).get(`/feedback/${ids.first}`).expect(404);
    await as(tok.accountant!).get(`/feedback?branchId=${ids.a}`).expect(403);
    await as(tok.managerB!).get(`/feedback?branchId=${ids.a}`).expect(403);
    expect(await listed(tok.manager!, "&kind=SUGGESTION")).toEqual([
      ids.visitor,
    ]);
    expect(
      await listed(tok.manager!, `&q=${encodeURIComponent("منى")}`),
    ).toEqual([ids.first]);
    // A phone the way people type it.
    expect(await listed(tok.manager!, "&q=0912345678")).toEqual([ids.visitor]);
    await as(tok.rec!)
      .get(`/feedback/figures?branchId=${ids.a}&from=${today}&to=${today}`)
      .expect(403);
  });

  it("never shows a case to whom it is about, nor gives it to them", async () => {
    const about = await record(tok.rec!, {
      category: "STAFF",
      details: "كلام غير لائق من الموظف",
      aboutUserId: ids.manager,
    });
    await as(tok.manager!).get(`/feedback/${about.id}`).expect(404);
    expect(await listed(tok.manager!)).not.toContain(about.id);
    expect(await listed(tok.owner!)).toContain(about.id);
    const file = await as(tok.manager!)
      .get(`/members/${ids.member}/feedback`)
      .expect(200);
    expect(file.body.items.map((i: { id: string }) => i.id)).toEqual([
      ids.first,
    ]);
    await as(tok.owner!)
      .post(`/feedback/${about.id}/assign`, { assignedToId: ids.manager })
      .expect(400);
    await as(tok.manager!)
      .post("/feedback", words({ aboutUserId: ids.manager }))
      .expect(400);
    // Whoever works at another branch, or whose role has nothing of this section, is not given one.
    for (const assignedToId of [ids.managerB, ids.accountant])
      await as(tok.owner!)
        .post(`/feedback/${about.id}/assign`, { assignedToId })
        .expect(400);
  });

  it("gives a case, works on it, answers it and rates the answer once", async () => {
    const url = `/feedback/${ids.first}`;
    await as(tok.rec!)
      .post(`${url}/assign`, { assignedToId: ids.rec })
      .expect(403);
    const given = (
      await as(tok.manager!)
        .post(`${url}/assign`, { assignedToId: ids.coach })
        .expect(200)
    ).body;
    expect(given).toMatchObject({
      status: "IN_PROGRESS",
      assignedTo: { id: ids.coach },
    });
    expect(await listed(tok.coach!, "&view=mine")).toEqual([ids.first]);
    const bell = (await as(tok.coach!).get("/notifications").expect(200)).body;
    expect(bell.items).toEqual([
      expect.objectContaining({ kind: "feedback.assigned", count: 1 }),
    ]);
    expect(JSON.stringify(bell)).not.toContain("جهاز");

    await as(tok.rec!)
      .post(`${url}/notes`, { note: "اتصلت بها وشكرتها" })
      .expect(201);
    // Whoever recorded it does not close it.
    await as(tok.rec!)
      .post(`${url}/status`, { status: "RESOLVED", note: "تم" })
      .expect(403);
    await as(tok.coach!)
      .post(`${url}/status`, { status: "RESOLVED" })
      .expect(409);
    await as(tok.coach!).post(`${url}/rating`, { rating: 5 }).expect(409);
    const closed = (
      await as(tok.coach!)
        .post(`${url}/status`, { status: "RESOLVED", note: "أُصلح الجهاز" })
        .expect(200)
    ).body;
    expect(closed).toMatchObject({
      status: "RESOLVED",
      resolution: "أُصلح الجهاز",
      closedBy: { id: ids.coach },
      can: { work: false, reopen: false, rate: true },
    });
    await as(tok.manager!).patch(url, { priority: "URGENT" }).expect(409);
    await as(tok.rec!).post(`${url}/rating`, { rating: 6 }).expect(400);
    await as(tok.rec!)
      .post(`${url}/rating`, { rating: 4, note: "شكراً" })
      .expect(200);
    await as(tok.rec!).post(`${url}/rating`, { rating: 1 }).expect(409);

    await as(tok.coach!)
      .post(`${url}/status`, { status: "IN_PROGRESS", note: "توقف" })
      .expect(403);
    await as(tok.manager!)
      .post(`${url}/status`, { status: "IN_PROGRESS" })
      .expect(409);
    const again = (
      await as(tok.manager!)
        .post(`${url}/status`, {
          status: "IN_PROGRESS",
          note: "توقف الجهاز مرة أخرى",
        })
        .expect(200)
    ).body;
    expect(again).toMatchObject({
      status: "IN_PROGRESS",
      resolution: null,
      rating: null,
      closedAt: null,
      assignedTo: { id: ids.coach },
    });
    // The timeline keeps the first answer and its rating.
    expect(again.events.map((e: { type: string }) => e.type)).toEqual([
      "CREATED",
      "ASSIGNED",
      "NOTE",
      "STATUS",
      "RATED",
      "STATUS",
    ]);
    const audit = await prisma.auditLog.findMany({
      where: { entity: "member_feedback", entityId: ids.first },
      select: { action: true, data: true },
    });
    expect(audit.map((a) => a.action)).toContain("FEEDBACK_RATED");
    expect(JSON.stringify(audit)).not.toMatch(/جهاز|شكراً/);
  });

  it("classifies a case and tells the manager what is new and what is late", async () => {
    const url = `/feedback/${ids.visitor}`;
    const changed = (
      await as(tok.manager!)
        .patch(url, { priority: "URGENT", dueOn: today })
        .expect(200)
    ).body;
    expect(changed).toMatchObject({ priority: "URGENT", overdue: false });
    expect(changed.events.at(-1)).toMatchObject({
      type: "EDITED",
      body: "priority,dueOn",
    });
    await as(tok.rec!).patch(url, { priority: "NORMAL" }).expect(403);
    // Its day passes.
    await prisma.memberFeedback.update({
      where: { id: ids.visitor },
      data: { dueOn: toDbDate(addDays(today, -1)) },
    });
    expect(await listed(tok.manager!, "&overdue=1")).toEqual([ids.visitor]);
    const cards = (await as(tok.manager!).get("/notifications").expect(200))
      .body.items as { kind: string; count: number; urgentCount?: number }[];
    // The case about the manager is new too, and the bell does not count it.
    expect(cards.find((c) => c.kind === "feedback.new")).toMatchObject({
      count: 1,
      urgentCount: 1,
    });
    expect(cards.find((c) => c.kind === "feedback.overdue")).toMatchObject({
      count: 1,
      urgentCount: 1,
    });
    // Starting a case that nobody has takes it.
    const started = (
      await as(tok.manager!)
        .post(`${url}/status`, { status: "IN_PROGRESS" })
        .expect(200)
    ).body;
    expect(started.assignedTo).toMatchObject({ id: ids.manager });

    const figures = (
      await as(tok.manager!)
        .get(`/feedback/figures?branchId=${ids.a}&from=${today}&to=${today}`)
        .expect(200)
    ).body;
    expect(figures).toMatchObject({
      total: 2,
      unread: 0,
      open: 2,
      overdue: 1,
      complaints: 1,
      suggestions: 1,
      ratings: 0,
      averageRating: null,
    });
    await as(tok.manager!)
      .get(`/feedback/figures?branchId=${ids.a}&from=2025-01-01&to=${today}`)
      .expect(400);
  });

  it("asks for what the settings require", async () => {
    await layout({
      fields: {
        contactPhone: "REQUIRED",
        aboutStaff: "REQUIRED",
        assignee: "REQUIRED",
      },
    });
    await as(tok.rec!)
      .post("/feedback", words({ contactName: "زائر" }))
      .expect(400);
    await as(tok.rec!)
      .post("/feedback", words({ category: "TRAINING" }))
      .expect(400);
    // Only whoever may give a case to anybody has to choose.
    await as(tok.manager!).post("/feedback", words()).expect(400);
    await as(tok.rec!).post("/feedback", words()).expect(201);
    await layout({
      fields: {
        contactPhone: "OPTIONAL",
        aboutStaff: "OPTIONAL",
        assignee: "OPTIONAL",
      },
    });
  });

  it("opens the member app's own routes only when the owner turns them on", async () => {
    await http()
      .post("/member/auth/otp/request")
      .send({ phone: MOBILE })
      .expect(202);
    const code = app.get<MemoryOtpSender>(OTP_SENDER).sent.get(MOBILE);
    const member = (
      await http()
        .post("/member/auth/otp/verify")
        .send({ phone: MOBILE, code })
        .expect(200)
    ).body.accessToken as string;
    const mine = {
      kind: "COMPLAINT",
      category: "CROWDING",
      details: "الصالة مزدحمة مساءً",
    };
    await as(member).post("/member/feedback", mine).expect(403);
    await as(member).get("/member/feedback").expect(403);
    await layout({ columns: { memberApp: "SHOWN" } });
    const sent = (await as(member).post("/member/feedback", mine).expect(201))
      .body;
    expect(sent).toMatchObject({ status: "NEW", answer: null, rating: null });
    // What staff recorded for the member stays with the staff.
    expect((await as(member).get("/member/feedback").expect(200)).body).toEqual(
      [sent],
    );
    await as(member)
      .post(`/member/feedback/${sent.id}/rating`, { rating: 5 })
      .expect(409);
    await as(tok.manager!)
      .post(`/feedback/${sent.id}/notes`, { note: "ملاحظة داخلية" })
      .expect(201);
    await as(tok.manager!)
      .post(`/feedback/${sent.id}/status`, {
        status: "DECLINED",
        note: "نعتذر، لا مساحة إضافية الآن",
      })
      .expect(200);
    const answered = (await as(member).get("/member/feedback").expect(200))
      .body;
    expect(answered[0]).toMatchObject({
      status: "DECLINED",
      answer: "نعتذر، لا مساحة إضافية الآن",
    });
    expect(JSON.stringify(answered)).not.toContain("داخلية");
    await as(member)
      .post(`/member/feedback/${sent.id}/rating`, { rating: 2 })
      .expect(200);
    await as(member)
      .post(`/member/feedback/${ids.first}/rating`, { rating: 2 })
      .expect(404);
    for (let n = 0; n < 4; n += 1)
      await as(member).post("/member/feedback", mine).expect(201);
    await as(member).post("/member/feedback", mine).expect(429);
  });
});
