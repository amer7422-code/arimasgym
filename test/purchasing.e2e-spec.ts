import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { todayIn } from "../src/common/dates";
import type { PrismaService } from "../src/prisma/prisma.service";
import { createTestApp, idem, resetDatabase, staffWithToken } from "./helpers";

// INV-01: buying goods, paying for them through the expenses, what a sale earns, goods between branches and counting the
// shelves. Tests run in order and share state.
describe("inventory purchases and transfers (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let today = "";
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) =>
      http().get(url).set("Authorization", `Bearer ${token}`),
    put: (url: string, body: object = {}) =>
      http().put(url).set("Authorization", `Bearer ${token}`).set("Idempotency-Key", idem()).send(body),
    patch: (url: string, body: object = {}) =>
      http().patch(url).set("Authorization", `Bearer ${token}`).send(body),
    post: (url: string, body: object = {}, key = idem()) =>
      http()
        .post(url)
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", key)
        .send(body),
  });
  const stock = async (productId: string) => {
    const row = await prisma.productStock.findUniqueOrThrow({
      where: { productId },
    });
    return {
      quantity: row.quantity.toString(),
      cost: row.costPrice?.toString() ?? null,
    };
  };
  const transferSnapshot = async (transferId: string, productIds: string[]) => {
    const [transfer, lines, stocks, movements, audit, outbox] =
      await Promise.all([
        prisma.stockTransfer.findUniqueOrThrow({ where: { id: transferId } }),
        prisma.stockTransferLine.findMany({
          where: { transferId },
          orderBy: { lineNo: "asc" },
        }),
        prisma.productStock.findMany({
          where: { productId: { in: productIds } },
          orderBy: { productId: "asc" },
        }),
        prisma.stockMovement.findMany({
          where: { transferId },
          orderBy: { id: "asc" },
        }),
        prisma.auditLog.findMany({
          where: { entity: "stock_transfer", entityId: transferId },
          orderBy: { id: "asc" },
        }),
        prisma.outboxEvent.findMany({
          where: { aggregateId: transferId },
          orderBy: { id: "asc" },
        }),
      ]);
    return { transfer, lines, stocks, movements, audit, outbox };
  };
  const purchase = (lines: object[], over: object = {}) => ({
    branchId: ids.a,
    supplierId: ids.supplier,
    purchasedOn: today,
    lines,
    ...over,
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, "+249900009701", [{ role: "OWNER" }]);
    tok.owner = owner.token;
    ids.ownerUser = owner.userId;
    const branch = async (code: string, name: string) =>
      (await as(tok.owner).post("/branches", { code, name }).expect(201)).body
        .id as string;
    ids.a = await branch("BUY1", "Buying 1");
    ids.b = await branch("BUY2", "Buying 2");
    ids.c = await branch("BUY3", "Buying 3");
    const staff = async (
      phone: string,
      role: "BRANCH_MANAGER" | "ACCOUNTANT" | "RECEPTIONIST",
      branchId: string,
    ) => (await staffWithToken(app, prisma, phone, [{ role, branchId }])).token;
    tok.manager = await staff("+249900009702", "BRANCH_MANAGER", ids.a);
    tok.managerB = await staff("+249900009703", "BRANCH_MANAGER", ids.b);
    tok.managerC = await staff("+249900009704", "BRANCH_MANAGER", ids.c);
    tok.accountant = await staff("+249900009705", "ACCOUNTANT", ids.a);
    tok.reception = await staff("+249900009706", "RECEPTIONIST", ids.a);

    const units = (await as(tok.owner).get("/catalog/units").expect(200))
      .body as { id: string; code: string }[];
    const unit = (code: string) =>
      units.find((u) => u.code === code)?.id as string;
    ids.piece = unit("piece");
    ids.carton = unit("carton");
    const product = async (
      branchId: string,
      name: string,
      extra: object = {},
    ) =>
      (
        await as(tok.owner)
          .post("/catalog/products", {
            branchId,
            name,
            price: "200",
            baseUnitId: ids.piece,
            ...extra,
          })
          .expect(201)
      ).body.id as string;
    ids.water = await product(ids.a, "مياه", {
      unitOptions: [
        { unitId: ids.carton, factor: "12", forSale: false, forPurchase: true },
      ],
    });
    ids.bar = await product(ids.a, "بار بروتين");
    ids.waterB = await product(ids.b, "مياه");
    await as(tok.manager)
      .post(`/inventory/products/${ids.water}/opening`, { quantity: "4" })
      .expect(201);
    // The ready category comes with the migration; the reset above emptied it like every other table.
    await as(tok.owner)
      .post("/expenses/categories", {
        nameAr: "بضاعة للبيع",
        accountCode: "5270",
      })
      .expect(201);
    const row = await prisma.branch.findUniqueOrThrow({ where: { id: ids.a } });
    today = todayIn(row.timezone);
  });

  afterAll(async () => {
    await app.close();
  });

  it("keeps one supplier per name, and lets only who may manage them change them", async () => {
    await as(tok.reception).get("/suppliers").expect(403);
    await as(tok.reception).post("/suppliers", { name: "مورد" }).expect(403);
    ids.supplier = (
      await as(tok.manager)
        .post("/suppliers", { name: "شركة النيل", phone: "0912" })
        .expect(201)
    ).body.id;
    const supplierBeforeDeniedUpdate = await prisma.supplier.findUniqueOrThrow({
      where: { id: ids.supplier },
    });
    const supplierAuditBeforeDeniedUpdate = await prisma.auditLog.count({
      where: { entity: "supplier", entityId: ids.supplier },
    });
    await as(tok.reception)
      .patch(`/suppliers/${ids.supplier}`, { name: "Unauthorized rename", isActive: false })
      .expect(403);
    expect(await prisma.supplier.findUniqueOrThrow({ where: { id: ids.supplier } }))
      .toEqual(supplierBeforeDeniedUpdate);
    expect(await prisma.auditLog.count({
      where: { entity: "supplier", entityId: ids.supplier },
    })).toBe(supplierAuditBeforeDeniedUpdate);
    await as(tok.accountant)
      .post("/suppliers", { name: "شركة النيل" })
      .expect(409);
    const off = (
      await as(tok.manager)
        .post("/suppliers", { name: "مورد قديم" })
        .expect(201)
    ).body.id as string;
    await as(tok.manager)
      .patch(`/suppliers/${off}`, { isActive: false })
      .expect(200);
    await as(tok.manager)
      .post(
        "/purchases",
        purchase(
          [
            {
              productId: ids.water,
              unitId: ids.piece,
              quantity: "1",
              unitCost: "1",
            },
          ],
          { supplierId: off },
        ),
      )
      .expect(400);
  });

  it("refuses a purchase that says too little or belongs elsewhere", async () => {
    const line = {
      productId: ids.water,
      unitId: ids.piece,
      quantity: "1",
      unitCost: "50",
    };
    const post = (body: object, token = tok.manager) =>
      as(token).post("/purchases", body);
    await post(purchase([line], { supplierId: undefined })).expect(400);
    await post(purchase([line], { purchasedOn: "2999-01-01" })).expect(400);
    await post(purchase([line, line])).expect(400);
    await post(purchase([{ ...line, quantity: "0" }])).expect(400);
    await post(purchase([{ ...line, productId: ids.waterB }])).expect(400);
    await post(purchase([{ ...line, productId: ids.bar }])).expect(409);
    await post(purchase([line]), tok.managerB).expect(403);
    await post(purchase([line]), tok.reception).expect(403);
    expect(await prisma.purchase.count()).toBe(0);
    expect(await stock(ids.water)).toEqual({ quantity: "4", cost: null });
  });

  it("puts what was bought on the shelf and works out the average cost", async () => {
    const key = idem();
    const body = purchase([
      {
        productId: ids.water,
        unitId: ids.carton,
        quantity: "2",
        unitCost: "1200",
      },
      {
        productId: ids.bar,
        unitId: ids.piece,
        quantity: "10",
        unitCost: "60",
        openingQuantity: "0",
      },
    ]);
    const bought = (
      await as(tok.manager).post("/purchases", body, key).expect(201)
    ).body;
    ids.purchase = bought.id;
    expect(bought).toMatchObject({
      purchaseNo: "BUY1-PUR-000001",
      total: "3000.00",
      paid: "0.00",
      owed: "3000.00",
      status: "RECEIVED",
      supplier: { name: "شركة النيل" },
      actions: { pay: true, cancel: true },
    });
    expect(bought.lines[0]).toMatchObject({
      quantity: "2",
      baseQuantity: "24",
      lineTotal: "2400.00",
    });
    // The first known cost counts for the four already there.
    expect(await stock(ids.water)).toEqual({ quantity: "28", cost: "100" });
    expect(await stock(ids.bar)).toEqual({ quantity: "10", cost: "60" });
    // The same request again is the same purchase.
    expect((await as(tok.manager).post("/purchases", body, key)).body.id).toBe(
      ids.purchase,
    );
    expect((await stock(ids.water)).quantity).toBe("28");
    expect(await prisma.journalEntry.count()).toBe(0);

    await as(tok.accountant)
      .post(
        "/purchases",
        purchase([
          {
            productId: ids.water,
            unitId: ids.piece,
            quantity: "28",
            unitCost: "200",
          },
        ]),
      )
      .expect(201);
    expect(await stock(ids.water)).toEqual({ quantity: "56", cost: "150" });
  });

  it("shows costs and value only to who may see them", async () => {
    const url = `/inventory/stock?branchId=${ids.a}`;
    const seen = (await as(tok.manager).get(url).expect(200)).body;
    expect(seen.costs).toBe(true);
    expect(
      seen.rows.find((r: { productId: string }) => r.productId === ids.water),
    ).toMatchObject({ costPrice: "150.00", value: "8400.00" });
    expect(seen.totals).toEqual([
      expect.objectContaining({ value: "9000.00", withoutCost: 0 }),
    ]);
    const hidden = (await as(tok.reception).get(url).expect(200)).body;
    expect(hidden).toMatchObject({ costs: false, totals: null });
    expect(
      hidden.rows.every(
        (r: { costPrice: string | null }) => r.costPrice === null,
      ),
    ).toBe(true);
    await as(tok.reception)
      .get(`/inventory/profit?branchId=${ids.a}&from=${today}&to=${today}`)
      .expect(403);
    await as(tok.managerB).get(url).expect(403);
  });

  it("pays a supplier through the expenses, never more than is owed", async () => {
    const pay = (amount: string, over: object = {}, token = tok.manager) =>
      as(token).post(`/purchases/${ids.purchase}/payments`, {
        amount,
        method: "BANK_TRANSFER",
        reference: "TR-9",
        spentOn: today,
        ...over,
      });
    await pay("3000.01").expect(409);
    await pay("10", { method: "CASH", reference: undefined }).expect(201);
    // No limit is set yet, so the payment waits; what waits is no longer owed.
    let row = (
      await as(tok.manager).get(`/purchases/${ids.purchase}`).expect(200)
    ).body;
    expect(row).toMatchObject({
      paid: "0.00",
      waiting: "10.00",
      owed: "2990.00",
      actions: { pay: true, cancel: false },
    });
    const waiting = row.payments[0].id as string;
    await as(tok.manager).post(`/expenses/${waiting}/withdraw`).expect(200);

    await as(tok.owner)
      .put("/expenses/settings", { branchId: ids.a, approvalLimit: "5000" })
      .expect(200);
    row = (await pay("1000").expect(201)).body;
    expect(row).toMatchObject({ paid: "1000.00", owed: "2000.00" });
    const paid = row.payments.find(
      (e: { status: string }) => e.status === "APPROVED",
    );
    const expense = await prisma.expense.findUniqueOrThrow({
      where: { id: paid.id },
    });
    expect(expense).toMatchObject({
      purchaseId: ids.purchase,
      payee: "شركة النيل",
    });
    const lines = await prisma.journalLine.findMany({
      where: { entryId: expense.entryId as string },
      orderBy: { accountCode: "asc" },
    });
    expect(lines.map((l) => [l.accountCode, l.debit.toFixed(2)])).toEqual([
      ["1020", "0.00"],
      ["5270", "1000.00"],
    ]);
    const listed = (
      await as(tok.manager).get(`/expenses?branchId=${ids.a}`).expect(200)
    ).body.items as { id: string; purchase: { purchaseNo: string } | null }[];
    expect(listed.find((e) => e.id === paid.id)?.purchase?.purchaseNo).toBe(
      "BUY1-PUR-000001",
    );
    await pay("2000.01").expect(409);
    await as(tok.manager)
      .post(`/purchases/${ids.purchase}/cancel`, { reason: "mistake" })
      .expect(409);

    const balance = (await as(tok.manager).get("/suppliers").expect(200))
      .body as { id: string; balances: object[] }[];
    expect(balance.find((s) => s.id === ids.supplier)?.balances).toEqual([
      expect.objectContaining({
        purchases: 2,
        total: "8600.00",
        paid: "1000.00",
        owed: "7600.00",
      }),
    ]);
    // Another branch sees the name, not what this one owes.
    const other = (await as(tok.managerB).get("/suppliers").expect(200))
      .body as { id: string; balances: object[] }[];
    expect(other.find((s) => s.id === ids.supplier)?.balances).toEqual([]);
  });

  it("filters the purchases and adds up what the branch still owes", async () => {
    const list = async (q: string) =>
      (
        await as(tok.manager)
          .get(`/purchases?branchId=${ids.a}${q}`)
          .expect(200)
      ).body;
    expect(await list("")).toMatchObject({
      total: 2,
      owed: [{ amount: "7600.00", purchases: 2 }],
    });
    expect((await list("&q=000002")).total).toBe(1);
    expect((await list("&status=CANCELLED")).total).toBe(0);
    expect((await list("&owed=1")).total).toBe(2);
    await as(tok.managerB).get(`/purchases?branchId=${ids.a}`).expect(403);
    await as(tok.managerB).get(`/purchases/${ids.purchase}`).expect(404);
  });

  it("takes a cancelled purchase back off the shelf with its cost", async () => {
    const second = await prisma.purchase.findFirstOrThrow({
      where: { purchaseNo: "BUY1-PUR-000002" },
    });
    const beforeDeniedCancel = {
      purchase: await prisma.purchase.findUniqueOrThrow({ where: { id: second.id } }),
      lines: await prisma.purchaseLine.findMany({ where: { purchaseId: second.id }, orderBy: { lineNo: "asc" } }),
      stock: await prisma.productStock.findUniqueOrThrow({ where: { productId: ids.water } }),
      movements: await prisma.stockMovement.findMany({ where: { purchaseId: second.id }, orderBy: { id: "asc" } }),
      audit: await prisma.auditLog.findMany({ where: { entity: "purchase", entityId: second.id }, orderBy: { id: "asc" } }),
      expenses: await prisma.expense.findMany({ where: { purchaseId: second.id }, orderBy: { id: "asc" } }),
    };
    await as(tok.accountant)
      .post(`/purchases/${second.id}/cancel`, { reason: "returned" })
      .expect(403);
    await as(tok.managerB)
      .post(`/purchases/${second.id}/cancel`, { reason: "foreign branch" })
      .expect(404);
    const afterDeniedCancel = {
      purchase: await prisma.purchase.findUniqueOrThrow({ where: { id: second.id } }),
      lines: await prisma.purchaseLine.findMany({ where: { purchaseId: second.id }, orderBy: { lineNo: "asc" } }),
      stock: await prisma.productStock.findUniqueOrThrow({ where: { productId: ids.water } }),
      movements: await prisma.stockMovement.findMany({ where: { purchaseId: second.id }, orderBy: { id: "asc" } }),
      audit: await prisma.auditLog.findMany({ where: { entity: "purchase", entityId: second.id }, orderBy: { id: "asc" } }),
      expenses: await prisma.expense.findMany({ where: { purchaseId: second.id }, orderBy: { id: "asc" } }),
    };
    expect(afterDeniedCancel).toEqual(beforeDeniedCancel);

    const cancelled = (
      await as(tok.manager)
        .post(`/purchases/${second.id}/cancel`, { reason: "returned" })
        .expect(200)
    ).body;
    expect(cancelled).toMatchObject({
      status: "CANCELLED",
      cancelReason: "returned",
      actions: { pay: false, cancel: false },
    });
    expect(await stock(ids.water)).toEqual({ quantity: "28", cost: "100" });
    await as(tok.manager)
      .post(`/purchases/${second.id}/cancel`, { reason: "again" })
      .expect(409);
    await expect(
      prisma.purchase.delete({ where: { id: second.id } }),
    ).rejects.toThrow();
  });

  it("says what each product earned from the cost on the day it was sold", async () => {
    await as(tok.reception)
      .post("/cash-sessions/open", { branchId: ids.a, openingFloat: "0.00" })
      .expect(201);
    await as(tok.reception)
      .post("/pos/sales", {
        branchId: ids.a,
        method: "CASH",
        items: [{ productId: ids.water, quantity: "3" }],
      })
      .expect(201);
    // A later cost does not change what was already sold.
    await as(tok.manager)
      .put(`/inventory/products/${ids.water}/cost`, { costPrice: "110.5" })
      .expect(200);
    const report = (
      await as(tok.manager)
        .get(`/inventory/profit?branchId=${ids.a}&from=${today}&to=${today}`)
        .expect(200)
    ).body;
    expect(report.rows).toEqual([
      expect.objectContaining({
        productId: ids.water,
        quantity: "3",
        revenue: "600.00",
        cost: "300.00",
        profit: "300.00",
      }),
    ]);
    expect(report.totals).toEqual([
      expect.objectContaining({ profit: "300.00", revenueWithoutCost: "0.00" }),
    ]);
    await as(tok.manager)
      .get(`/inventory/profit?branchId=${ids.a}&from=${today}&to=2020-01-01`)
      .expect(400);
  });

  it("sends goods to another branch, which takes them into its own product", async () => {
    const others = (
      await as(tok.manager)
        .get(`/stock-transfers/branches?branchId=${ids.a}`)
        .expect(200)
    ).body as { id: string }[];
    expect(others.map((b) => b.id).sort()).toEqual([ids.b, ids.c].sort());
    const body = (quantity: string) => ({
      fromBranchId: ids.a,
      toBranchId: ids.b,
      lines: [{ productId: ids.water, quantity }],
    });
    await as(tok.manager).post("/stock-transfers", body("26")).expect(409);
    await as(tok.managerB).post("/stock-transfers", body("1")).expect(403);
    const sent = (
      await as(tok.manager).post("/stock-transfers", body("5")).expect(201)
    ).body;
    expect(sent).toMatchObject({
      transferNo: "BUY1-TRF-000001",
      status: "SENT",
      actions: { receive: false, cancel: true },
    });
    expect((await stock(ids.water)).quantity).toBe("20");

    const bell = (await as(tok.managerB).get("/notifications").expect(200)).body
      .items as { kind: string }[];
    expect(
      bell.find((i) => i.kind === "stock.transfer_incoming"),
    ).toMatchObject({ branchId: ids.b, count: 1 });
    await as(tok.managerC).get(`/stock-transfers/${sent.id}`).expect(404);
    const seen = (
      await as(tok.managerB).get(`/stock-transfers/${sent.id}`).expect(200)
    ).body;
    expect(seen.actions).toEqual({ receive: true, cancel: true });
    expect(seen.lines[0].suggestedProductId).toBe(ids.waterB);

    const receive = (over: object, token = tok.managerB) =>
      as(token).post(`/stock-transfers/${sent.id}/receive`, {
        lines: [{ lineNo: 1, toProductId: ids.waterB, ...over }],
      });
    const beforeDeniedReceive = await transferSnapshot(sent.id, [
      ids.water,
      ids.waterB,
    ]);
    await receive({ openingQuantity: "2" }, tok.manager).expect(404);
    expect(await transferSnapshot(sent.id, [ids.water, ids.waterB])).toEqual(
      beforeDeniedReceive,
    );
    await receive({}).expect(409);
    await receive({ toProductId: ids.water }).expect(400);
    expect(
      (await receive({ openingQuantity: "2" }).expect(200)).body,
    ).toMatchObject({
      status: "RECEIVED",
      lines: [{ toProductId: ids.waterB }],
    });
    expect(await stock(ids.waterB)).toEqual({ quantity: "7", cost: "110.5" });
    const afterReceive = await transferSnapshot(sent.id, [ids.water, ids.waterB]);
    await receive({}).expect(409);
    expect(await transferSnapshot(sent.id, [ids.water, ids.waterB])).toEqual(
      afterReceive,
    );
  });

  it("gives refused goods back to the branch that sent them", async () => {
    const sent = (
      await as(tok.manager)
        .post("/stock-transfers", {
          fromBranchId: ids.a,
          toBranchId: ids.b,
          lines: [{ productId: ids.water, quantity: "4" }],
        })
        .expect(201)
    ).body;
    expect((await stock(ids.water)).quantity).toBe("16");
    const beforeDeniedCancel = await transferSnapshot(sent.id, [
      ids.water,
      ids.waterB,
    ]);
    await as(tok.managerC)
      .post(`/stock-transfers/${sent.id}/cancel`, { reason: "not mine" })
      .expect(404);
    expect(await transferSnapshot(sent.id, [ids.water, ids.waterB])).toEqual(
      beforeDeniedCancel,
    );
    await as(tok.managerB)
      .post(`/stock-transfers/${sent.id}/cancel`, { reason: "not ordered" })
      .expect(200);
    expect(await stock(ids.water)).toEqual({ quantity: "20", cost: "110.5" });
    expect((await stock(ids.waterB)).quantity).toBe("7");
    const afterCancel = await transferSnapshot(sent.id, [ids.water, ids.waterB]);
    await as(tok.managerB)
      .post(`/stock-transfers/${sent.id}/cancel`, { reason: "again" })
      .expect(409);
    expect(await transferSnapshot(sent.id, [ids.water, ids.waterB])).toEqual(
      afterCancel,
    );
  });

  it("counts the shelves once, whatever is sold while somebody counts", async () => {
    const lines = [
      { productId: ids.water, counted: "18", expected: "20" },
      { productId: ids.bar, counted: "10", expected: "10" },
    ];
    // Three sold after the screen showed 20: only the two missing ones are corrected.
    await as(tok.reception)
      .post("/pos/sales", {
        branchId: ids.a,
        method: "CASH",
        items: [{ productId: ids.water, quantity: "3" }],
      })
      .expect(201);
    const key = idem();
    const body = { branchId: ids.a, lines, note: "جرد" };
    await as(tok.reception).post("/inventory/counts", body).expect(403);
    const counted = (
      await as(tok.manager).post("/inventory/counts", body, key).expect(200)
    ).body;
    expect(counted).toMatchObject({
      counted: 2,
      changed: [{ productId: ids.water, delta: "-2", balanceAfter: "15" }],
    });
    await as(tok.manager).post("/inventory/counts", body, key);
    expect((await stock(ids.water)).quantity).toBe("15");
    await as(tok.manager)
      .post("/inventory/counts", { ...body, lines: [lines[0], lines[0]] })
      .expect(400);
  });

  it("asks for the supplier only while the club wants it", async () => {
    await as(tok.owner)
      .put("/screen-layouts/inventory", {
        fields: { supplier: "OPTIONAL", supplierInvoiceNo: "REQUIRED" },
      })
      .expect(200);
    const line = {
      productId: ids.bar,
      unitId: ids.piece,
      quantity: "1",
      unitCost: "0",
    };
    await as(tok.manager)
      .post("/purchases", purchase([line], { supplierId: undefined }))
      .expect(400);
    const free = (
      await as(tok.manager)
        .post(
          "/purchases",
          purchase([line], { supplierId: undefined, supplierInvoiceNo: "77" }),
        )
        .expect(201)
    ).body;
    expect(free).toMatchObject({
      supplier: null,
      total: "0.00",
      owed: "0.00",
      actions: { pay: false },
    });
  });
  it("[P0-A10..A11] hides foreign purchases and enforces the supplier-payment permission bundle", async () => {
    const before = await prisma.purchase.findUniqueOrThrow({ where: { id: ids.purchase } });
    const linkedExpensesBefore = await prisma.expense.count({ where: { purchaseId: ids.purchase } });
    const journalBefore = await prisma.journalEntry.count();

    // Ensure the foreign-branch request passes the endpoint permission bundle and reaches resource-scope lookup.
    for (const permission of ['expense.read', 'expense.record'] as const) {
      await prisma.rolePermissionSetting.create({
        data: { role: 'BRANCH_MANAGER', branchId: ids.b, permission, granted: true, updatedById: ids.ownerUser },
      });
    }

    await as(tok.managerB).post(`/purchases/${ids.purchase}/payments`, {
      amount: "1", method: "BANK_TRANSFER", reference: "FOREIGN", spentOn: today,
    }).expect(404);

    const denyFor = async (permission: "expense.read" | "expense.record") => {
      await as(tok.owner).put("/roles/BRANCH_MANAGER/permissions", {
        branchId: ids.a,
        changes: [{ permission, granted: false }],
        reason: `Verify purchase payment requires ${permission}`,
      }).expect(200);
      await as(tok.manager).post(`/purchases/${ids.purchase}/payments`, {
        amount: "1", method: "BANK_TRANSFER", reference: `MISSING-${permission}`, spentOn: today,
      }).expect(403);
      await as(tok.owner).post("/roles/BRANCH_MANAGER/permissions/reset", {
        branchId: ids.a, reason: `Restore branch defaults after ${permission} denial`,
      }).expect(200);
    };

    await denyFor("expense.read");
    await denyFor("expense.record");

    const after = await prisma.purchase.findUniqueOrThrow({ where: { id: ids.purchase } });
    expect(after.total.toString()).toBe(before.total.toString());
    expect(after.status).toBe(before.status);
    expect(await prisma.expense.count({ where: { purchaseId: ids.purchase } })).toBe(linkedExpensesBefore);
    expect(await prisma.journalEntry.count()).toBe(journalBefore);
  });

});
