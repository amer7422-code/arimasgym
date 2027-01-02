import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import {
  addMonths,
  firstDay,
  lastDay,
} from "../src/accounting/accounting.rules";
import { MonthsService } from "../src/accounting/months.service";
import { addDays, toDbDate, todayIn } from "../src/common/dates";
import type { PrismaService } from "../src/prisma/prisma.service";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// ACC-02: the books of a branch. Somebody writes a journal and somebody else posts it, other income goes into the drawer, the
// statements balance, and a closed month takes nothing more while the day's sales go on.
describe("accounting (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let today = "";
  let thisMonth = "";
  let lastMonth = "";
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) =>
      http().get(url).set("Authorization", `Bearer ${token}`),
    put: (url: string, body: object = {}) =>
      http()
        .put(url)
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", idem())
        .send(body),
    patch: (url: string, body: object = {}) =>
      http().patch(url).set("Authorization", `Bearer ${token}`).send(body),
    post: (url: string, body: object = {}, key = idem()) =>
      http()
        .post(url)
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", key)
        .send(body),
  });
  const journal = (over: Record<string, unknown> = {}) => ({
    branchId: ids.b1,
    entryDate: today,
    memo: "Capital paid in",
    lines: [
      { accountCode: "1020", debit: "1000.00" },
      { accountCode: "3100", credit: "1000.00", description: "Owner" },
    ],
    ...over,
  });
  const income = (over: Record<string, unknown> = {}) => ({
    branchId: ids.b1,
    accountCode: "4300",
    amount: "250.00",
    method: "BANK_TRANSFER",
    reference: "TR-9",
    receivedOn: today,
    ...over,
  });
  const lines = async (entryId: string) =>
    (
      await prisma.journalLine.findMany({
        where: { entryId },
        orderBy: { accountCode: "asc" },
      })
    ).map((l) => [l.accountCode, l.debit.toFixed(2), l.credit.toFixed(2)]);
  const grant = (branchId: string, role: string, permissions: string[]) =>
    as(tok.owner)
      .put(`/roles/${role}/permissions`, {
        branchId,
        changes: permissions.map((permission) => ({
          permission,
          granted: true,
        })),
        reason: "Accounting test",
      })
      .expect(200);

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    await prisma.ledgerAccount.deleteMany({ where: { code: "4395" } });
    tok.owner = (
      await staffWithToken(app, prisma, "+249900009701", [{ role: "OWNER" }])
    ).token;
    ids.b1 = (
      await as(tok.owner)
        .post("/branches", { code: "AC1", name: "Accounts 1" })
        .expect(201)
    ).body.id;
    ids.b2 = (
      await as(tok.owner)
        .post("/branches", { code: "AC2", name: "Accounts 2" })
        .expect(201)
    ).body.id;
    tok.accountant = (
      await staffWithToken(app, prisma, "+249900009702", [
        { role: "ACCOUNTANT", branchId: ids.b1 },
      ])
    ).token;
    tok.manager2 = (
      await staffWithToken(app, prisma, "+249900009703", [
        { role: "BRANCH_MANAGER", branchId: ids.b2 },
      ])
    ).token;
    const branch = await prisma.branch.findUniqueOrThrow({
      where: { id: ids.b1 },
    });
    today = todayIn(branch.timezone);
    thisMonth = today.slice(0, 7);
    lastMonth = addMonths(thisMonth, -1);
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await prisma.ledgerAccount.deleteMany({ where: { code: "4395" } });
    await app.close();
  });

  it("is the owner's alone until a role is given it, and then only in that branch", async () => {
    await as(tok.accountant)
      .get(`/accounting/overview?branchId=${ids.b1}`)
      .expect(403);
    await as(tok.accountant)
      .post("/accounting/journals", journal())
      .expect(403);

    await grant(ids.b1, "ACCOUNTANT", [
      "accounting.read",
      "accounting.journal.create",
    ]);
    await grant(ids.b2, "BRANCH_MANAGER", [
      "accounting.read",
      "accounting.journal.create",
      "accounting.journal.approve",
      "accounting.journal.reverse",
    ]);
    const options = (
      await as(tok.accountant)
        .get(`/accounting/options?branchId=${ids.b1}`)
        .expect(200)
    ).body;
    expect(options).toMatchObject({
      branchId: ids.b1,
      today,
      drawerOpen: false,
      postsAtOnce: false,
      closedUntil: null,
      hasOpeningBalances: false,
      journalsEnabled: true,
      secondPersonRequired: false,
      backdateDays: 31,
      autoCloseMonth: false,
      can: {
        createJournal: true,
        recordIncome: false,
        closeMonth: false,
        reopenMonth: false,
        manageAccounts: false,
      },
    });
    const codes = (options.accounts as { code: string }[]).map((a) => a.code);
    expect(codes).toContain("1020");
    expect(codes).not.toContain("1100");
    expect(
      (options.incomeAccounts as { code: string }[]).map((a) => a.code),
    ).toEqual(["4300", "4310", "4390"]);

    await as(tok.accountant)
      .get(`/accounting/overview?branchId=${ids.b2}`)
      .expect(403);
    await as(tok.accountant)
      .get(`/accounting/settings?branchId=${ids.b1}`)
      .expect(403);
    await as(tok.accountant).post("/accounting/income", income()).expect(403);
    await as(tok.accountant)
      .post("/accounting/accounts", {
        code: "4395",
        nameAr: "حساب",
        type: "REVENUE",
      })
      .expect(403);
  });

  it("holds a journal until somebody else approves it, and then posts one entry", async () => {
    const written = (
      await as(tok.accountant)
        .post("/accounting/journals", journal())
        .expect(201)
    ).body;
    expect(written).toMatchObject({
      journalNo: "AC1-JV-000001",
      status: "PENDING",
      total: "1000.00",
      entryDate: today,
      entryId: null,
      actions: {
        approve: false,
        reject: false,
        withdraw: true,
        reverse: false,
      },
    });
    expect(await prisma.journalEntry.count()).toBe(0);

    const bell = (await as(tok.owner).get("/notifications").expect(200)).body
      .items as { kind: string; branchId: string; count: number }[];
    expect(
      bell.find((i) => i.kind === "accounting.journal_waiting"),
    ).toMatchObject({ branchId: ids.b1, count: 1 });
    const center = (await as(tok.owner).get("/approvals").expect(200)).body
      .items as { type: string; id: string; actions: object }[];
    expect(center.filter((i) => i.type === "JOURNAL")).toEqual([
      expect.objectContaining({
        id: written.id,
        actions: { approve: true, reject: true, withdraw: false },
      }),
    ]);

    await as(tok.accountant)
      .post(`/accounting/journals/${written.id}/approve`)
      .expect(403);
    await as(tok.manager2)
      .post(`/accounting/journals/${written.id}/approve`)
      .expect(404);
    const key = idem();
    const approved = (
      await as(tok.owner)
        .post(`/accounting/journals/${written.id}/approve`, {}, key)
        .expect(200)
    ).body;
    expect(approved).toMatchObject({
      status: "POSTED",
      actions: { approve: false, withdraw: false, reverse: true },
    });
    // The same approval sent again posts nothing more.
    await as(tok.owner)
      .post(`/accounting/journals/${written.id}/approve`, {}, key)
      .expect(200);
    expect(await prisma.journalEntry.count()).toBe(1);
    expect(await lines(approved.entryId)).toEqual([
      ["1020", "1000.00", "0.00"],
      ["3100", "0.00", "1000.00"],
    ]);
    const entry = (
      await as(tok.accountant)
        .get(`/accounting/entries/${approved.entryId}`)
        .expect(200)
    ).body;
    expect(entry).toMatchObject({
      sourceType: "MANUAL_JOURNAL",
      day: today,
      total: "1000.00",
      link: { kind: "journals" },
    });
    await as(tok.manager2)
      .get(`/accounting/entries/${approved.entryId}`)
      .expect(404);
  });

  it("refuses a journal that would leave the books wrong", async () => {
    const before = await prisma.manualJournal.count();
    const refuse = (over: Record<string, unknown>) =>
      as(tok.owner).post("/accounting/journals", journal(over)).expect(400);
    await refuse({
      lines: [
        { accountCode: "1020", debit: "10.00" },
        { accountCode: "3100", credit: "9.00" },
      ],
    });
    await refuse({
      lines: [
        { accountCode: "1100", debit: "10.00" },
        { accountCode: "3100", credit: "10.00" },
      ],
    });
    await refuse({ entryDate: addDays(today, 1) });
    await refuse({ entryDate: addDays(today, -60) });
    await refuse({ memo: "x" });
    expect(await prisma.manualJournal.count()).toBe(before);
  });

  it("asks for a second person when the branch does, and lets the writer withdraw", async () => {
    await as(tok.owner)
      .put("/accounting/settings", {
        branchId: ids.b1,
        secondPersonRequired: true,
      })
      .expect(200);
    const own = (
      await as(tok.owner).post("/accounting/journals", journal()).expect(201)
    ).body;
    expect(own.status).toBe("PENDING");
    await as(tok.owner)
      .post(`/accounting/journals/${own.id}/approve`)
      .expect(403);
    await as(tok.owner)
      .post(`/accounting/journals/${own.id}/reject`, { note: "mine" })
      .expect(403);
    expect(
      (
        await as(tok.owner)
          .post(`/accounting/journals/${own.id}/withdraw`)
          .expect(200)
      ).body.status,
    ).toBe("CANCELLED");

    const other = (
      await as(tok.accountant)
        .post("/accounting/journals", journal({ memo: "Not ours" }))
        .expect(201)
    ).body;
    await as(tok.owner)
      .post(`/accounting/journals/${other.id}/reject`, {})
      .expect(400);
    expect(
      (
        await as(tok.owner)
          .post(`/accounting/journals/${other.id}/reject`, {
            note: "wrong branch",
          })
          .expect(200)
      ).body,
    ).toMatchObject({ status: "REJECTED", decisionNote: "wrong branch" });
    await as(tok.owner)
      .put("/accounting/settings", {
        branchId: ids.b1,
        secondPersonRequired: false,
      })
      .expect(200);
    expect(await prisma.journalEntry.count()).toBe(1);
  });

  it("takes a posted journal back with the opposite entry, once", async () => {
    const posted = (
      await as(tok.owner)
        .post("/accounting/journals", journal({ memo: "Typed twice" }))
        .expect(201)
    ).body;
    expect(posted.status).toBe("POSTED");
    await as(tok.accountant)
      .post(`/accounting/journals/${posted.id}/reverse`, { reason: "twice" })
      .expect(403);
    const reversed = (
      await as(tok.owner)
        .post(`/accounting/journals/${posted.id}/reverse`, { reason: "twice" })
        .expect(200)
    ).body;
    expect(reversed).toMatchObject({
      status: "REVERSED",
      reversalReason: "twice",
    });
    expect(await lines(reversed.reversalEntryId)).toEqual([
      ["1020", "0.00", "1000.00"],
      ["3100", "1000.00", "0.00"],
    ]);
    await as(tok.owner)
      .post(`/accounting/journals/${posted.id}/reverse`, { reason: "again" })
      .expect(409);
  });

  it("takes the opening balances once, and sends the difference to their own account", async () => {
    const opening = {
      branchId: ids.b1,
      kind: "OPENING",
      entryDate: firstDay(lastMonth),
      memo: "Opening balances",
      lines: [
        { accountCode: "1500", debit: "5000.00" },
        { accountCode: "2300", credit: "2000.00" },
      ],
    };
    const posted = (
      await as(tok.owner).post("/accounting/journals", opening).expect(201)
    ).body;
    expect(posted).toMatchObject({
      kind: "OPENING",
      status: "POSTED",
      total: "5000.00",
    });
    expect(await lines(posted.entryId)).toEqual([
      ["1500", "5000.00", "0.00"],
      ["2300", "0.00", "2000.00"],
      ["3000", "0.00", "3000.00"],
    ]);
    await as(tok.owner).post("/accounting/journals", opening).expect(409);
  });

  it("records other income at once, with cash in the open drawer", async () => {
    await as(tok.owner)
      .post("/accounting/income", income({ reference: undefined }))
      .expect(400);
    await as(tok.owner)
      .post("/accounting/income", income({ accountCode: "4000" }))
      .expect(400);
    const bank = (
      await as(tok.owner).post("/accounting/income", income()).expect(201)
    ).body;
    expect(bank).toMatchObject({
      incomeNo: "AC1-INC-000001",
      status: "POSTED",
      amount: "250.00",
      account: { code: "4300" },
      actions: { reverse: true },
    });
    expect(await lines(bank.entryId)).toEqual([
      ["1020", "250.00", "0.00"],
      ["4300", "0.00", "250.00"],
    ]);

    const cash = income({
      method: "CASH",
      reference: undefined,
      amount: "100.00",
      accountCode: "4390",
    });
    await as(tok.owner).post("/accounting/income", cash).expect(409);
    const session = (
      await as(tok.owner)
        .post("/cash-sessions/open", {
          branchId: ids.b1,
          openingFloat: "500.00",
        })
        .expect(201)
    ).body.id as string;
    const first = (
      await as(tok.owner).post("/accounting/income", cash).expect(201)
    ).body;
    await as(tok.owner).post("/accounting/income", cash).expect(201);
    await as(tok.owner)
      .post(`/accounting/income/${first.id}/reverse`, { reason: "typed twice" })
      .expect(200);
    await as(tok.owner)
      .post(`/accounting/income/${first.id}/reverse`, { reason: "typed twice" })
      .expect(409);

    const list = (
      await as(tok.accountant)
        .get(`/accounting/income?branchId=${ids.b1}`)
        .expect(200)
    ).body;
    expect(list.total).toBe(3);
    expect(
      (list.totals as { code: string; amount: string; count: number }[]).map(
        (t) => [t.code, t.amount, t.count],
      ),
    ).toEqual([
      ["4300", "250.00", 1],
      ["4390", "100.00", 1],
    ]);
    expect(
      (
        await as(tok.owner)
          .post(`/cash-sessions/${session}/close`, { countedCash: "600.00" })
          .expect(200)
      ).body,
    ).toMatchObject({ expectedCash: "600.00" });
  });

  it("asks for what the screen settings make required", async () => {
    const layout = {
      fields: { payer: "REQUIRED" },
    };
    await as(tok.owner).put("/screen-layouts/accounting", layout).expect(200);
    await as(tok.owner).post("/accounting/income", income()).expect(400);
    await as(tok.owner)
      .put("/screen-layouts/accounting", { fields: { payer: "OPTIONAL" } })
      .expect(200);
  });

  it("gives statements that balance and agree with each other", async () => {
    const range = `branchId=${ids.b1}&from=${firstDay(thisMonth)}&to=${today}`;
    const read = async (path: string) =>
      (await as(tok.accountant).get(`/accounting/${path}`).expect(200)).body;

    const trial = (await read(`statements/trial-balance?${range}`))
      .currencies[0];
    expect(trial.balanced).toBe(true);
    expect(trial.totals.closingDebit).toBe(trial.totals.closingCredit);
    const row = (code: string) =>
      (trial.rows as { code: string }[]).find((r) => r.code === code);
    expect(row("1500")).toMatchObject({
      openingDebit: "5000.00",
      debit: "0.00",
      closingDebit: "5000.00",
    });
    expect(row("1020")).toMatchObject({
      debit: "2250.00",
      credit: "1000.00",
      closingDebit: "1250.00",
    });

    const result = (await read(`statements/income?${range}`)).currencies[0];
    expect(result.totals).toEqual({
      revenue: "350.00",
      expenses: "0.00",
      net: "350.00",
    });

    const sheet = (
      await read(`statements/balance-sheet?branchId=${ids.b1}&asOf=${today}`)
    ).currencies[0];
    expect(sheet.balanced).toBe(true);
    expect(sheet.totals).toEqual({
      assets: "6350.00",
      liabilities: "2000.00",
      equity: "4350.00",
    });

    const flow = (await read(`statements/cash-flow?${range}`)).currencies[0];
    expect(flow).toMatchObject({
      opening: "0.00",
      totals: {
        operating: "350.00",
        investing: "0.00",
        financing: "1000.00",
        net: "1350.00",
      },
      closing: "1350.00",
    });

    const ledger = await read(`ledger?${range}&account=1020`);
    expect(ledger).toMatchObject({
      opening: "0.00",
      closing: "1250.00",
      total: 4,
    });
    expect(ledger.items.at(-1).balance).toBe("1250.00");

    const overview = await read(`overview?branchId=${ids.b1}`);
    expect(overview).toMatchObject({
      month: thisMonth,
      journalsWaiting: 0,
      monthToClose: lastMonth,
    });
    expect(overview.currencies[0]).toMatchObject({
      month: { revenue: "350.00", net: "350.00" },
      cashTotal: "1350.00",
      payables: "2000.00",
    });

    const entries = await read(
      `entries?branchId=${ids.b1}&source=OTHER_INCOME`,
    );
    expect(entries.total).toBe(3);
    expect(
      (await read(`entries?branchId=${ids.b1}&q=AC1-INC-000001`)).total,
    ).toBe(1);
  });

  it("closes a finished month, refuses entries dated in it, and never stops today's work", async () => {
    await as(tok.accountant)
      .post("/accounting/months/close", { branchId: ids.b1, month: lastMonth })
      .expect(403);
    await as(tok.owner)
      .post("/accounting/months/close", { branchId: ids.b1, month: thisMonth })
      .expect(409);
    const closed = (
      await as(tok.owner)
        .post("/accounting/months/close", {
          branchId: ids.b1,
          month: lastMonth,
        })
        .expect(200)
    ).body;
    const month = (body: { months: { month: string }[] }) =>
      body.months.find((m) => m.month === lastMonth);
    expect(month(closed)).toMatchObject({
      state: "CLOSED",
      automatic: false,
      actions: { close: false, reopen: true },
    });

    await as(tok.owner)
      .post("/accounting/journals", journal({ entryDate: lastDay(lastMonth) }))
      .expect(409);
    await as(tok.owner).post("/accounting/income", income()).expect(201);

    await as(tok.owner)
      .post("/accounting/months/reopen", {
        branchId: ids.b1,
        month: lastMonth,
        reason: "x",
      })
      .expect(400);
    const opened = (
      await as(tok.owner)
        .post("/accounting/months/reopen", {
          branchId: ids.b1,
          month: lastMonth,
          reason: "A bill came late",
        })
        .expect(200)
    ).body;
    expect(month(opened)).toMatchObject({
      state: "OPEN",
      reopenReason: "A bill came late",
      actions: { close: true, reopen: false },
    });
    await as(tok.owner)
      .post("/accounting/months/reopen", {
        branchId: ids.b1,
        month: lastMonth,
        reason: "Twice",
      })
      .expect(409);
  });

  it("closes months by itself when the branch asks, and leaves one a person opened again", async () => {
    const months = app.get(MonthsService);
    const later = new Date(
      toDbDate(firstDay(thisMonth)).getTime() + 20 * 86_400_000,
    );
    await as(tok.owner)
      .put("/accounting/settings", {
        branchId: ids.b1,
        autoCloseMonth: true,
        closeAfterDays: 3,
      })
      .expect(200);
    // Last month was opened again with a reason, so it waits for a person.
    expect(await months.closeDue(later)).toBe(0);

    // The other branch has nothing closed yet.
    await as(tok.owner)
      .post("/accounting/journals", {
        branchId: ids.b2,
        kind: "OPENING",
        entryDate: firstDay(lastMonth),
        memo: "Opening balances",
        lines: [{ accountCode: "1500", debit: "700.00" }],
      })
      .expect(201);
    expect(await months.closeDue(later)).toBe(0);
    await as(tok.owner)
      .put("/accounting/settings", {
        branchId: ids.b2,
        autoCloseMonth: true,
        closeAfterDays: 3,
      })
      .expect(200);
    expect(await months.closeDue(later)).toBe(1);
    expect(await months.closeDue(later)).toBe(0);
    const period = await prisma.financialPeriod.findFirstOrThrow({
      where: { branchId: ids.b2 },
    });
    expect(period).toMatchObject({
      status: "CLOSED",
      isAutomated: true,
      closedById: null,
    });
  });

  it("keeps the list of accounts safe to change", async () => {
    const created = (
      await as(tok.owner)
        .post("/accounting/accounts", {
          code: "4395",
          nameAr: "بيع خردة",
          nameEn: "Scrap sold",
          type: "REVENUE",
        })
        .expect(201)
    ).body;
    expect(created).toMatchObject({
      code: "4395",
      parentCode: "4",
      isSystem: false,
      isActive: true,
      balances: [],
    });
    await as(tok.owner)
      .post("/accounting/accounts", {
        code: "4395",
        nameAr: "مكرر",
        type: "REVENUE",
      })
      .expect(409);
    await as(tok.owner)
      .post("/accounting/income", income({ accountCode: "4395" }))
      .expect(201);

    // The app posts to the drawer's account by itself: its name changes, and nothing else.
    await as(tok.owner)
      .patch("/accounting/accounts/1000", { isActive: false })
      .expect(400);
    const before = await prisma.ledgerAccount.findUniqueOrThrow({
      where: { code: "1000" },
    });
    await as(tok.owner)
      .patch("/accounting/accounts/1000", { nameAr: "درج النقد" })
      .expect(200);
    await prisma.ledgerAccount.update({
      where: { code: "1000" },
      data: { nameAr: before.nameAr },
    });
    // FIN-PAGES-01: assets are posted to this one, so it stays on too.
    await as(tok.owner)
      .patch("/accounting/accounts/1500", { isActive: false })
      .expect(400);
    // What the owner paid in still stands in this one.
    await as(tok.owner)
      .patch("/accounting/accounts/3100", { isActive: false })
      .expect(409);

    const list = (
      await as(tok.accountant)
        .get(`/accounting/accounts?branchId=${ids.b1}`)
        .expect(200)
    ).body as { code: string; balances: { amount: string }[] }[];
    expect(list.find((a) => a.code === "1500")?.balances[0]?.amount).toBe(
      "5000.00",
    );
  });
});
