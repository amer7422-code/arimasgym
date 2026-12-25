import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { addDays, toDbDate, todayIn } from "../src/common/dates";
import type { PrismaService } from "../src/prisma/prisma.service";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// HR-PEOPLE-09: hiring, staff documents, warnings, training and announcements. Tests run in order and share state.
describe("staff affairs (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let today = "";
  const file = {
    name: "paper.pdf",
    contentType: "application/pdf",
    dataBase64: Buffer.from("%PDF-1.7 a small file").toString("base64"),
  };
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) =>
      http().get(url).set("Authorization", `Bearer ${token}`),
    put: (url: string, body: object = {}) =>
      http().put(url).set("Authorization", `Bearer ${token}`).send(body),
    patch: (url: string, body: object = {}) =>
      http().patch(url).set("Authorization", `Bearer ${token}`).send(body),
    post: (url: string, body: object = {}, key = idem()) =>
      http()
        .post(url)
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", key)
        .send(body),
  });

  async function employ(
    userId: string | null,
    fullName: string,
    branchId: string,
  ): Promise<string> {
    const profile = await prisma.employeeProfile.create({
      data: { fullName, userId },
      select: { id: true },
    });
    const period = await prisma.employmentPeriod.create({
      data: {
        employeeProfileId: profile.id,
        startsOn: toDbDate("2020-01-01"),
      },
      select: { id: true },
    });
    await prisma.employmentPlacement.create({
      data: {
        employmentPeriodId: period.id,
        employeeProfileId: profile.id,
        branchId,
        title: "Coach",
        isPrimary: true,
        startsOn: toDbDate("2020-01-01"),
      },
    });
    return profile.id;
  }

  const kindsFor = async (token: string) =>
    (
      (await as(token).get("/notifications").expect(200)).body.items as {
        kind: string;
        count?: number;
        outCount?: number;
      }[]
    ).filter((i) => i.kind.startsWith("people."));

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (
      await staffWithToken(app, prisma, "+249900009801", [{ role: "OWNER" }])
    ).token;
    const branch = async (code: string) =>
      (
        await as(tok.owner)
          .post("/branches", { code, name: `People ${code}` })
          .expect(201)
      ).body.id as string;
    ids.a = await branch("PEO1");
    ids.b = await branch("PEO2");
    const manager = await staffWithToken(app, prisma, "+249900009802", [
      { role: "BRANCH_MANAGER", branchId: ids.a },
    ]);
    tok.manager = manager.token;
    tok.managerB = (
      await staffWithToken(app, prisma, "+249900009803", [
        { role: "BRANCH_MANAGER", branchId: ids.b },
      ])
    ).token;
    const coach = await staffWithToken(app, prisma, "+249900009804", [
      { role: "TRAINER", branchId: ids.a },
    ]);
    tok.coach = coach.token;
    await prisma.user.update({
      where: { id: coach.userId },
      data: { staffClassifications: ["TRAINER"] },
    });
    tok.reception = (
      await staffWithToken(app, prisma, "+249900009805", [
        { role: "RECEPTIONIST", branchId: ids.a },
      ])
    ).token;
    tok.kiosk = (
      await staffWithToken(app, prisma, "+249900009806", [
        { role: "KIOSK", branchId: ids.a },
      ])
    ).token;
    ids.manager = await employ(manager.userId, "Manager One", ids.a);
    ids.coach = await employ(coach.userId, "Coach One", ids.a);
    ids.other = await employ(null, "Coach Two", ids.b);
    const row = await prisma.branch.findUniqueOrThrow({ where: { id: ids.a } });
    today = todayIn(row.timezone);
  });

  afterAll(async () => {
    await app.close();
  });

  it("adds nine permissions, and keeps the papers to the owner by default", async () => {
    const codes = await prisma.$queryRaw<{ code: string }[]>`
      SELECT code FROM permission_catalog WHERE code ~ '^hr\\.(hiring|documents|warnings|training|announcements)\\.' OR code = 'notify.people'`;
    expect(codes).toHaveLength(10);
    await as(tok.manager).get(`/hr/documents?branchId=${ids.a}`).expect(403);
    await as(tok.reception).get(`/hr/openings?branchId=${ids.a}`).expect(403);
    await as(tok.managerB).get(`/hr/openings?branchId=${ids.a}`).expect(403);
  });

  it("takes an applicant through the stages and keeps every step", async () => {
    const opening = (
      await as(tok.manager)
        .post("/hr/openings", {
          branchId: ids.a,
          title: "مدرب",
          classification: "TRAINER",
          positions: 1,
        })
        .expect(201)
    ).body;
    ids.opening = opening.id;
    expect(opening).toMatchObject({ status: "OPEN", stages: { NEW: 0 } });

    const body = {
      openingId: ids.opening,
      fullName: "سارة",
      phone: "0912000111",
      cv: file,
    };
    const key = idem();
    const added = (
      await as(tok.manager).post("/hr/applicants", body, key).expect(201)
    ).body;
    ids.applicant = added.id;
    expect(added).toMatchObject({
      stage: "NEW",
      cv: { fileName: "paper.pdf" },
      actions: { edit: true, hire: true },
    });
    // The same key again is the same applicant; the same phone with a new key is refused.
    const again = await as(tok.manager).post("/hr/applicants", body, key);
    expect(again.body.id).toBe(ids.applicant);
    await as(tok.manager).post("/hr/applicants", body).expect(409);

    expect(
      (await kindsFor(tok.manager)).find(
        (i) => i.kind === "people.new_applicants",
      ),
    ).toMatchObject({ count: 1 });

    await as(tok.manager)
      .post(`/hr/applicants/${ids.applicant}/stage`, {
        stage: "OFFER",
        interviewAt: new Date().toISOString(),
      })
      .expect(400);
    const interview = (
      await as(tok.manager)
        .post(`/hr/applicants/${ids.applicant}/stage`, {
          stage: "INTERVIEW",
          interviewAt: "2027-01-05T09:00:00.000Z",
          note: "مع المدير",
        })
        .expect(200)
    ).body;
    expect(interview).toMatchObject({
      stage: "INTERVIEW",
      interviewAt: "2027-01-05T09:00:00.000Z",
    });
    expect(
      interview.history.map((h: { toStage: string }) => h.toStage),
    ).toEqual(["NEW", "INTERVIEW"]);

    const cv = (
      await as(tok.manager)
        .get(`/hr/applicants/${ids.applicant}/cv`)
        .expect(200)
    ).body;
    expect(cv.dataBase64).toBe(file.dataBase64);
    await as(tok.managerB).get(`/hr/applicants/${ids.applicant}`).expect(404);
    // Taking the CV away deletes its bytes.
    await as(tok.manager)
      .put(`/hr/applicants/${ids.applicant}/cv`, { file: null })
      .expect(200);
    expect(await prisma.hrFile.count()).toBe(0);
    await as(tok.manager)
      .put(`/hr/applicants/${ids.applicant}/cv`, {
        file: { ...file, contentType: "image/png" },
      })
      .expect(400);
  });

  it("hires into an employee file without a login, once", async () => {
    // A branch manager cannot make employee files by default; the owner can.
    await as(tok.manager)
      .post(`/hr/applicants/${ids.applicant}/hire`, {
        title: "مدرب",
        startsOn: today,
      })
      .expect(403);
    const hired = (
      await as(tok.owner)
        .post(`/hr/applicants/${ids.applicant}/hire`, {
          title: "مدرب",
          startsOn: today,
        })
        .expect(200)
    ).body;
    expect(hired.stage).toBe("HIRED");
    const profile = await prisma.employeeProfile.findUniqueOrThrow({
      where: { id: hired.employeeProfileId },
      include: { employmentPeriods: { include: { placements: true } } },
    });
    expect(profile).toMatchObject({ fullName: "سارة", userId: null });
    expect(profile.employmentPeriods[0]?.placements[0]).toMatchObject({
      branchId: ids.a,
      title: "مدرب",
    });
    await as(tok.owner)
      .post(`/hr/applicants/${ids.applicant}/hire`, {})
      .expect(409);
    await as(tok.manager)
      .post(`/hr/applicants/${ids.applicant}/stage`, { stage: "REJECTED" })
      .expect(409);

    await as(tok.manager)
      .patch(`/hr/openings/${ids.opening}`, { status: "CLOSED" })
      .expect(200);
    await as(tok.manager)
      .post("/hr/applicants", {
        openingId: ids.opening,
        fullName: "منى",
        phone: "0912000222",
      })
      .expect(409);
  });

  it("keeps a document, warns before it ends, and deletes its file on removal", async () => {
    const type = async (nameEn: string, isRequired: boolean) =>
      (
        await as(tok.owner)
          .post("/hr/document-types", {
            nameAr: `نوع ${nameEn}`,
            nameEn,
            isRequired,
            hasExpiry: true,
          })
          .expect(201)
      ).body.id as string;
    ids.card = await type("Card", true);
    ids.health = await type("Health", true);
    await as(tok.owner)
      .post("/hr/document-types", {
        nameAr: "نوع Card",
        nameEn: "Again",
        isRequired: false,
        hasExpiry: false,
      })
      .expect(409);

    const paper = {
      employeeProfileId: ids.coach,
      typeId: ids.card,
      expiresOn: addDays(today, 10),
      file,
    };
    await as(tok.owner)
      .post("/hr/documents", { ...paper, expiresOn: null })
      .expect(400);
    const added = (await as(tok.owner).post("/hr/documents", paper).expect(201))
      .body;
    ids.document = added.id;
    expect(added).toMatchObject({
      state: "EXPIRING",
      file: { fileName: "paper.pdf" },
    });

    const overview = (
      await as(tok.owner).get(`/hr/documents?branchId=${ids.a}`).expect(200)
    ).body;
    const row = overview.rows.find(
      (r: { employee: { employeeProfileId: string } }) =>
        r.employee.employeeProfileId === ids.coach,
    );
    expect(row.attention).toEqual({
      missing: [ids.health],
      expiring: [ids.card],
      expired: [],
    });
    expect(
      (await kindsFor(tok.owner)).find(
        (i) => i.kind === "people.documents_expiring",
      ),
    ).toMatchObject({ count: 1, outCount: 0 });
    expect(
      (await kindsFor(tok.manager)).some(
        (i) => i.kind === "people.documents_expiring",
      ),
    ).toBe(false);

    await as(tok.owner).get(`/hr/documents/${ids.document}/file`).expect(200);
    expect(
      await prisma.auditLog.count({ where: { action: "HR_DOCUMENT_OPENED" } }),
    ).toBe(1);
    await as(tok.coach).get(`/hr/documents/${ids.document}/file`).expect(403);

    await as(tok.owner)
      .post(`/hr/documents/${ids.document}/remove`, { reason: "نسخة خاطئة" })
      .expect(204);
    expect(await prisma.hrFile.count()).toBe(0);
    await as(tok.owner).get(`/hr/documents/${ids.document}/file`).expect(404);
    await expect(
      prisma.employeeDocument.delete({ where: { id: ids.document } }),
    ).rejects.toThrow();
  });

  it("issues a warning the employee confirms and answers, and withdraws it with a reason", async () => {
    const warning = {
      branchId: ids.a,
      employeeProfileId: ids.coach,
      level: "WRITTEN",
      happenedOn: today,
      reason: "تأخر ثلاث مرات",
    };
    await as(tok.manager)
      .post("/hr/warnings", { ...warning, employeeProfileId: ids.manager })
      .expect(403);
    await as(tok.manager)
      .post("/hr/warnings", { ...warning, employeeProfileId: ids.other })
      .expect(400);
    const staff = (
      await as(tok.manager)
        .get(`/hr/warnings/staff?branchId=${ids.a}`)
        .expect(200)
    ).body as { employeeProfileId: string }[];
    expect(staff.map((s) => s.employeeProfileId)).toContain(ids.coach);

    const issued = (
      await as(tok.manager).post("/hr/warnings", warning).expect(201)
    ).body;
    ids.warning = issued.id;
    expect(issued).toMatchObject({ counts: true, canWithdraw: true });

    const mine = (await as(tok.coach).get("/hr/my-records").expect(200)).body;
    expect(mine.waiting.warnings).toBe(1);
    expect(mine.warnings[0].withdrawnBy).toBeUndefined();
    await as(tok.reception)
      .post(`/hr/my-records/warnings/${ids.warning}/acknowledge`, {})
      .expect(404);
    await as(tok.coach)
      .post(`/hr/my-records/warnings/${ids.warning}/acknowledge`, {
        reply: "كنت مريضاً",
      })
      .expect(204);
    await as(tok.coach)
      .post(`/hr/my-records/warnings/${ids.warning}/acknowledge`, {})
      .expect(409);

    await as(tok.managerB)
      .post(`/hr/warnings/${ids.warning}/withdraw`, { reason: "خطأ" })
      .expect(404);
    const withdrawn = (
      await as(tok.manager)
        .post(`/hr/warnings/${ids.warning}/withdraw`, { reason: "عذر مقبول" })
        .expect(200)
    ).body;
    expect(withdrawn).toMatchObject({
      status: "WITHDRAWN",
      counts: false,
      employeeReply: "كنت مريضاً",
    });
    await expect(
      prisma.employeeWarning.delete({ where: { id: ids.warning } }),
    ).rejects.toThrow();
  });

  it("gives a course, lets the employee report it, and needs somebody else to confirm", async () => {
    const course = (
      await as(tok.manager)
        .post("/hr/courses", { name: "إسعافات أولية", validMonths: 12 })
        .expect(201)
    ).body;
    await as(tok.manager)
      .post("/hr/courses", { name: "إسعافات أولية" })
      .expect(409);
    const assign = {
      branchId: ids.a,
      courseId: course.id,
      employeeProfileIds: [ids.coach, ids.manager],
      dueOn: today,
    };
    expect(
      (await as(tok.manager).post("/hr/training", assign).expect(201)).body,
    ).toEqual({ assigned: 2, skipped: [] });
    const twice = (
      await as(tok.manager).post("/hr/training", assign).expect(201)
    ).body;
    expect(twice.assigned).toBe(0);
    expect(twice.skipped).toHaveLength(2);

    const rows = (
      await as(tok.manager)
        .get(`/hr/training?branchId=${ids.a}&show=OPEN`)
        .expect(200)
    ).body.items as {
      id: string;
      employee: { employeeProfileId: string };
      canDecide: boolean;
    }[];
    const of = (profile: string) => {
      const row = rows.find((r) => r.employee.employeeProfileId === profile);
      if (!row) throw new Error("training row missing");
      return row;
    };
    expect(of(ids.manager).canDecide).toBe(false);
    await as(tok.manager)
      .post(`/hr/training/${of(ids.manager).id}/complete`, {
        completedOn: today,
      })
      .expect(403);

    await as(tok.coach)
      .post(`/hr/my-records/training/${of(ids.coach).id}/report`)
      .expect(204);
    expect(
      (await kindsFor(tok.manager)).find(
        (i) => i.kind === "people.training_reported",
      ),
    ).toMatchObject({ count: 1 });
    const done = (
      await as(tok.manager)
        .post(`/hr/training/${of(ids.coach).id}/complete`, {
          completedOn: today,
          score: 90,
        })
        .expect(200)
    ).body;
    expect(done).toMatchObject({ state: "COMPLETED", score: 90 });
    expect(Number(done.validUntil.slice(0, 4))).toBe(
      Number(today.slice(0, 4)) + 1,
    );
  });

  it("shows an announcement to the people it is for, and counts who read it", async () => {
    const news = {
      branchId: ids.a,
      title: "اجتماع المدربين",
      body: "السبت التاسعة صباحاً",
      audience: ["TRAINER"],
      mustRead: true,
    };
    await as(tok.manager)
      .post("/hr/announcements", { ...news, branchId: null })
      .expect(403);
    const out = (
      await as(tok.manager).post("/hr/announcements", news).expect(201)
    ).body;
    expect(out.readers).toEqual({ read: 0, total: 1 });

    const coach = (await as(tok.coach).get("/hr/my-records").expect(200)).body;
    expect(coach.waiting.announcements).toBe(1);
    const reception = (
      await as(tok.reception).get("/hr/my-records").expect(200)
    ).body;
    expect(reception).toMatchObject({
      employeeProfileId: null,
      announcements: [],
    });
    await as(tok.kiosk).get("/hr/my-records").expect(403);

    await as(tok.reception)
      .post(`/hr/my-records/announcements/${out.id}/read`)
      .expect(404);
    await as(tok.coach)
      .post(`/hr/my-records/announcements/${out.id}/read`)
      .expect(204);
    await as(tok.coach)
      .post(`/hr/my-records/announcements/${out.id}/read`)
      .expect(204);
    const readers = (
      await as(tok.manager)
        .get(`/hr/announcements/${out.id}/readers?branchId=${ids.a}`)
        .expect(200)
    ).body as { readAt: string | null }[];
    expect(readers).toHaveLength(1);
    expect(readers[0]?.readAt).not.toBeNull();

    await as(tok.manager)
      .post(`/hr/announcements/${out.id}/archive`)
      .expect(204);
    expect(
      (await as(tok.coach).get("/hr/my-records").expect(200)).body
        .announcements,
    ).toEqual([]);
  });

  it("shows the records in the employee's file, each behind its switch and permission", async () => {
    const url = `/hr/employees/${ids.coach}/file`;
    const seen = (await as(tok.owner).get(url).expect(200)).body;
    expect(seen.documents.data.documents).toEqual([]);
    expect(seen.warnings.data.warnings).toHaveLength(1);
    expect(seen.training.data.training).toHaveLength(1);
    await as(tok.owner)
      .put("/hr/screen-settings", { tabWarnings: false })
      .expect(200);
    const hidden = (await as(tok.owner).get(url).expect(200)).body;
    expect(hidden.warnings).toEqual({ hidden: true, data: null });
  });

  it("refuses what the club's settings require when it is left out", async () => {
    const layouts = (await as(tok.owner).get("/screen-layouts").expect(200))
      .body as { screen: string }[];
    expect(layouts.some((l) => l.screen === "people")).toBe(true);
    await as(tok.owner)
      .put("/screen-layouts/people", { fields: { applicantCv: "REQUIRED" } })
      .expect(200);
    await as(tok.manager)
      .patch(`/hr/openings/${ids.opening}`, { status: "OPEN" })
      .expect(200);
    const body = {
      openingId: ids.opening,
      fullName: "منى",
      phone: "0912000222",
    };
    await as(tok.manager).post("/hr/applicants", body).expect(400);
    await as(tok.manager)
      .post("/hr/applicants", { ...body, cv: file })
      .expect(201);
  });
});
