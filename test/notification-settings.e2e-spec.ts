import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { PrismaService } from "../src/prisma/prisma.service";
import { createTestApp, resetDatabase, staffWithToken } from "./helpers";

// SET-NOTIFY-05: the club-wide settings of the notification centre. Only an organization-wide holder of role.manage
// reads or changes them; a kind the club turns off leaves every bell and shows as off on the staff edit page.
describe("notification centre settings (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) =>
      http().get(url).set("Authorization", `Bearer ${token}`),
    put: (url: string, body: object = {}) =>
      http().put(url).set("Authorization", `Bearer ${token}`).send(body),
    post: (url: string, body: object = {}) =>
      http().post(url).set("Authorization", `Bearer ${token}`).send(body),
  });
  const kindsOf = (body: { items: { kind: string }[] }) =>
    body.items.map((i) => i.kind);

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, "+249900009101", [
      { role: "OWNER" },
    ]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    ids.branch = (
      await as(tok.owner)
        .post("/branches", { code: "NS1", name: "Settings 1" })
        .expect(201)
    ).body.id;
    tok.manager = (
      await staffWithToken(app, prisma, "+249900009102", [
        { role: "BRANCH_MANAGER", branchId: ids.branch },
      ])
    ).token;
    const receptionist = await staffWithToken(app, prisma, "+249900009103", [
      { role: "RECEPTIONIST", branchId: ids.branch },
    ]);
    tok.receptionist = receptionist.token;
    ids.receptionist = receptionist.userId;
    // A lead whose follow-up was due yesterday raises the leads alert in this branch.
    await prisma.lead.create({
      data: {
        branchId: ids.branch,
        fullName: "Lead Due",
        phone: "+249912009101",
        status: "NEW",
        nextFollowUpAt: new Date(Date.now() - 2 * 86_400_000),
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it("starts with every kind on and the old limits, and keeps the settings to role.manage held for the whole club", async () => {
    const settings = (
      await as(tok.owner).get("/notifications/settings").expect(200)
    ).body;
    expect(settings.endedLookbackDays).toBe(3);
    expect(settings.whatsappFailedHours).toBe(24);
    expect(settings.kinds.length).toBe(13);
    expect(settings.kinds.every((k: { enabled: boolean }) => k.enabled)).toBe(
      true,
    );
    await as(tok.manager).get("/notifications/settings").expect(403);
    await as(tok.receptionist)
      .put("/notifications/settings", { endedLookbackDays: 5 })
      .expect(403);
  });

  it("refuses unknown kinds and limits out of range", async () => {
    await as(tok.owner)
      .put("/notifications/settings", { disabledKinds: ["nowhere"] })
      .expect(400);
    await as(tok.owner)
      .put("/notifications/settings", { endedLookbackDays: 0 })
      .expect(400);
    await as(tok.owner)
      .put("/notifications/settings", { endedLookbackDays: 31 })
      .expect(400);
    await as(tok.owner)
      .put("/notifications/settings", { whatsappFailedHours: 169 })
      .expect(400);
  });

  it("takes a kind the club turns off out of every bell, and brings it back when turned on", async () => {
    expect(
      kindsOf((await as(tok.owner).get("/notifications").expect(200)).body),
    ).toContain("leads.follow_up_due");

    const saved = (
      await as(tok.owner)
        .put("/notifications/settings", {
          disabledKinds: ["leads"],
          endedLookbackDays: 7,
          whatsappFailedHours: 48,
        })
        .expect(200)
    ).body;
    expect(
      saved.kinds.find((k: { kind: string }) => k.kind === "leads"),
    ).toEqual({ kind: "leads", enabled: false });
    expect(saved).toMatchObject({
      endedLookbackDays: 7,
      whatsappFailedHours: 48,
    });

    const bell = (await as(tok.owner).get("/notifications").expect(200)).body;
    expect(kindsOf(bell)).not.toContain("leads.follow_up_due");
    expect(bell.receiving).not.toContain("leads");

    // The staff edit page says the club turned it off, even for an employee whose exception turns it on.
    await as(tok.owner)
      .put(`/staff/${ids.receptionist}/notification-preferences`, {
        preferences: [{ kind: "leads", mode: "ON" }],
      })
      .expect(200);
    const prefs = (
      await as(tok.owner)
        .get(`/staff/${ids.receptionist}/notification-preferences`)
        .expect(200)
    ).body;
    expect(
      prefs.items.find((i: { kind: string }) => i.kind === "leads"),
    ).toMatchObject({ mode: "ON", clubOff: true, receives: false });

    const audit = await prisma.auditLog.findFirst({
      where: { action: "NOTIFICATION_SETTINGS_UPDATED" },
      orderBy: { createdAt: "desc" },
    });
    expect(audit?.data).toMatchObject({
      before: { disabledKinds: [], endedLookbackDays: 3 },
      after: {
        disabledKinds: ["leads"],
        endedLookbackDays: 7,
        whatsappFailedHours: 48,
      },
    });

    await as(tok.owner)
      .put("/notifications/settings", { disabledKinds: [] })
      .expect(200);
    expect(
      kindsOf((await as(tok.owner).get("/notifications").expect(200)).body),
    ).toContain("leads.follow_up_due");
  });
});
