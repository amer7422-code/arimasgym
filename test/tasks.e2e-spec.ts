import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { addDays, toDbDate, todayIn } from "../src/common/dates";
import type { PrismaService } from "../src/prisma/prisma.service";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// TASKS-01: staff write their own tasks, work on what they are given and take what nobody has; the manager gives tasks
// and sees them all. Finishing a repeating task writes the next one, once.
describe("team tasks (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let today = "";
  type Body = {
    id: string;
    taskNo: number;
    status: string;
    assignedTo: { id: string } | null;
    stepList: { id: string; title: string; doneAt: string | null }[];
    next: { id: string; dueOn: string } | null;
    events: { type: string; author: { id: string } | null }[];
  };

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
    title: "ترتيب المخزن الخلفي",
    ...more,
  });
  const write = async (token: string, more: object = {}): Promise<Body> =>
    (await as(token).post("/tasks", words(more)).expect(201)).body;
  const read = async (token: string, id: string): Promise<Body> =>
    (await as(token).get(`/tasks/${id}`).expect(200)).body;
  const listed = async (token: string, more = "") =>
    (
      (await as(token).get(`/tasks?branchId=${ids.a}${more}`).expect(200)).body
        .items as { id: string }[]
    ).map((row) => row.id);
  const status = (token: string, id: string, body: object) =>
    as(token).post(`/tasks/${id}/status`, body);

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, "+249975000001", [
      { role: "OWNER" },
    ]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    for (const [key, code] of [
      ["a", "TKA"],
      ["b", "TKB"],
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
      role: "BRANCH_MANAGER" | "RECEPTIONIST" | "TRAINER" | "KIOSK",
      branchId: string,
    ) => {
      const made = await staffWithToken(app, prisma, number, [
        { role, branchId },
      ]);
      tok[key] = made.token;
      ids[key] = made.userId;
    };
    await staff("manager", "+249975000002", "BRANCH_MANAGER", ids.a!);
    await staff("managerB", "+249975000003", "BRANCH_MANAGER", ids.b!);
    await staff("rec", "+249975000004", "RECEPTIONIST", ids.a!);
    await staff("coach", "+249975000005", "TRAINER", ids.a!);
    await staff("kiosk", "+249975000006", "KIOSK", ids.a!);
    ids.member = (
      await as(tok.owner)
        .post("/members", {
          fullName: "منى عثمان",
          phone: "+249975000101",
          homeBranchId: ids.a,
        })
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it("writes a task once, for oneself or for the team", async () => {
    const key = idem();
    const twice = () =>
      http()
        .post("/tasks")
        .set("Authorization", `Bearer ${tok.rec}`)
        .set("Idempotency-Key", key)
        .send(
          words({
            assignedToId: ids.rec,
            dueOn: today,
            steps: ["عد القطع", "كتابة الناقص"],
            memberId: ids.member,
          }),
        )
        .expect(201);
    const mine = (await twice()).body as Body;
    expect((await twice()).body.id).toBe(mine.id);
    expect(await prisma.staffTask.count()).toBe(1);
    expect(mine).toMatchObject({
      status: "TODO",
      priority: "NORMAL",
      dueOn: today,
      overdue: false,
      steps: { total: 2, done: 0 },
      member: { id: ids.member, fullName: "منى عثمان" },
      assignedTo: { id: ids.rec },
      can: { edit: true, assign: false, work: true, cancel: true },
    });
    expect(mine.stepList.map((step) => step.title)).toEqual([
      "عد القطع",
      "كتابة الناقص",
    ]);
    ids.mine = mine.id;
    ids.team = (await write(tok.rec!)).id;

    // Giving a task to another person belongs to the manager.
    await as(tok.rec!)
      .post("/tasks", words({ assignedToId: ids.coach }))
      .expect(403);
    ids.given = (
      await write(tok.manager!, {
        assignedToId: ids.coach,
        priority: "URGENT",
        dueOn: addDays(today, 3),
      })
    ).id;
    // Whoever works at another branch, or whose role has no tasks, is not given one.
    for (const assignedToId of [ids.managerB, ids.kiosk])
      await as(tok.manager!)
        .post("/tasks", words({ assignedToId }))
        .expect(400);
    for (const wrong of [
      { title: "لا" },
      { dueOn: addDays(today, -1) },
      { repeat: "DAILY" },
      { steps: ["  "] },
    ])
      await as(tok.rec!).post("/tasks", words(wrong)).expect(400);
    await as(tok.managerB!).post("/tasks", words()).expect(403);
    await as(tok.kiosk!).post("/tasks", words()).expect(403);
  });

  it("shows each person their own and what nobody has, and the whole list to the manager", async () => {
    // What is due first, then the ones with no day.
    expect(await listed(tok.manager!, "&view=open")).toEqual([
      ids.mine,
      ids.given,
      ids.team,
    ]);
    expect(await listed(tok.coach!)).toEqual([ids.given]);
    expect(await listed(tok.coach!, "&view=team")).toEqual([ids.team]);
    expect(await listed(tok.coach!, "&view=open")).toEqual([
      ids.given,
      ids.team,
    ]);
    await as(tok.coach!).get(`/tasks/${ids.mine}`).expect(404);
    await as(tok.managerB!).get(`/tasks/${ids.mine}`).expect(404);
    await as(tok.managerB!).get(`/tasks?branchId=${ids.a}`).expect(403);
    await as(tok.kiosk!).get(`/tasks?branchId=${ids.a}`).expect(403);
    const all = "&view=all";
    expect(await listed(tok.manager!, `${all}&priority=URGENT`)).toEqual([
      ids.given,
    ]);
    expect(await listed(tok.manager!, `${all}&assignedTo=none`)).toEqual([
      ids.team,
    ]);
    expect(await listed(tok.manager!, `${all}&due=today`)).toEqual([ids.mine]);
    expect(await listed(tok.manager!, `${all}&memberId=${ids.member}`)).toEqual(
      [ids.mine],
    );
    // A word of one of its steps.
    expect(
      await listed(tok.manager!, `${all}&q=${encodeURIComponent("الناقص")}`),
    ).toEqual([ids.mine]);
    const staff = (
      await as(tok.rec!).get(`/tasks/staff?branchId=${ids.a}`).expect(200)
    ).body as { id: string }[];
    expect(staff.map((one) => one.id).sort()).toEqual(
      [ids.owner, ids.manager, ids.rec, ids.coach].sort(),
    );
  });

  it("starts with the first tick, and gives a free task to whoever starts it", async () => {
    const [first, second] = (await read(tok.rec!, ids.mine!)).stepList;
    const ticked = (
      await as(tok.rec!)
        .post(`/tasks/${ids.mine}/steps/${first!.id}`, { done: true })
        .expect(200)
    ).body as Body;
    expect(ticked).toMatchObject({
      status: "IN_PROGRESS",
      steps: { total: 2, done: 1 },
    });
    await as(tok.coach!)
      .post(`/tasks/${ids.mine}/steps/${second!.id}`, { done: true })
      .expect(404);
    await as(tok.rec!)
      .post(`/tasks/${ids.mine}/steps/${ids.mine}`, { done: true })
      .expect(404);

    const taken = (
      await status(tok.coach!, ids.team!, { status: "IN_PROGRESS" }).expect(200)
    ).body as Body;
    expect(taken).toMatchObject({
      status: "IN_PROGRESS",
      assignedTo: { id: ids.coach },
      can: { edit: false, work: true, cancel: false },
    });
    expect(taken.events.map((event) => event.type)).toEqual([
      "CREATED",
      "ASSIGNED",
      "STATUS",
    ]);
    // Whoever wrote it still follows it, and no longer changes it.
    await as(tok.rec!)
      .patch(`/tasks/${ids.team}`, { title: "شيء آخر" })
      .expect(403);
    await as(tok.rec!)
      .post(`/tasks/${ids.team}/notes`, { note: "المفتاح عندي" })
      .expect(201);
  });

  it("changes a task and keeps the ticks of the steps that stay", async () => {
    const url = `/tasks/${ids.mine}`;
    const [first] = (await read(tok.rec!, ids.mine!)).stepList;
    const changed = (
      await as(tok.rec!)
        .patch(url, {
          title: "جرد المخزن",
          steps: [
            { title: "فتح المخزن" },
            { id: first!.id, title: "عد كل القطع" },
          ],
        })
        .expect(200)
    ).body as Body;
    expect(changed.stepList).toEqual([
      expect.objectContaining({ title: "فتح المخزن", doneAt: null }),
      expect.objectContaining({
        id: first!.id,
        title: "عد كل القطع",
        doneAt: expect.any(String),
      }),
    ]);
    expect(changed.events.at(-1)).toMatchObject({
      type: "EDITED",
      body: "title,steps",
    });
    // The same words again are not a change.
    const again = (
      await as(tok.rec!).patch(url, { title: "جرد المخزن" }).expect(200)
    ).body as Body;
    expect(again.events).toHaveLength(changed.events.length);
    await as(tok.rec!)
      .patch(url, { steps: [{ id: ids.team, title: "من مهمة أخرى" }] })
      .expect(400);
    await as(tok.rec!)
      .post(`${url}/assign`, { assignedToId: ids.coach })
      .expect(403);
  });

  it("tells each person what they were given and what is due, without the words", async () => {
    const cards = async (token: string) =>
      (await as(token).get("/notifications").expect(200)).body.items as {
        kind: string;
        count: number;
        urgentCount?: number;
        lateCount?: number;
      }[];
    // The coach took the free task, so the bell counts it beside the one the manager gave.
    const coach = await cards(tok.coach!);
    expect(coach.map((card) => card.kind)).toEqual(["tasks.assigned"]);
    expect(coach[0]).toMatchObject({ count: 2, urgentCount: 1 });
    expect(JSON.stringify(coach)).not.toContain("المخزن");
    const due = (await cards(tok.rec!)).find((c) => c.kind === "tasks.due");
    expect(due).toMatchObject({ count: 1 });
    expect(due?.lateCount).toBeUndefined();

    // Its day passes.
    await prisma.staffTask.update({
      where: { id: ids.mine },
      data: { dueOn: toDbDate(addDays(today, -1)) },
    });
    expect(
      (await cards(tok.rec!)).find((c) => c.kind === "tasks.due"),
    ).toMatchObject({ count: 1, lateCount: 1 });
    expect(
      (await cards(tok.manager!)).find((c) => c.kind === "tasks.overdue"),
    ).toMatchObject({ count: 1 });
    expect(await listed(tok.manager!, "&view=open&due=overdue")).toEqual([
      ids.mine,
    ]);
  });

  it("finishes, cancels with a reason and reopens", async () => {
    const done = (
      await status(tok.rec!, ids.mine!, { status: "DONE" }).expect(200)
    ).body as Body;
    expect(done).toMatchObject({
      status: "DONE",
      closedBy: { id: ids.rec },
      overdue: false,
      next: null,
      can: { edit: false, work: false, reopen: true },
    });
    await as(tok.rec!)
      .patch(`/tasks/${ids.mine}`, { title: "متأخر" })
      .expect(409);
    await status(tok.rec!, ids.mine!, { status: "IN_PROGRESS" }).expect(200);
    await status(tok.rec!, ids.mine!, { status: "DONE" }).expect(200);

    await status(tok.coach!, ids.given!, {
      status: "CANCELLED",
      note: "لا أريدها",
    }).expect(403);
    await status(tok.manager!, ids.given!, { status: "CANCELLED" }).expect(409);
    await status(tok.manager!, ids.given!, {
      status: "CANCELLED",
      note: "لم تعد لازمة",
    }).expect(200);
    await status(tok.coach!, ids.given!, { status: "IN_PROGRESS" }).expect(403);
    expect(await listed(tok.manager!, "&view=closed")).toEqual([
      ids.given,
      ids.mine,
    ]);

    const figures = (
      await as(tok.manager!).get(`/tasks/figures?branchId=${ids.a}`).expect(200)
    ).body;
    expect(figures.branch).toEqual({
      open: 1,
      dueToday: 0,
      overdue: 0,
      doneThisWeek: 1,
      unassigned: 0,
    });
    const of = (id: string) =>
      figures.team.find((row: { id: string }) => row.id === id);
    // Finished, but after its day.
    expect(of(ids.rec!)).toMatchObject({ done: 1, withDay: 1, onTime: 0 });
    expect(of(ids.coach!)).toMatchObject({ open: 1, done: 0 });
    expect(
      (await as(tok.coach!).get(`/tasks/figures?branchId=${ids.a}`).expect(200))
        .body,
    ).toMatchObject({ mine: { open: 1 }, branch: null, team: [] });

    const audit = await prisma.auditLog.findMany({
      where: { entity: "staff_task" },
      select: { action: true, data: true },
    });
    expect(new Set(audit.map((row) => row.action))).toEqual(
      new Set([
        "TASK_CREATED",
        "TASK_UPDATED",
        "TASK_NOTE_ADDED",
        "TASK_STATUS_CHANGED",
      ]),
    );
    expect(JSON.stringify(audit)).not.toMatch(/المخزن|لازمة|المفتاح/);
  });

  it("writes the next of a repeating task once, for the same person", async () => {
    const daily = await write(tok.manager!, {
      title: "فتح الصالة",
      assignedToId: ids.rec,
      dueOn: today,
      repeat: "DAILY",
      steps: ["تشغيل التكييف"],
    });
    const done = (
      await status(tok.rec!, daily.id, { status: "DONE" }).expect(200)
    ).body as Body;
    expect(done.next).toMatchObject({ dueOn: addDays(today, 1) });
    const next = await read(tok.rec!, done.next!.id);
    expect(next).toMatchObject({
      title: "فتح الصالة",
      status: "TODO",
      repeat: "DAILY",
      steps: { total: 1, done: 0 },
      assignedTo: { id: ids.rec },
      createdBy: { id: ids.manager },
    });
    expect(next.events.every((event) => event.author === null)).toBe(true);
    // Reopened and finished again: the next one is there already.
    await status(tok.rec!, daily.id, { status: "IN_PROGRESS" }).expect(200);
    await status(tok.rec!, daily.id, { status: "DONE" }).expect(200);
    expect(
      await prisma.staffTask.count({ where: { title: "فتح الصالة" } }),
    ).toBe(2);
    // It is not news every day.
    const bell = (await as(tok.rec!).get("/notifications").expect(200)).body
      .items as { kind: string }[];
    expect(bell.some((card) => card.kind === "tasks.assigned")).toBe(false);
    // Whoever left does not get the next one, and cancelling stops it.
    await as(tok.manager!)
      .post(`/tasks/${next.id}/assign`, { assignedToId: ids.coach })
      .expect(200);
    await prisma.user.update({
      where: { id: ids.coach },
      data: { status: "DISABLED" },
    });
    const last = (
      await status(tok.manager!, next.id, { status: "DONE" }).expect(200)
    ).body as Body;
    const free = await read(tok.manager!, last.next!.id);
    expect(free.assignedTo).toBeNull();
    const stopped = (
      await status(tok.manager!, free.id, {
        status: "CANCELLED",
        note: "تكفي مرة",
      }).expect(200)
    ).body as Body;
    expect(stopped.next).toBeNull();
    await prisma.user.update({
      where: { id: ids.coach },
      data: { status: "ACTIVE" },
    });
  });

  it("keeps a complaint's own rule when a task is about one", async () => {
    const about = (
      await as(tok.rec!)
        .post("/feedback", {
          branchId: ids.a,
          kind: "COMPLAINT",
          category: "STAFF",
          details: "تأخر في الرد على الهاتف",
          aboutUserId: ids.coach,
        })
        .expect(201)
    ).body as { id: string; feedbackNo: number };
    await as(tok.manager!)
      .post("/tasks", words({ feedbackId: about.id, assignedToId: ids.coach }))
      .expect(400);
    await as(tok.coach!)
      .post("/tasks", words({ feedbackId: about.id }))
      .expect(404);
    await as(tok.manager!)
      .post("/tasks", words({ feedbackId: about.id, memberId: ids.member }))
      .expect(400);
    const task = await write(tok.manager!, {
      title: "مراجعة الاتصالات",
      feedbackId: about.id,
    });
    expect(task).toMatchObject({
      feedback: { id: about.id, feedbackNo: about.feedbackNo },
    });
    // The free task is the team's, and the person the case is about does not learn what it is about.
    expect(await read(tok.coach!, task.id)).toMatchObject({ feedback: null });
    expect(
      await listed(tok.manager!, `&view=all&feedbackId=${about.id}`),
    ).toEqual([task.id]);
  });

  it("asks for what the settings require", async () => {
    const layout = (body: object) =>
      as(tok.owner!).put("/screen-layouts/tasks", body).expect(200);
    await layout({
      fields: { details: "REQUIRED", dueOn: "REQUIRED", assignee: "REQUIRED" },
      columns: { stepsFirst: "SHOWN" },
    });
    const full = { details: "كل الرفوف", dueOn: today };
    await as(tok.rec!)
      .post("/tasks", words({ dueOn: today }))
      .expect(400);
    await as(tok.rec!)
      .post("/tasks", words({ details: "كل الرفوف" }))
      .expect(400);
    // Only whoever may give a task to anybody has to choose.
    await as(tok.manager!).post("/tasks", words(full)).expect(400);
    const task = await write(tok.rec!, { ...full, steps: ["الرف الأول"] });
    await status(tok.rec!, task.id, { status: "DONE" }).expect(409);
    await as(tok.rec!)
      .post(`/tasks/${task.id}/steps/${task.stepList[0]!.id}`, { done: true })
      .expect(200);
    await status(tok.rec!, task.id, { status: "DONE" }).expect(200);
  });
});
