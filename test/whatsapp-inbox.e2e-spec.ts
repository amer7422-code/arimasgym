import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.setup";
import { parseEnv } from "../src/config/env";
import { PrismaService } from "../src/prisma/prisma.service";
import type {
  InboxListResponse,
  InboxThreadResponse,
} from "../src/whatsapp/inbox/inbox.response";
import { WhatsappInboxService } from "../src/whatsapp/inbox/inbox.service";
import { WhatsappMessagesService } from "../src/whatsapp/messages.service";
import type {
  InboundText,
  LinkMethod,
  LinkSnapshot,
  ProviderHandlers,
  WhatsappChannelProvider,
} from "../src/whatsapp/providers/provider";
import { WebQrProvider } from "../src/whatsapp/providers/web-qr.provider";
import { localHour } from "../src/whatsapp/send-rules";
import { resetDatabase, staffWithToken } from "./helpers";

// WA-010: the WhatsApp inbox. CI never connects to WhatsApp: the QR provider is replaced by a fake, and each pass of the send
// queue is run by the test with the time it chooses. Tests run in order and share state.

class FakeWebQr implements WhatsappChannelProvider {
  readonly kind = "WEB_QR" as const;
  handlers: ProviderHandlers | null = null;
  readonly sent: { to: string; text: string }[] = [];
  private readonly running = new Map<string, LinkSnapshot>();

  available() {
    return { ok: true } as const;
  }
  setHandlers(handlers: ProviderHandlers): void {
    this.handlers = handlers;
  }
  async start(
    accountId: string,
    options: { method: LinkMethod },
  ): Promise<void> {
    this.running.set(accountId, {
      qr: options.method === "QR" ? "2@fake" : null,
      pairingCode: null,
      lastError: null,
    });
  }
  async resume(): Promise<void> {}
  isRunning(accountId: string): boolean {
    return this.running.has(accountId);
  }
  snapshot(accountId: string): LinkSnapshot | null {
    return this.running.get(accountId) ?? null;
  }
  async stop(accountId: string): Promise<void> {
    this.running.delete(accountId);
  }
  async sendText(
    _accountId: string,
    to: string,
    text: string,
  ): Promise<{ providerMessageId: string | null }> {
    this.sent.push({ to, text });
    return { providerMessageId: `fake-${this.sent.length}` };
  }
  async sendImage(): Promise<{ providerMessageId: string | null }> {
    return { providerMessageId: null };
  }
}

describe("whatsapp inbox (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let queue: WhatsappMessagesService;
  let inbox: WhatsappInboxService;
  const fake = new FakeWebQr();
  const tok = { owner: "", deskA: "", deskB: "", managerA: "", coach: "" };
  const ids = {
    a: "",
    b: "",
    account: "",
    deskA: "",
    deskB: "",
    managerA: "",
    member: "",
  };
  const GUEST = "+249912000101";
  const MEMBER = "+249912000102";
  const OLD = "+249912000103";
  const OTHER = "+249912000104";
  // The queue's clock runs a minute ahead of the real one, so what was just queued is due at the next pass.
  const start = Date.now() + 60_000;
  const at = (seconds: number) => new Date(start + seconds * 1000);
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  const rules = {
    defaultCountryCode: "249",
    timezone: "Africa/Khartoum",
    quietStartHour: 0,
    quietEndHour: 0,
    minGapSeconds: 5,
    maxGapSeconds: 5,
  };
  const on = { enabled: true, retentionDays: 90, replyMinutes: 60 };

  const as = (token: string) => {
    const send = (method: "get" | "post" | "put" | "patch", url: string) => {
      const server = request(app.getHttpServer());
      return server[method](url).set("Authorization", `Bearer ${token}`);
    };
    return {
      get: (url: string) => send("get", url),
      post: (url: string, body: object = {}) => send("post", url).send(body),
      put: (url: string, body: object = {}) => send("put", url).send(body),
      patch: (url: string, body: object = {}) => send("patch", url).send(body),
    };
  };
  let arrivals = 0;
  const write = async (
    fromPhone: string,
    text: string | null,
    more: Partial<InboundText> = {},
  ): Promise<void> => {
    arrivals += 1;
    await fake.handlers?.onInbound({
      accountId: ids.account,
      fromPhone,
      text,
      id: `wa-${arrivals}`,
      at: new Date(),
      ...more,
    });
  };
  const list = async (
    token: string,
    branchId: string,
    more = "",
  ): Promise<InboxListResponse> =>
    (
      await as(token)
        .get(`/whatsapp/inbox?branchId=${branchId}${more}`)
        .expect(200)
    ).body;
  const phones = (answer: InboxListResponse) =>
    answer.items.map((one) => one.phone);
  const idOf = async (phone: string): Promise<string> =>
    (
      await prisma.whatsappConversation.findUniqueOrThrow({
        where: { accountId_phone: { accountId: ids.account, phone } },
      })
    ).id;
  const thread = async (
    token: string,
    phone: string,
  ): Promise<InboxThreadResponse> =>
    (
      await as(token)
        .get(`/whatsapp/inbox/${await idOf(phone)}`)
        .expect(200)
    ).body;

  beforeAll(async () => {
    const parsed = parseEnv(process.env);
    if (!parsed.ok) throw new Error(parsed.errors.join("; "));
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(WebQrProvider)
      .useValue(fake)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app, parsed.env);
    await app.init();
    prisma = app.get(PrismaService);
    queue = app.get(WhatsappMessagesService);
    queue.onModuleDestroy(); // stop the background worker; the test runs each pass itself
    inbox = app.get(WhatsappInboxService);
    await resetDatabase(prisma);
    tok.owner = (
      await staffWithToken(app, prisma, "+249900000921", [{ role: "OWNER" }])
    ).token;
    ids.a = (
      await as(tok.owner)
        .post("/branches", { code: "INA", name: "الخرطوم" })
        .expect(201)
    ).body.id;
    ids.b = (
      await as(tok.owner)
        .post("/branches", { code: "INB", name: "أم درمان" })
        .expect(201)
    ).body.id;
    const deskA = await staffWithToken(app, prisma, "+249900000922", [
      { role: "RECEPTIONIST", branchId: ids.a },
    ]);
    const deskB = await staffWithToken(app, prisma, "+249900000923", [
      { role: "RECEPTIONIST", branchId: ids.b },
    ]);
    const managerA = await staffWithToken(app, prisma, "+249900000924", [
      { role: "BRANCH_MANAGER", branchId: ids.a },
    ]);
    Object.assign(tok, {
      deskA: deskA.token,
      deskB: deskB.token,
      managerA: managerA.token,
    });
    Object.assign(ids, {
      deskA: deskA.userId,
      deskB: deskB.userId,
      managerA: managerA.userId,
    });
    tok.coach = (
      await staffWithToken(app, prisma, "+249900000925", [
        { role: "TRAINER", branchId: ids.a },
      ])
    ).token;
    ids.member = (
      await prisma.member.create({
        data: { fullName: "سارة أحمد", phone: MEMBER, homeBranchId: ids.a },
      })
    ).id;

    await as(tok.owner).put("/whatsapp/settings", rules).expect(200);
    ids.account = (
      await as(tok.owner)
        .post("/whatsapp/accounts", { label: "الاستقبال", isAutoSend: true })
        .expect(201)
    ).body.id;
    await as(tok.owner)
      .post(`/whatsapp/accounts/${ids.account}/link`, { method: "QR" })
      .expect(200);
    await fake.handlers?.onStatus({
      accountId: ids.account,
      status: "CONNECTED",
      phoneNumber: "+249944444444",
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it("keeps nothing until the owner turns it on, and leaves its settings to them", async () => {
    await write(GUEST, "مرحباً");
    expect(await prisma.whatsappConversation.count()).toBe(0);
    expect(await list(tok.deskA, ids.a)).toMatchObject({
      enabled: false,
      items: [],
      counts: { waiting: 0, mine: 0, open: 0 },
    });

    await as(tok.managerA).get("/whatsapp/inbox/settings").expect(403);
    await as(tok.deskA).put("/whatsapp/inbox/settings", on).expect(403);
    await as(tok.owner)
      .put("/whatsapp/inbox/settings", { ...on, retentionDays: 3 })
      .expect(400);
    await as(tok.owner)
      .put("/whatsapp/inbox/settings", { ...on, replyMinutes: 2 })
      .expect(400);
    expect(
      (await as(tok.owner).get("/whatsapp/inbox/settings").expect(200)).body,
    ).toEqual({ ...on, enabled: false, conversations: 0 });
    expect(
      (await as(tok.owner).put("/whatsapp/inbox/settings", on).expect(200))
        .body,
    ).toEqual({ ...on, conversations: 0 });
  });

  it("shows a contact of no branch to everybody who reads the inbox, and a member only to their branch", async () => {
    await write(GUEST, "كم سعر الاشتراك؟", {
      id: "twice",
      name: " Mona   Ali ",
    });
    await write(GUEST, "كم سعر الاشتراك؟", {
      id: "twice",
      name: " Mona   Ali ",
    });
    await write(MEMBER, null, { kind: "IMAGE" });
    expect(await prisma.whatsappInboxMessage.count()).toBe(2);

    const a = await list(tok.deskA, ids.a);
    expect(phones(a)).toEqual([GUEST, MEMBER]);
    expect(a.counts).toEqual({ waiting: 2, mine: 0, open: 2 });
    expect(a.items[0]).toMatchObject({
      name: "Mona Ali",
      member: null,
      lead: null,
      branchId: null,
      status: "OPEN",
      late: false,
      lastMessage: { fromUs: false, kind: "TEXT", text: "كم سعر الاشتراك؟" },
    });
    expect(a.items[1]).toMatchObject({
      name: "سارة أحمد",
      member: { id: ids.member },
      branchId: ids.a,
      lastMessage: { kind: "IMAGE", text: null },
    });
    expect(phones(await list(tok.deskB, ids.b))).toEqual([GUEST]);

    await as(tok.deskB)
      .get(`/whatsapp/inbox/${await idOf(MEMBER)}`)
      .expect(404);
    await as(tok.deskB)
      .post(`/whatsapp/inbox/${await idOf(MEMBER)}/messages`, { text: "x" })
      .expect(404);
    await as(tok.deskB).get(`/whatsapp/inbox?branchId=${ids.a}`).expect(403);
    await as(tok.coach).get(`/whatsapp/inbox?branchId=${ids.a}`).expect(403);

    expect(
      phones(
        await list(tok.deskA, ids.a, `&search=${encodeURIComponent("سارة")}`),
      ),
    ).toEqual([MEMBER]);
    expect(phones(await list(tok.deskA, ids.a, "&search=0912000101"))).toEqual([
      GUEST,
    ]);
  });

  it("answers through the send queue, before other messages and in quiet hours too", async () => {
    const template = (name: string, body: string) =>
      as(tok.owner)
        .post("/whatsapp/templates", { name, category: "GENERAL", body })
        .expect(201);
    await template("ترحيب سريع", "أهلاً {name} في {gym_name}");
    await template("موعد الانتهاء", "ينتهي اشتراكك في {end_date}");
    const before = await thread(tok.deskA, GUEST);
    expect(before).toMatchObject({
      can: { reply: true, move: true },
      sending: { connected: true, block: null },
      retentionDays: 90,
    });
    // Nobody knows the branch yet, so they can only take it themselves.
    expect(before.staff.map((one) => one.id)).toEqual([ids.deskA]);
    // Only the text that has all it asks for.
    expect(before.texts.map((one) => one.text)).toEqual([
      "أهلاً Mona في ARIMAS GYM",
    ]);

    const url = `/whatsapp/inbox/${await idOf(GUEST)}/messages`;
    await as(tok.coach).post(url, { text: "x" }).expect(403);
    await as(tok.deskA).post(url, { text: "   " }).expect(400);
    await as(tok.owner)
      .post("/whatsapp/messages", {
        to: MEMBER,
        kind: "SERVICE",
        text: "رسالة عادية",
      })
      .expect(201);
    const answered: InboxThreadResponse = (
      await as(tok.deskA).post(url, { text: " الشهر بـ 100 " }).expect(201)
    ).body;
    expect(answered.conversation).toMatchObject({
      waitingSince: null,
      lastMessage: { fromUs: true, text: "الشهر بـ 100" },
    });
    expect(answered.messages.at(-1)).toMatchObject({
      text: "الشهر بـ 100",
      fromUs: true,
      sent: { status: "QUEUED", source: "REPLY", by: { id: ids.deskA } },
    });
    expect(await queue.runOnce(at(10))).toBe(1);
    expect(fake.sent.at(-1)).toEqual({ to: GUEST, text: "الشهر بـ 100" });

    const hour = localHour(at(20), "Africa/Khartoum");
    await as(tok.owner)
      .put("/whatsapp/settings", {
        ...rules,
        quietStartHour: hour,
        quietEndHour: (hour + 1) % 24,
      })
      .expect(200);
    await as(tok.deskA)
      .post(`/whatsapp/inbox/${await idOf(MEMBER)}/messages`, {
        text: "وصلت الصورة",
      })
      .expect(201);
    expect(await queue.runOnce(at(20))).toBe(1);
    expect(fake.sent.at(-1)).toEqual({ to: MEMBER, text: "وصلت الصورة" });
    expect(await queue.runOnce(at(30))).toBe(0);
    await as(tok.owner).put("/whatsapp/settings", rules).expect(200);
    expect(await queue.runOnce(at(40))).toBe(1);
    expect(fake.sent.at(-1)).toEqual({ to: MEMBER, text: "رسالة عادية" });
    // The settings form of WhatsApp does not touch the inbox.
    expect(
      (await as(tok.owner).get("/whatsapp/inbox/settings").expect(200)).body,
    ).toMatchObject(on);
  });

  it("never answers whoever stopped the messages, or somebody unknown after a day", async () => {
    await write(OLD, "هل أنتم مفتوحون؟", { at: ago(25 * 60) });
    expect((await thread(tok.deskA, OLD)).sending.block).toBe("NO_CONSENT");
    const late = await as(tok.deskA)
      .post(`/whatsapp/inbox/${await idOf(OLD)}/messages`, { text: "نعم" })
      .expect(422);
    expect(late.body.error).toBe("NO_CONSENT");

    await write(GUEST, "إيقاف");
    const stopped = await as(tok.deskA)
      .post(`/whatsapp/inbox/${await idOf(GUEST)}/messages`, { text: "لماذا؟" })
      .expect(422);
    expect(stopped.body.error).toBe("STOPPED");
    expect(
      await prisma.whatsappMessage.count({ where: { source: "REPLY" } }),
    ).toBe(2);
  });

  it("stops waiting after an answer from the phone or a close, and opens again when they write", async () => {
    await write(OTHER, "مساء الخير", { at: ago(9) });
    await write(OTHER, "أهلاً بك", { at: ago(8), fromMe: true, name: "ARIMAS" });
    const answered = await thread(tok.deskA, OTHER);
    expect(answered.conversation).toMatchObject({
      name: null,
      waitingSince: null,
      status: "OPEN",
    });
    expect(
      answered.messages.map((one) => [one.text, one.fromUs, one.sent]),
    ).toEqual([
      ["مساء الخير", false, null],
      ["أهلاً بك", true, null],
    ]);

    await write(OTHER, "شكراً", { at: ago(7) });
    const url = `/whatsapp/inbox/${await idOf(OTHER)}`;
    expect(
      (await as(tok.deskA).patch(url, { status: "CLOSED" }).expect(200)).body
        .conversation,
    ).toMatchObject({ status: "CLOSED", waitingSince: null });
    expect(phones(await list(tok.deskA, ids.a, "&view=closed"))).toEqual([
      OTHER,
    ]);
    await write(OTHER, "سؤال آخر", { at: new Date(Date.now() + 1000) });
    expect((await thread(tok.deskA, OTHER)).conversation).toMatchObject({
      status: "OPEN",
      waitingSince: expect.any(String),
    });
  });

  it("gives a conversation to staff of its branch and moves only a contact nobody knows", async () => {
    const other = `/whatsapp/inbox/${await idOf(OTHER)}`;
    await as(tok.deskA)
      .patch(other, { assignedToId: ids.managerA })
      .expect(400);
    await as(tok.deskA).patch(other, { branchId: ids.b }).expect(403);
    const moved: InboxThreadResponse = (
      await as(tok.deskA).patch(other, { branchId: ids.a }).expect(200)
    ).body;
    expect(moved.conversation.branchId).toBe(ids.a);
    expect(moved.staff.map((one) => one.id)).toEqual(
      expect.arrayContaining([ids.deskA, ids.managerA]),
    );
    expect(moved.staff.map((one) => one.id)).not.toContain(ids.deskB);
    await as(tok.deskB).get(other).expect(404);

    await as(tok.deskA).patch(other, { assignedToId: ids.deskB }).expect(400);
    await as(tok.deskA)
      .patch(other, { assignedToId: ids.managerA })
      .expect(200);
    expect(phones(await list(tok.managerA, ids.a, "&view=mine"))).toEqual([
      OTHER,
    ]);
    expect(
      (await as(tok.deskA).patch(other, { assignedToId: null }).expect(200))
        .body.conversation.assignedTo,
    ).toBeNull();

    await as(tok.owner)
      .patch(`/whatsapp/inbox/${await idOf(MEMBER)}`, { branchId: ids.b })
      .expect(409);
    // Whoever becomes a lead goes to the lead's branch, even before they write again.
    await prisma.lead.create({
      data: { branchId: ids.b, fullName: "منى علي", phone: GUEST },
    });
    const lead: InboxThreadResponse = (
      await as(tok.owner)
        .patch(`/whatsapp/inbox/${await idOf(GUEST)}`, {})
        .expect(200)
    ).body;
    expect(lead).toMatchObject({
      conversation: {
        branchId: ids.b,
        name: "منى علي",
        lead: { fullName: "منى علي" },
      },
      can: { move: false },
    });
    await as(tok.deskA)
      .get(`/whatsapp/inbox/${await idOf(GUEST)}`)
      .expect(404);
  });

  it("rings for what has waited too long, without saying who wrote", async () => {
    const bell = (await as(tok.deskA).get("/notifications").expect(200)).body
      .items as { kind: string }[];
    const cards = bell.filter((one) => one.kind === "inbox.waiting");
    expect(cards).toEqual([
      expect.objectContaining({
        category: "messages",
        branchId: null,
        count: 1,
      }),
    ]);
    expect(JSON.stringify(cards)).not.toContain(OLD);
    const coach = (await as(tok.coach).get("/notifications").expect(200)).body
      .items as { kind: string }[];
    expect(coach.some((one) => one.kind === "inbox.waiting")).toBe(false);
  });

  it("sends an answer by itself once the number is back", async () => {
    await fake.handlers?.onStatus({
      accountId: ids.account,
      status: "DISCONNECTED",
      reason: "CONNECTION_LOST",
    });
    const held: InboxThreadResponse = (
      await as(tok.deskA)
        .post(`/whatsapp/inbox/${await idOf(MEMBER)}/messages`, {
          text: "نراك غداً",
        })
        .expect(201)
    ).body;
    expect(held.sending.connected).toBe(false);
    expect(held.messages.at(-1)?.sent).toMatchObject({
      status: "HELD",
      reason: "ACCOUNT_DISCONNECTED",
    });
    expect(await queue.runOnce(at(50))).toBe(0);
    await fake.handlers?.onStatus({
      accountId: ids.account,
      status: "CONNECTED",
      phoneNumber: "+249944444444",
    });
    expect(await queue.runOnce(at(60))).toBe(1);
    expect(fake.sent.at(-1)).toEqual({ to: MEMBER, text: "نراك غداً" });
  });

  it("writes down who did what without the words, and deletes what is older than the club keeps", async () => {
    const audit = await prisma.auditLog.findMany({
      where: { entity: "whatsapp_conversation" },
    });
    expect(audit.some((one) => one.action === "WHATSAPP_INBOX_ANSWERED")).toBe(
      true,
    );
    expect(
      audit.some((one) => one.action === "WHATSAPP_CONVERSATION_UPDATED"),
    ).toBe(true);
    expect(JSON.stringify(audit)).not.toMatch(/\+2499120001|نراك غداً/);

    await as(tok.owner)
      .put("/whatsapp/inbox/settings", {
        ...on,
        enabled: false,
        retentionDays: 7,
      })
      .expect(200);
    await inbox.cleanUp(new Date());
    expect(await prisma.whatsappConversation.count()).toBe(4);
    await inbox.cleanUp(new Date(Date.now() + 8 * 86_400_000));
    expect(await prisma.whatsappConversation.count()).toBe(0);
    expect(await prisma.whatsappInboxMessage.count()).toBe(0);
    // The log of what the club sent stays.
    expect(
      await prisma.whatsappMessage.count({
        where: { source: "REPLY", conversationId: null },
      }),
    ).toBe(3);
  });
});
