import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import {
  addMonths,
  firstDay,
  lastDay,
} from "../src/accounting/accounting.rules";
import { addDays, fromDbDate, toDbDate, todayIn } from "../src/common/dates";
import type { PrismaService } from "../src/prisma/prisma.service";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// FIN-PAGES-01: the bank is matched with the books, an expense becomes an asset that loses value month by month, a budget warns
// and stops nothing, and the printed invoice changes its look and never its figures.
describe("finance pages (e2e)", () => {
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
    del: (url: string) =>
      http().delete(url).set("Authorization", `Bearer ${token}`),
    post: (url: string, body: object = {}, key = idem()) =>
      http()
        .post(url)
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", key)
        .send(body),
  });
  const lines = async (entryId: string) =>
    (
      await prisma.journalLine.findMany({
        where: { entryId },
        orderBy: { accountCode: "asc" },
      })
    ).map((l) => [l.accountCode, l.debit.toFixed(2), l.credit.toFixed(2)]);
  const dayOf = async (entryId: string) =>
    todayIn(
      "Africa/Khartoum",
      (await prisma.journalEntry.findUniqueOrThrow({ where: { id: entryId } }))
        .postedAt,
    );
  const bell = async (kind: string) =>
    (
      (await as(tok.owner).get("/notifications").expect(200)).body
        .items as Array<{ kind: string }>
    ).find((item) => item.kind === kind);
  const income = async (amount: string, reference: string) =>
    (
      await as(tok.owner)
        .post("/accounting/income", {
          branchId: ids.b1,
          accountCode: "4300",
          amount,
          method: "BANK_TRANSFER",
          reference,
          receivedOn: today,
        })
        .expect(201)
    ).body as { id: string; entryId: string };
  const expense = async (amount: string) =>
    (
      await as(tok.owner)
        .post("/expenses", {
          branchId: ids.b1,
          categoryId: ids.other,
          amount,
          method: "BANK_TRANSFER",
          reference: "TR-50",
          spentOn: today,
        })
        .expect(201)
    ).body as { id: string; expenseNo: string };

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (
      await staffWithToken(app, prisma, "+249900009801", [{ role: "OWNER" }])
    ).token;
    for (const [key, code] of [
      ["b1", "FP1"],
      ["b2", "FP2"],
    ])
      ids[key] = (
        await as(tok.owner)
          .post("/branches", { code, name: `Finance ${code}` })
          .expect(201)
      ).body.id;
    tok.accountant = (
      await staffWithToken(app, prisma, "+249900009802", [
        { role: "ACCOUNTANT", branchId: ids.b1 },
      ])
    ).token;
    ids.other = (
      await as(tok.owner)
        .post("/expenses/categories", { nameAr: "أخرى", accountCode: "5290" })
        .expect(201)
    ).body.id;
    const branch = await prisma.branch.findUniqueOrThrow({
      where: { id: ids.b1 },
    });
    today = todayIn(branch.timezone);
    thisMonth = today.slice(0, 7);
    lastMonth = addMonths(thisMonth, -1);
  });

  afterAll(async () => {
    await app.close();
  });

  it("is the owner's alone until a role is given it", async () => {
    for (const url of [
      `/bank/options?branchId=${ids.b1}`,
      `/assets?branchId=${ids.b1}`,
      `/budgets?branchId=${ids.b1}&month=${thisMonth}`,
      `/finance-settings?branchId=${ids.b1}`,
    ]) {
      await as(tok.accountant).get(url).expect(403);
      await as(tok.owner).get(url).expect(200);
    }
    await as(tok.owner)
      .put("/roles/ACCOUNTANT/permissions", {
        branchId: ids.b1,
        changes: ["bank.read", "asset.read", "budget.read"].map(
          (permission) => ({ permission, granted: true }),
        ),
        reason: "Finance pages test",
      })
      .expect(200);
    const options = (
      await as(tok.accountant)
        .get(`/bank/options?branchId=${ids.b1}`)
        .expect(200)
    ).body;
    expect(options.can).toEqual({ reconcile: false });
    // The drawer is counted, not matched.
    expect(options.accounts.map((a: { code: string }) => a.code)).toEqual(
      expect.arrayContaining(["1010", "1020", "1030"]),
    );
    expect(options.accounts.map((a: { code: string }) => a.code)).not.toContain(
      "1000",
    );
    await as(tok.accountant)
      .get(`/bank/options?branchId=${ids.b2}`)
      .expect(403);
    await as(tok.accountant)
      .post("/assets/depreciation", {
        branchId: ids.b1,
        month: lastMonth,
        total: "1.00",
      })
      .expect(403);
  });

  // ---------- The bank ----------

  it("opens one statement of an account at a time, and keeps its lines inside its days", async () => {
    await income("250.00", "TR-9");
    ids.late = (await income("100.00", "TR-10")).entryId;
    const statement = {
      branchId: ids.b1,
      accountCode: "1020",
      startsOn: today,
      endsOn: today,
      openingBalance: "0.00",
      closingBalance: "347.00",
    };
    await as(tok.owner)
      .post("/bank/statements", { ...statement, accountCode: "1000" })
      .expect(400);
    await as(tok.owner)
      .post("/bank/statements", { ...statement, endsOn: addDays(today, 1) })
      .expect(400);
    const opened = (
      await as(tok.owner).post("/bank/statements", statement).expect(201)
    ).body;
    ids.statement = opened.id;
    expect(opened).toMatchObject({
      status: "OPEN",
      figures: {
        missing: "347.00",
        outstandingTotal: "350.00",
        bookBalance: "350.00",
      },
      actions: { close: false, remove: true },
    });
    await as(tok.owner).post("/bank/statements", statement).expect(409);

    await as(tok.owner)
      .post(`/bank/statements/${ids.statement}/lines`, {
        lines: [{ bookedOn: addDays(today, -1), amount: "5.00" }],
      })
      .expect(400);
    const filled = (
      await as(tok.owner)
        .post(`/bank/statements/${ids.statement}/lines`, {
          lines: [
            { bookedOn: today, amount: "250.00", reference: "tr 9" },
            { bookedOn: today, amount: "97.00", description: "Transfer" },
          ],
        })
        .expect(201)
    ).body;
    expect(filled.figures).toMatchObject({
      missing: "0.00",
      unmatchedLines: 2,
    });
    ids.second = filled.lines[1].id;
  });

  it("ties what is certain by itself, and posts only what the bank kept", async () => {
    const auto = (
      await as(tok.owner)
        .post(`/bank/statements/${ids.statement}/auto-match`)
        .expect(200)
    ).body;
    expect(auto.justMatched).toBe(1);
    expect(auto.lines[0]).toMatchObject({ matched: true });
    const [waiting] = auto.outstanding;
    expect(waiting).toMatchObject({ amount: "100.00", reference: "TR-10" });

    await as(tok.owner)
      .post(`/bank/statements/${ids.statement}/close`)
      .expect(409);
    const url = `/bank/statements/${ids.statement}/lines/${ids.second}`;
    await as(tok.owner)
      .post(`${url}/match`, { entries: [waiting.id] })
      .expect(400);
    const tied = (
      await as(tok.owner)
        .post(`${url}/match`, { entries: [waiting.id], charge: true })
        .expect(200)
    ).body;
    const { charge, entries } = tied.lines[1];
    expect(charge.amount).toBe("3.00");
    expect(entries).toHaveLength(1);
    expect(await lines(charge.entryId)).toEqual([
      ["1020", "0.00", "3.00"],
      ["5300", "3.00", "0.00"],
    ]);
    expect(tied.figures).toMatchObject({
      unmatchedLines: 0,
      outstandingTotal: "0.00",
      bookBalance: "347.00",
      difference: "0.00",
    });

    // Untied, the charge is taken back and asks for nothing; the entry waits again.
    const untied = (await as(tok.owner).post(`${url}/unmatch`).expect(200))
      .body;
    expect(untied.outstanding.map((one: { id: string }) => one.id)).toEqual([
      waiting.id,
    ]);
    expect(untied.offsets).toEqual([]);
    expect(untied.figures.bookBalance).toBe("350.00");
    await as(tok.owner)
      .post(`${url}/match`, { entries: [waiting.id], charge: true })
      .expect(200);
  });

  it("ties entries that cancel each other, closes, and opens again only the latest", async () => {
    const wrong = await income("40.00", "TR-11");
    await as(tok.owner)
      .post(`/accounting/income/${wrong.id}/reverse`, { reason: "typed twice" })
      .expect(200);
    const url = `/bank/statements/${ids.statement}`;
    const before = (await as(tok.owner).get(url).expect(200)).body;
    const pair = before.outstanding.map((one: { id: string }) => one.id);
    expect(pair).toHaveLength(2);
    const offset = (
      await as(tok.owner).post(`${url}/offsets`, { entries: pair }).expect(200)
    ).body;
    expect(offset.outstanding).toEqual([]);
    expect(offset.offsets).toHaveLength(1);

    const closed = (await as(tok.owner).post(`${url}/close`).expect(200)).body;
    expect(closed).toMatchObject({ status: "CLOSED", difference: "0.00" });
    await as(tok.owner)
      .post(`${url}/lines`, { lines: [{ bookedOn: today, amount: "1.00" }] })
      .expect(409);
    // The next one starts after it.
    await as(tok.owner)
      .post("/bank/statements", {
        branchId: ids.b1,
        accountCode: "1020",
        startsOn: today,
        endsOn: today,
        openingBalance: "347.00",
        closingBalance: "347.00",
      })
      .expect(409);
    await as(tok.owner)
      .post(`${url}/reopen`, { reason: "one more line" })
      .expect(200);
    await as(tok.owner).post(`${url}/close`).expect(200);
  });

  it("closes with a difference only when somebody writes why", async () => {
    const { body } = await as(tok.owner)
      .post("/bank/statements", {
        branchId: ids.b2,
        accountCode: "1020",
        startsOn: today,
        endsOn: today,
        openingBalance: "10.00",
        closingBalance: "10.00",
      })
      .expect(201);
    expect(body.figures.difference).toBe("10.00");
    await as(tok.owner).post(`/bank/statements/${body.id}/close`).expect(400);
    const closed = (
      await as(tok.owner)
        .post(`/bank/statements/${body.id}/close`, { note: "older money" })
        .expect(200)
    ).body;
    expect(closed).toMatchObject({
      difference: "10.00",
      closeNote: "older money",
    });
  });

  // ---------- Assets ----------

  it("makes an asset of an expense, and keeps the two together", async () => {
    await as(tok.owner)
      .put("/finance-settings", { branchId: ids.b1, assetMinCost: "100.00" })
      .expect(200);
    ids.kind = (
      await as(tok.owner)
        .post("/finance-settings/asset-categories", {
          nameAr: "أجهزة رياضية",
          lifeMonths: 10,
        })
        .expect(201)
    ).body.id;
    const paid = await expense("1200.00");
    ids.expense = paid.id;
    const asset = (over: object = {}) => ({
      branchId: ids.b1,
      source: "EXPENSE",
      expenseId: paid.id,
      name: "Treadmill",
      categoryId: ids.kind,
      cost: "1000.00",
      acquiredOn: today,
      ...over,
    });
    await as(tok.owner)
      .post("/assets", asset({ cost: "1300.00" }))
      .expect(400);
    await as(tok.owner)
      .post("/assets", asset({ cost: "50.00" }))
      .expect(400);
    await as(tok.owner)
      .post("/assets", asset({ expenseId: undefined }))
      .expect(400);
    const added = (await as(tok.owner).post("/assets", asset()).expect(201))
      .body;
    ids.treadmill = added.id;
    expect(added).toMatchObject({
      assetNo: "FP1-AST-000001",
      lifeMonths: 10,
      monthly: "100.00",
      bookValue: "1000.00",
      state: "IN_USE",
      depreciatesFrom: thisMonth,
    });
    expect(await lines(added.entryId)).toEqual([
      ["1500", "1000.00", "0.00"],
      ["5290", "0.00", "1000.00"],
    ]);
    const left = (
      await as(tok.owner).get(`/assets/expenses?branchId=${ids.b1}`).expect(200)
    ).body;
    expect(left).toMatchObject([{ id: paid.id, left: "200.00" }]);
    await as(tok.owner)
      .post(`/expenses/${paid.id}/reverse`, { reason: "wrong" })
      .expect(409);
  });

  it("brings in what the club owned before, with what it had lost", async () => {
    const acquiredOn = firstDay(addMonths(thisMonth, -4));
    const bike = (
      await as(tok.owner)
        .post("/assets", {
          branchId: ids.b1,
          source: "OWNED",
          name: "Bike",
          categoryId: ids.kind,
          cost: "600.00",
          openingDepreciation: "200.00",
          lifeMonths: 12,
          acquiredOn,
        })
        .expect(201)
    ).body;
    ids.bike = bike.id;
    expect(bike).toMatchObject({ accumulated: "200.00", bookValue: "400.00" });
    expect(await lines(bike.entryId)).toEqual([
      ["1500", "600.00", "0.00"],
      ["1590", "0.00", "200.00"],
      ["3000", "0.00", "400.00"],
    ]);
    const list = (
      await as(tok.accountant).get(`/assets?branchId=${ids.b1}`).expect(200)
    ).body;
    expect(list).toMatchObject({
      total: 2,
      totals: [{ count: 2, cost: "1600.00", bookValue: "1400.00" }],
      withoutLife: 0,
    });
    expect(list.items[0].actions).toMatchObject({
      edit: false,
      dispose: false,
    });
  });

  it("posts a month that has ended, once somebody read it", async () => {
    const url = `/assets/depreciation?branchId=${ids.b1}`;
    expect((await as(tok.owner).get(url).expect(200)).body.next).toBeNull();
    // As if both had been written down a month ago.
    const start = toDbDate(firstDay(lastMonth));
    await prisma.fixedAsset.update({
      where: { id: ids.treadmill },
      data: { acquiredOn: start, inUseFrom: start, depreciatesFrom: start },
    });
    await prisma.fixedAsset.update({
      where: { id: ids.bike },
      data: { depreciatesFrom: start },
    });
    const { next } = (await as(tok.owner).get(url).expect(200)).body;
    // 1000 over 10 months, and 400 over the 9 that are left of 12.
    expect(next).toMatchObject({
      month: lastMonth,
      total: "144.44",
      waiting: 1,
      lines: [{ amount: "100.00" }, { amount: "44.44" }],
    });
    expect(await bell("accounting.depreciation_due")).toMatchObject({
      branchId: ids.b1,
      month: lastMonth,
      count: 1,
    });

    const body = { branchId: ids.b1, month: lastMonth, total: "144.45" };
    await as(tok.owner).post("/assets/depreciation", body).expect(409);
    const posted = (
      await as(tok.owner)
        .post("/assets/depreciation", { ...body, total: "144.44" })
        .expect(200)
    ).body;
    expect(posted.next).toBeNull();
    ids.run = posted.runs[0].id;
    expect(posted.runs[0]).toMatchObject({
      month: lastMonth,
      total: "144.44",
      assets: 2,
      actions: { reverse: true },
    });
    expect(await lines(posted.runs[0].entryId)).toEqual([
      ["1590", "0.00", "144.44"],
      ["5310", "144.44", "0.00"],
    ]);
    expect(await dayOf(posted.runs[0].entryId)).toBe(lastDay(lastMonth));
    await as(tok.owner)
      .post(`/assets/${ids.treadmill}/remove`, { reason: "mistake" })
      .expect(409);
  });

  it("sells an asset into the drawer with its profit, and takes it back", async () => {
    const sale = {
      kind: "SOLD",
      disposedOn: today,
      amount: "950.00",
      method: "CASH",
      reason: "Replaced",
    };
    const url = `/assets/${ids.treadmill}`;
    await as(tok.owner).post(`${url}/dispose`, sale).expect(409);
    const session = (
      await as(tok.owner)
        .post("/cash-sessions/open", {
          branchId: ids.b1,
          openingFloat: "50.00",
        })
        .expect(201)
    ).body.id as string;
    const sold = (await as(tok.owner).post(`${url}/dispose`, sale).expect(200))
      .body;
    expect(sold).toMatchObject({
      state: "DISPOSED",
      disposal: { amount: "950.00", gain: "50.00" },
    });
    expect(await lines(sold.disposal.entryId)).toEqual([
      ["1000", "950.00", "0.00"],
      ["1500", "0.00", "1000.00"],
      ["1590", "100.00", "0.00"],
      ["4320", "0.00", "50.00"],
    ]);
    // Its month stays while it is sold.
    await as(tok.owner)
      .post(`/assets/depreciation/${ids.run}/reverse`, { reason: "recount" })
      .expect(409);
    expect(
      (
        await as(tok.owner)
          .post(`/cash-sessions/${session}/close`, { countedCash: "1000.00" })
          .expect(200)
      ).body,
    ).toMatchObject({ expectedCash: "1000.00", difference: "0.00" });

    await as(tok.owner)
      .post(`${url}/disposal/reverse`, { reason: "buyer left" })
      .expect(409);
    const second = (
      await as(tok.owner)
        .post("/cash-sessions/open", {
          branchId: ids.b1,
          openingFloat: "1000.00",
        })
        .expect(201)
    ).body.id as string;
    const back = (
      await as(tok.owner)
        .post(`${url}/disposal/reverse`, { reason: "buyer left" })
        .expect(200)
    ).body;
    expect(back).toMatchObject({ state: "IN_USE", bookValue: "900.00" });
    expect(
      (
        await as(tok.owner)
          .post(`/cash-sessions/${second}/close`, { countedCash: "50.00" })
          .expect(200)
      ).body,
    ).toMatchObject({ expectedCash: "50.00" });

    const reopened = (
      await as(tok.owner)
        .post(`/assets/depreciation/${ids.run}/reverse`, { reason: "recount" })
        .expect(200)
    ).body;
    expect(reopened.next).toMatchObject({ month: lastMonth, total: "144.44" });
    expect(reopened.runs[0].status).toBe("REVERSED");
  });

  it("keeps maintenance, reminds of the next one, and writes off with a loss", async () => {
    const url = `/assets/${ids.bike}`;
    const open = (
      await as(tok.owner)
        .post(`${url}/maintenance`, {
          startsOn: addDays(today, -10),
          note: "Belt",
        })
        .expect(201)
    ).body;
    expect(open.state).toBe("MAINTENANCE");
    const writeOff = {
      kind: "SCRAPPED",
      disposedOn: today,
      reason: "Cannot be repaired",
    };
    await as(tok.owner).post(`${url}/dispose`, writeOff).expect(409);
    const ended = (
      await as(tok.owner)
        .patch(`${url}/maintenance/${open.maintenance[0].id}`, {
          endedOn: addDays(today, -9),
          nextOn: today,
        })
        .expect(200)
    ).body;
    expect(ended).toMatchObject({ state: "IN_USE", maintenanceDue: today });
    expect(await bell("accounting.maintenance_due")).toMatchObject({
      count: 1,
    });

    const gone = (
      await as(tok.owner).post(`${url}/dispose`, writeOff).expect(200)
    ).body;
    expect(gone.disposal.gain).toBe("-400.00");
    expect(await lines(gone.disposal.entryId)).toEqual([
      ["1500", "0.00", "600.00"],
      ["1590", "200.00", "0.00"],
      ["5320", "400.00", "0.00"],
    ]);
    // A mistake with no month of it left posted is removed, and the expense is free again.
    await as(tok.owner)
      .post(`/assets/${ids.treadmill}/remove`, { reason: "mistake" })
      .expect(200);
    await as(tok.owner)
      .post(`/expenses/${ids.expense}/reverse`, { reason: "wrong" })
      .expect(200);
    expect(
      (await as(tok.owner).get(`/assets?branchId=${ids.b1}`).expect(200)).body
        .total,
    ).toBe(1);
  });

  // ---------- Budgets ----------

  it("warns when a budget is nearly or fully spent, and stops nothing", async () => {
    await as(tok.owner)
      .put("/budgets", {
        branchId: ids.b1,
        month: thisMonth,
        items: [{ categoryId: ids.other, amount: "500.00" }],
      })
      .expect(200);
    await expense("420.00");
    const url = `/budgets?branchId=${ids.b1}&month=${thisMonth}`;
    const near = (await as(tok.accountant).get(url).expect(200)).body;
    expect(near.can).toEqual({ manage: false });
    // Without a month: the running one.
    expect(
      (
        await as(tok.accountant)
          .get(`/budgets?branchId=${ids.b1}`)
          .expect(200)
      ).body.month,
    ).toBe(thisMonth);
    expect(
      near.rows.find(
        (row: { category: { id: string } }) => row.category.id === ids.other,
      ),
    ).toMatchObject({
      spent: "420.00",
      left: "80.00",
      usedPercent: 84,
      state: "NEAR",
    });
    await expense("100.00");
    expect(
      (await as(tok.owner).get(url).expect(200)).body.totals,
    ).toMatchObject({ spent: "520.00", left: "-20.00", state: "OVER" });
    expect(await bell("accounting.budget_reached")).toMatchObject({
      count: 1,
      outCount: 1,
    });

    const nextMonth = addMonths(thisMonth, 1);
    const copied = (
      await as(tok.owner)
        .post("/budgets/copy", {
          branchId: ids.b1,
          month: thisMonth,
          to: [nextMonth],
        })
        .expect(200)
    ).body;
    expect(copied).toMatchObject({
      month: nextMonth,
      totals: { budget: "500.00", spent: "0.00", previousSpent: "520.00" },
    });
    // Zero takes it away.
    await as(tok.owner)
      .put("/budgets", {
        branchId: ids.b1,
        month: nextMonth,
        items: [{ categoryId: ids.other, amount: "0" }],
      })
      .expect(200);
    const rows = await prisma.expenseBudget.findMany();
    expect(rows.map((row) => fromDbDate(row.month))).toEqual([
      firstDay(thisMonth),
    ]);
  });

  // ---------- The printed invoice ----------

  it("prints with the club's own details until the owner changes the look", async () => {
    const url = `/invoice-templates?branchId=${ids.b1}`;
    const ready = (await as(tok.accountant).get(url).expect(200)).body;
    expect(ready).toMatchObject({
      branch: { code: "FP1" },
      paper: "A4",
      language: "SCREEN",
      legalName: null,
      showLogo: true,
      showPayments: false,
    });
    const change = {
      branchId: ids.b1,
      paper: "RECEIPT",
      taxNumber: " 12-34 ",
      footer: "Thank you",
    };
    await as(tok.accountant).put("/invoice-templates", change).expect(403);
    await as(tok.owner)
      .put("/invoice-templates", { ...change, paper: "A3" })
      .expect(400);
    await as(tok.owner).put("/invoice-templates", change).expect(200);
    const cleared = (
      await as(tok.owner)
        .put("/invoice-templates", { branchId: ids.b1, footer: "" })
        .expect(200)
    ).body;
    expect(cleared).toMatchObject({
      paper: "RECEIPT",
      taxNumber: "12-34",
      footer: null,
    });
  });
});
