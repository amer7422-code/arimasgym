import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { addDays, toDbDate, todayIn } from "../src/common/dates";
import type { PrismaService } from "../src/prisma/prisma.service";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// SHIFT-SWAP-01: a staff member asks a colleague to exchange or cover a shift, the colleague answers, and a manager who
// is neither of them decides. A permit covers part of a shift, and lateness is counted from the time it leaves.
describe("shift swaps and time permits (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const shifts: Record<string, string> = {};
  let first = "";
  let second = "";
  type Named = { id: string };
  type Swap = Named & {
    status: string;
    problem: string | null;
    can: Record<string, boolean>;
  };

  const http = () => request(app.getHttpServer());
  const as = (token: string | undefined) => ({
    get: (url: string) =>
      http().get(url).set("Authorization", `Bearer ${token}`),
    put: (url: string, body: object) =>
      http().put(url).set("Authorization", `Bearer ${token}`).send(body),
    post: (url: string, body: object = {}, key = idem()) =>
      http()
        .post(url)
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", key)
        .send(body),
  });
  const mine = async (token: string | undefined) =>
    (await as(token).get("/hr/shift-requests/me").expect(200)).body as {
      branches: (Named & Record<string, unknown>)[];
      shifts: (Named & { name: string; openSwapId: string | null })[];
      asked: Swap[];
      swaps: Swap[];
      permits: (Named & { status: string })[];
    };
  const waiting = async (token: string | undefined, view = "open") =>
    (
      await as(token)
        .get(`/hr/shift-requests?branchId=${ids.b1}&view=${view}`)
        .expect(200)
    ).body as { swaps: Swap[]; permits: Named[] };
  const ask = (token: string | undefined, body: object) =>
    as(token).post("/hr/shift-swaps", { reason: "موعد عائلي", ...body });
  const settings = (body: object) =>
    as(tok.manager)
      .put("/hr/shifts/settings", { branchId: ids.b1, ...body })
      .expect(200);
  const kinds = async (token: string | undefined) =>
    (
      (await as(token).get("/notifications").expect(200)).body.items as {
        kind: string;
      }[]
    ).map((one) => one.kind);

  async function employ(
    userId: string | null,
    fullName: string,
    branchId: string | undefined,
  ): Promise<string> {
    const from = toDbDate("2020-01-01");
    const profile = await prisma.employeeProfile.create({
      data: { fullName, userId },
    });
    const period = await prisma.employmentPeriod.create({
      data: { employeeProfileId: profile.id, startsOn: from },
    });
    await prisma.employmentPlacement.create({
      data: {
        employmentPeriodId: period.id,
        employeeProfileId: profile.id,
        branchId: branchId as string,
        title: "Staff",
        isPrimary: true,
        startsOn: from,
      },
    });
    return profile.id;
  }

  /** Puts a shift template on a person's day and gives the shift's id. */
  async function plan(
    templateId: string | undefined,
    person: string | undefined,
    day: string,
  ): Promise<string> {
    await as(tok.manager)
      .post("/hr/shifts/assign", {
        branchId: ids.b1,
        templateId,
        employeeProfileIds: [person],
        dates: [day],
        replace: false,
      })
      .expect(200);
    const found = await prisma.employeeShift.findFirstOrThrow({
      where: {
        employeeProfileId: person,
        templateId,
        workDate: toDbDate(day),
      },
    });
    return found.id;
  }
  const holder = async (shiftId: string | undefined) =>
    (await prisma.employeeShift.findUniqueOrThrow({ where: { id: shiftId } }))
      .employeeProfileId;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    first = addDays(todayIn("Africa/Khartoum"), 3);
    second = addDays(first, 1);
    tok.owner = (
      await staffWithToken(app, prisma, "+249976000001", [{ role: "OWNER" }])
    ).token;
    for (const code of ["b1", "b2"])
      ids[code] = (
        await as(tok.owner)
          .post("/branches", { code: `SW${code.toUpperCase()}`, name: `فرع ${code}` })
          .expect(201)
      ).body.id;
    for (const [key, phone, role, name] of [
      ["manager", "+249976000002", "BRANCH_MANAGER", "منى"],
      ["sara", "+249976000003", "RECEPTIONIST", "سارة"],
      ["huda", "+249976000004", "TRAINER", "هدى"],
    ] as const) {
      const staff = await staffWithToken(app, prisma, phone, [
        { role, branchId: ids.b1 },
      ]);
      tok[key] = staff.token;
      ids[key] = await employ(staff.userId, name, ids.b1);
    }
    tok.other = (
      await staffWithToken(app, prisma, "+249976000005", [
        { role: "BRANCH_MANAGER", branchId: ids.b2 },
      ])
    ).token;
    tok.kiosk = (
      await staffWithToken(app, prisma, "+249976000006", [
        { role: "KIOSK", branchId: ids.b1 },
      ])
    ).token;
    ids.guard = await employ(null, "حارس بلا حساب", ids.b1);

    const template = async (name: string, from: number, to: number) =>
      (
        await as(tok.manager)
          .post("/hr/shift-templates", {
            branchId: ids.b1,
            name,
            color: "#0ea5e9",
            startMinute: from * 60,
            endMinute: to * 60,
          })
          .expect(201)
      ).body.id as string;
    ids.morning = await template("الصباحية", 8, 16);
    ids.evening = await template("المسائية", 16, 22);
    shifts.sara1 = await plan(ids.morning, ids.sara, first);
    shifts.sara2 = await plan(ids.morning, ids.sara, second);
    shifts.huda1 = await plan(ids.evening, ids.huda, first);
    shifts.manager2 = await plan(ids.evening, ids.manager, second);
  });
  afterAll(async () => {
    await app.close();
  });

  it("shows each person their own shifts and whom they can ask", async () => {
    const own = await mine(tok.sara);
    expect(own.shifts.map((s) => s.id)).toEqual([shifts.sara1, shifts.sara2]);
    expect(own.branches).toEqual([
      expect.objectContaining({
        id: ids.b1,
        permitMaxMinutes: null,
        permitsPerMonth: null,
        permitsThisMonth: 0,
        swapNoticeHours: 0,
      }),
    ]);
    const found = (
      await as(tok.sara)
        .get(`/hr/shift-requests/colleagues?shiftId=${shifts.sara1}`)
        .expect(200)
    ).body.colleagues as {
      employeeProfileId: string;
      obstacle: string | null;
      shifts: Named[];
    }[];
    // Whoever has no account cannot answer, so they are not offered.
    expect(found.map((c) => c.employeeProfileId).sort()).toEqual(
      [ids.huda, ids.manager].sort(),
    );
    const huda = found.find((c) => c.employeeProfileId === ids.huda);
    expect(huda).toMatchObject({ obstacle: null });
    expect(huda?.shifts.map((s) => s.id)).toEqual([shifts.huda1]);

    await as(tok.huda)
      .get(`/hr/shift-requests/colleagues?shiftId=${shifts.sara1}`)
      .expect(404);
    await as(tok.sara).get(`/hr/shift-requests?branchId=${ids.b1}`).expect(403);
    await as(tok.other)
      .get(`/hr/shift-requests?branchId=${ids.b1}`)
      .expect(403);
    await as(tok.kiosk).get("/hr/shift-requests/me").expect(403);
    await as(tok.owner).get("/hr/shift-requests/me").expect(404);
  });

  it("exchanges two shifts once the colleague and then a manager agree", async () => {
    const body = {
      shiftId: shifts.sara1,
      colleagueId: ids.huda,
      colleagueShiftId: shifts.huda1,
    };
    await as(tok.sara).post("/hr/shift-swaps", body).expect(400); // no reason
    // Not their shift.
    await ask(tok.huda, {
      shiftId: shifts.sara1,
      colleagueId: ids.manager,
    }).expect(404);
    await ask(tok.sara, { ...body, colleagueId: ids.guard }).expect(400);
    await ask(tok.sara, { ...body, colleagueShiftId: shifts.manager2 }).expect(
      404,
    );
    const key = idem();
    const full = { ...body, reason: "موعد عائلي" };
    const made = (
      await as(tok.sara).post("/hr/shift-swaps", full, key).expect(201)
    ).body as Swap;
    expect(made).toMatchObject({
      kind: "SWAP",
      status: "WAITING_COLLEAGUE",
      problem: null,
      reason: "موعد عائلي",
      can: { accept: false, cancel: true },
    });
    const again = await as(tok.sara).post("/hr/shift-swaps", full, key);
    expect(again.body.id).toBe(made.id);
    // One open request for a shift, from either side.
    await ask(tok.sara, {
      shiftId: shifts.sara1,
      colleagueId: ids.manager,
    }).expect(409);
    await ask(tok.huda, {
      shiftId: shifts.huda1,
      colleagueId: ids.manager,
    }).expect(409);

    const path = `/hr/shift-swaps/${made.id}`;
    expect((await mine(tok.huda)).asked).toEqual([
      expect.objectContaining({
        id: made.id,
        can: expect.objectContaining({ accept: true, decline: true }),
      }),
    ]);
    expect(await kinds(tok.huda)).toContain("shifts.asked");
    await as(tok.manager).post(`${path}/approve`).expect(400);
    await as(tok.sara).post(`${path}/answer`, { accept: true }).expect(404);
    await as(tok.huda).post(`${path}/approve`).expect(403);
    await as(tok.huda).post(`${path}/answer`, { accept: true }).expect(200);
    await as(tok.huda).post(`${path}/answer`, { accept: true }).expect(400);
    expect(await holder(shifts.sara1)).toBe(ids.sara);

    expect(await kinds(tok.manager)).toContain("shifts.swap_waiting");
    const center = (
      await as(tok.manager)
        .get("/approvals?status=PENDING&type=SHIFT_SWAP")
        .expect(200)
    ).body.items;
    expect(center).toEqual([
      expect.objectContaining({
        id: made.id,
        subject: "سارة",
        actions: { approve: true, reject: true, withdraw: false },
      }),
    ]);
    await as(tok.other).post(`${path}/approve`).expect(404);
    const approved = await as(tok.manager).post(`${path}/approve`).expect(200);
    expect(approved.body).toMatchObject({ status: "APPROVED" });
    expect(await holder(shifts.sara1)).toBe(ids.huda);
    expect(await holder(shifts.huda1)).toBe(ids.sara);
    await as(tok.manager).post(`${path}/approve`).expect(400);
    await as(tok.manager)
      .post(`${path}/reject`, { note: "تغيّر الرأي" })
      .expect(400);
    expect(await kinds(tok.sara)).toContain("shifts.answered");
    expect((await waiting(tok.manager)).swaps).toEqual([]);
    expect((await waiting(tok.manager, "closed")).swaps).toHaveLength(1);
  });

  it("keeps a manager from deciding a request they are part of", async () => {
    const made = (
      await ask(tok.sara, {
        shiftId: shifts.sara2,
        colleagueId: ids.manager,
      }).expect(201)
    ).body as Swap;
    const path = `/hr/shift-swaps/${made.id}`;
    await as(tok.manager).post(`${path}/answer`, { accept: true }).expect(200);
    expect(await kinds(tok.manager)).not.toContain("shifts.swap_waiting");
    await as(tok.manager).post(`${path}/approve`).expect(403);
    await as(tok.owner).post(`${path}/approve`).expect(200);
    expect(await holder(shifts.sara2)).toBe(ids.manager);
  });

  it("lets either person step back, and refuses what the plan no longer allows", async () => {
    // Since the exchange, هدى has the morning and سارة the evening of the first day.
    const cover = { shiftId: shifts.sara1, colleagueId: ids.sara };
    const one = (await ask(tok.huda, cover).expect(201)).body as Swap;
    await as(tok.sara)
      .post(`/hr/shift-swaps/${one.id}/answer`, { accept: true })
      .expect(200);
    const declined = await as(tok.sara)
      .post(`/hr/shift-swaps/${one.id}/answer`, {
        accept: false,
        note: "طرأ أمر",
      })
      .expect(200);
    expect(declined.body).toMatchObject({
      status: "DECLINED",
      answerNote: "طرأ أمر",
    });
    const two = (await ask(tok.huda, cover).expect(201)).body as Swap;
    await as(tok.sara).post(`/hr/shift-swaps/${two.id}/cancel`).expect(404);
    await as(tok.huda).post(`/hr/shift-swaps/${two.id}/cancel`).expect(200);
    await as(tok.huda).post(`/hr/shift-swaps/${two.id}/cancel`).expect(400);

    const three = (await ask(tok.huda, cover).expect(201)).body as Swap;
    const path = `/hr/shift-swaps/${three.id}`;
    await as(tok.sara).post(`${path}/answer`, { accept: true }).expect(200);
    await as(tok.manager)
      .post("/hr/shifts/clear", {
        branchId: ids.b1,
        employeeProfileIds: [ids.huda],
        dates: [first],
      })
      .expect(200);
    await as(tok.manager).post(`${path}/approve`).expect(409);
    // It no longer waits for anybody, and the history says why.
    expect((await waiting(tok.manager)).swaps).toEqual([]);
    const [stuck] = (await waiting(tok.manager, "closed")).swaps;
    expect(stuck).toMatchObject({
      id: three.id,
      problem: "CHANGED",
      can: { approve: false, reject: true },
    });
    await as(tok.manager).post(`${path}/reject`, {}).expect(400);
    await as(tok.manager)
      .post(`${path}/reject`, { note: "تغيّر الجدول" })
      .expect(200);

    // A colleague who is busy then cannot take the shift.
    shifts.huda1b = await plan(ids.evening, ids.huda, first);
    await ask(tok.huda, {
      shiftId: shifts.huda1b,
      colleagueId: ids.sara,
    }).expect(409);
    await settings({ swapNoticeHours: 336 });
    await ask(tok.huda, {
      shiftId: shifts.huda1b,
      colleagueId: ids.manager,
    }).expect(400);
    await settings({ swapNoticeHours: 0 });
  });

  it("asks for a permit within the branch's limits, decided by somebody else", async () => {
    await as(tok.manager)
      .put("/hr/shifts/settings", { branchId: ids.b1, permitMaxMinutes: 2 })
      .expect(400);
    await settings({ permitMaxMinutes: 120, permitsPerMonth: 1 });
    // سارة's evening of the first day, 16:00 to 22:00 at the club (14:00 to 20:00 UTC).
    const late = (toAt: string) => ({
      shiftId: shifts.huda1,
      kind: "LATE",
      toAt: `${first}T${toAt}:00.000Z`,
      reason: "كشف السيارة",
    });
    await as(tok.sara).post("/hr/time-permits", late("17:00")).expect(400); // three hours
    await as(tok.sara).post("/hr/time-permits", late("20:00")).expect(400); // all of it
    const made = (
      await as(tok.sara).post("/hr/time-permits", late("15:00")).expect(201)
    ).body as Named;
    expect(made).toMatchObject({
      status: "PENDING",
      minutes: 60,
      can: { approve: false, cancel: true },
    });
    const early = {
      shiftId: shifts.huda1,
      kind: "EARLY",
      fromAt: `${first}T19:00:00.000Z`,
      reason: "سفر",
    };
    const none = await as(tok.sara).post("/hr/time-permits", early).expect(400);
    expect(none.body.message).toBe("No permits left this month: 1 a month");
    await as(tok.huda).post("/hr/time-permits", early).expect(404);
    const path = `/hr/time-permits/${made.id}`;
    await as(tok.sara).post(`${path}/approve`).expect(403);
    expect(await kinds(tok.manager)).toContain("shifts.permit_waiting");
    await as(tok.manager).post(`${path}/approve`).expect(200);
    await as(tok.manager).post(`${path}/approve`).expect(400);
    await as(tok.sara).post(`${path}/cancel`).expect(403);
    expect((await mine(tok.sara)).permits).toEqual([
      expect.objectContaining({ id: made.id, status: "APPROVED" }),
    ]);
    // A manager may write one above the limits, but not on top of another.
    await as(tok.manager)
      .post("/hr/time-permits", { ...early, fromAt: `${first}T14:30:00.000Z` })
      .expect(409);
    expect(
      (await as(tok.manager).post("/hr/time-permits", early).expect(201)).body,
    ).toMatchObject({ status: "APPROVED", can: { cancel: true } });

    const own = (
      await as(tok.manager)
        .post("/hr/time-permits", {
          shiftId: shifts.manager2,
          kind: "OUT",
          fromAt: `${second}T16:00:00.000Z`,
          toAt: `${second}T17:00:00.000Z`,
          reason: "بنك",
        })
        .expect(201)
    ).body as Named;
    expect(own).toMatchObject({ status: "PENDING" });
    await as(tok.manager)
      .post(`/hr/time-permits/${own.id}/approve`)
      .expect(403);
    await as(tok.owner)
      .post(`/hr/time-permits/${own.id}/reject`, { note: "يوم مزدحم" })
      .expect(200);
  });

  it("counts lateness from the time an approved permit leaves", async () => {
    const day = addDays(todayIn("Africa/Khartoum"), -1);
    const past = await prisma.employeeShift.create({
      data: {
        employeeProfileId: ids.huda as string,
        branchId: ids.b1 as string,
        workDate: toDbDate(day),
        name: "الصباحية",
        color: "#0ea5e9",
        startsAt: new Date(`${day}T06:00:00Z`),
        endsAt: new Date(`${day}T14:00:00Z`),
      },
    });
    await prisma.employeeAttendanceEvent.createMany({
      data: (
        [
          ["IN", "07:00"],
          ["OUT", "14:00"],
        ] as const
      ).map(([type, time]) => ({
        employeeProfileId: ids.huda as string,
        branchId: ids.b1 as string,
        type,
        occurredAt: new Date(`${day}T${time}:00Z`),
        source: "MANUAL" as const,
      })),
    });
    const row = async () =>
      (
        await as(tok.manager)
          .get(
            `/hr/attendance?branchId=${ids.b1}&from=${day}&to=${day}&employeeProfileId=${ids.huda}`,
          )
          .expect(200)
      ).body.rows[0];
    expect(await row()).toMatchObject({ lateMinutes: 60, permits: [] });
    const permit = (
      await as(tok.manager)
        .post("/hr/time-permits", {
          shiftId: past.id,
          kind: "LATE",
          toAt: `${day}T07:00:00.000Z`,
          reason: "ظرف طارئ",
        })
        .expect(201)
    ).body as Named;
    expect(await row()).toMatchObject({
      lateMinutes: 0,
      permits: [expect.objectContaining({ id: permit.id, kind: "LATE" })],
    });
    const own = await as(tok.huda)
      .get(`/hr/attendance/me?from=${day}&to=${day}`)
      .expect(200);
    expect(own.body.rows[0]).toMatchObject({ lateMinutes: 0 });
    await as(tok.manager)
      .post(`/hr/time-permits/${permit.id}/cancel`)
      .expect(200);
    expect(await row()).toMatchObject({ lateMinutes: 60, permits: [] });
  });

  it("refuses a kind that Settings switched off, and records every step", async () => {
    await as(tok.owner)
      .put("/screen-layouts/shiftRequests", {
        fields: { reason: "OPTIONAL" },
        buttons: { cover: "HIDDEN", permitOut: "HIDDEN" },
      })
      .expect(200);
    await settings({ permitMaxMinutes: null, permitsPerMonth: null });
    await as(tok.huda)
      .post("/hr/shift-swaps", {
        shiftId: shifts.huda1b,
        colleagueId: ids.manager,
      })
      .expect(403);
    const permit = (kind: string) => ({
      shiftId: shifts.huda1b,
      kind,
      fromAt: `${first}T16:00:00.000Z`,
      toAt: `${first}T17:00:00.000Z`,
    });
    await as(tok.huda).post("/hr/time-permits", permit("OUT")).expect(403);
    const late = (
      await as(tok.huda).post("/hr/time-permits", permit("LATE")).expect(201)
    ).body as Named;
    expect(late).toMatchObject({ reason: null });
    await as(tok.huda).post(`/hr/time-permits/${late.id}/cancel`).expect(200);

    const actions = new Set(
      (
        await prisma.auditLog.findMany({
          where: {
            OR: [
              { action: { startsWith: "HR_SHIFT_SWAP" } },
              { action: { startsWith: "HR_TIME_PERMIT" } },
            ],
          },
          select: { action: true },
        })
      ).map((a) => a.action),
    );
    expect([...actions].sort()).toEqual([
      "HR_SHIFT_SWAP_ACCEPTED",
      "HR_SHIFT_SWAP_APPROVED",
      "HR_SHIFT_SWAP_CANCELLED",
      "HR_SHIFT_SWAP_DECLINED",
      "HR_SHIFT_SWAP_REJECTED",
      "HR_SHIFT_SWAP_REQUESTED",
      "HR_TIME_PERMIT_APPROVED",
      "HR_TIME_PERMIT_CANCELLED",
      "HR_TIME_PERMIT_REJECTED",
      "HR_TIME_PERMIT_REQUESTED",
    ]);
  });
});
