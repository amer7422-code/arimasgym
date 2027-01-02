// Throwaway: made-up bank statements, assets, depreciation, budgets and printed invoices, for the pictures of FIN-PAGES-01.
// Never run it on a real database.
const { PrismaClient } = require("@prisma/client");
const { randomUUID } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");

const base = "http://127.0.0.1:4300";
const prisma = new PrismaClient();
const ids = JSON.parse(readFileSync(process.env.IDS_FILE, "utf8"));
const { branchId } = ids;
let ip = 1;
async function call(token, method, url, body) {
  const res = await fetch(base + url, {
    method,
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": randomUUID(),
      "X-Forwarded-For": `10.9.${Math.floor(ip / 250)}.${ip++ % 250}`,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}
async function part(name, work) {
  try {
    await work();
  } catch (e) {
    ids.problems.push(`${name}: ${e.message}`);
    console.error("SEED PROBLEM", name, e.message);
  }
}
const now = new Date(Date.now() + 2 * 3600000);
const monthOf = (by) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + by, 1))
    .toISOString()
    .slice(0, 7);
const on = (by, day) => `${monthOf(by)}-${String(day).padStart(2, "0")}`;
const endOf = (by) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + by + 1, 0))
    .toISOString()
    .slice(0, 10);
const day = (by) =>
  new Date(now.getTime() + by * 86400000).toISOString().slice(0, 10);
const today = day(0);
const cents = (value) => Math.round(Number(value) * 100);
const money = (value) => (value / 100).toFixed(2);

(async () => {
  const owner = (
    await call(null, "POST", "/auth/staff/login", {
      login: "+249900000001",
      password: "trial-owner-pass-1",
    })
  ).accessToken;

  await part("rights of the manager", () =>
    call(owner, "PUT", "/roles/BRANCH_MANAGER/permissions", {
      changes: ["bank.read", "asset.read", "budget.read"].map((permission) => ({
        permission,
        granted: true,
      })),
      reason: "تجربة الصور",
    }),
  );
  await part("the branch's address", () =>
    prisma.branch.update({
      where: { id: branchId },
      data: { address: "الرياض، شارع المشتل، مربع 12", phone: "+249900000100" },
    }),
  );
  await part("settings", async () => {
    await call(owner, "PUT", "/accounting/settings", {
      branchId,
      backdateDays: 366,
    });
    await call(owner, "PUT", "/finance-settings", {
      branchId,
      assetMinCost: "5000.00",
      budgetWarnPercent: 80,
    });
  });

  // ---------- The bank ----------

  const before = async (account, first) => {
    const [row] = await prisma.$queryRawUnsafe(
      `SELECT COALESCE(SUM(jl."debit" - jl."credit"), 0)::text AS "sum" FROM "journal_lines" jl
       JOIN "journal_entries" je ON je."id" = jl."entry_id"
       WHERE je."branch_id" = $1::uuid AND jl."account_code" = $2
         AND (je."posted_at" AT TIME ZONE 'Africa/Khartoum')::date < $3::date`,
      branchId,
      account,
      first,
    );
    return Number(row.sum).toFixed(2);
  };
  const WORDS = {
    PAYMENT: "تحويل وارد",
    EXPENSE: "تحويل صادر",
    OTHER_INCOME: "إيداع",
    MANUAL_JOURNAL: "حركة حساب",
  };
  // The bank says most of what the books say, in its own words and sometimes a day later.
  const asBank = (entry, by) => {
    const later = Math.min(Number(entry.day.slice(8)) + (by % 2), 30);
    return {
      bookedOn: `${entry.day.slice(0, 8)}${String(later).padStart(2, "0")}`,
      description: WORDS[entry.sourceType] ?? "حركة حساب",
      ...(entry.reference ? { reference: entry.reference } : {}),
      amount: entry.amount,
    };
  };
  const write = async (account, by, pick, note) => {
    const last = await prisma.bankStatement.findFirst({
      where: { branchId, accountCode: account },
      orderBy: { endsOn: "desc" },
    });
    const opening = last
      ? last.closingBalance.toFixed(2)
      : await before(account, on(by, 1));
    const body = {
      branchId,
      accountCode: account,
      startsOn: on(by, 1),
      endsOn: endOf(by),
      openingBalance: opening,
      closingBalance: opening,
      ...(note ? { note } : {}),
    };
    const opened = await call(owner, "POST", "/bank/statements", body);
    // The list also shows what was booked after the statement ends; that is for the next one.
    const lines = pick(
      opened.outstanding.filter((entry) => !entry.afterStatement),
    ).sort((a, b) =>
      a.bookedOn.localeCompare(b.bookedOn),
    );
    const closing = money(
      lines.reduce((sum, line) => sum + cents(line.amount), cents(opening)),
    );
    await call(owner, "PATCH", `/bank/statements/${opened.id}`, {
      closingBalance: closing,
    });
    return call(owner, "POST", `/bank/statements/${opened.id}/lines`, {
      lines,
    });
  };
  const tie = (statement) =>
    call(owner, "POST", `/bank/statements/${statement.id}/auto-match`);
  // Whatever two equal amounts left open is tied by hand, one to one.
  const finish = async (statement) => {
    let now_ = await tie(statement);
    for (const line of now_.lines.filter((one) => !one.matched)) {
      const entry = now_.outstanding.find(
        (one) => one.amount === line.amount && !one.afterStatement,
      );
      if (!entry) continue;
      now_ = await call(
        owner,
        "POST",
        `/bank/statements/${statement.id}/lines/${line.id}/match`,
        { entries: [entry.id] },
      );
    }
    return now_;
  };

  await part("a closed month of the bank", async () => {
    const statement = await write("1020", -2, (book) => book.map(asBank));
    await finish(statement);
    await call(owner, "POST", `/bank/statements/${statement.id}/close`, {});
  });
  await part("the bank's last month, half done", async () => {
    const statement = await write("1020", -1, (book) => {
      const lines = [];
      let charged = false;
      for (const [i, entry] of book.entries()) {
        // One has not reached the bank yet, and of one that came in the bank kept something.
        if (i === book.length - 1) continue;
        const line = asBank(entry, i);
        if (!charged && cents(entry.amount) > 500000) {
          charged = true;
          line.amount = money(cents(entry.amount) - 7500);
          line.description = "تحويل وارد بعد خصم العمولة";
          line.reference = "FT-88120";
        }
        lines.push(line);
      }
      return [
        ...lines,
        {
          bookedOn: endOf(-1),
          description: "رسوم إدارة الحساب",
          amount: "-120.00",
        },
        {
          bookedOn: on(-1, 27),
          description: "إيداع نقدي بالفرع",
          reference: "DP-4471",
          amount: "6000.00",
        },
      ];
    });
    await tie(statement);
    ids.bankOpen = statement.id;
  });
  await part("the wallet, closed with a difference", async () => {
    const statement = await write("1030", -1, (book) => book.map(asBank));
    const done = await finish(statement);
    await call(owner, "POST", `/bank/statements/${statement.id}/close`, {
      note: "رصيد قديم قبل بدء العمل بالنظام",
    }).catch(async (e) => {
      if (done.lines.length) throw e;
    });
  });

  // ---------- Assets ----------

  const kinds = await call(owner, "GET", "/finance-settings/asset-categories");
  const list = Array.isArray(kinds) ? kinds : kinds.items;
  const kind = (name) => list.find((one) => one.nameAr === name).id;
  await part("years of use", async () => {
    await call(
      owner,
      "PATCH",
      `/finance-settings/asset-categories/${kind("أجهزة رياضية")}`,
      { lifeMonths: 84 },
    );
    await call(
      owner,
      "PATCH",
      `/finance-settings/asset-categories/${kind("أثاث")}`,
      { lifeMonths: 60 },
    );
    await call(
      owner,
      "PATCH",
      `/finance-settings/asset-categories/${kind("أجهزة كهربائية وحواسيب")}`,
      { lifeMonths: 48 },
    );
  });
  const supplier = await prisma.supplier.findFirst();
  const asset = {};
  const add = (key, body) =>
    part(`asset ${key}`, async () => {
      asset[key] = await call(owner, "POST", "/assets", { branchId, ...body });
    });
  await add("treadmills", {
    source: "IN_BOOKS",
    name: "أجهزة مشي احترافية",
    categoryId: kind("أجهزة رياضية"),
    quantity: 6,
    serialNo: "TM-7700-A",
    location: "الصالة الرئيسية، الصف الأول",
    ...(supplier ? { supplierId: supplier.id } : {}),
    cost: "420000.00",
    residual: "42000.00",
    openingDepreciation: "36000.00",
    acquiredOn: on(-11, 10),
  });
  await add("bikes", {
    source: "IN_BOOKS",
    name: "دراجات ثابتة",
    categoryId: kind("أجهزة رياضية"),
    quantity: 8,
    location: "قاعة الحصص",
    cost: "240000.00",
    residual: "24000.00",
    openingDepreciation: "20571.00",
    acquiredOn: on(-11, 10),
  });
  await add("weights", {
    source: "IN_BOOKS",
    name: "أوزان حرة وحوامل",
    categoryId: kind("أجهزة رياضية"),
    location: "صالة الأوزان",
    cost: "180000.00",
    openingDepreciation: "17142.00",
    acquiredOn: on(-11, 12),
  });
  await add("desk", {
    source: "OWNED",
    name: "مكتب الاستقبال وكراسي الانتظار",
    categoryId: kind("أثاث"),
    location: "المدخل",
    cost: "60000.00",
    openingDepreciation: "12000.00",
    acquiredOn: on(-13, 3),
  });
  await add("cooling", {
    source: "OWNED",
    name: "مكيفات الصالة",
    categoryId: kind("أجهزة كهربائية وحواسيب"),
    quantity: 4,
    serialNo: "AC-24K-118",
    location: "الصالة الرئيسية",
    cost: "160000.00",
    residual: "16000.00",
    openingDepreciation: "36000.00",
    acquiredOn: on(-13, 20),
  });
  await add("cameras", {
    source: "OWNED",
    name: "كاميرات المراقبة",
    categoryId: kind("تجهيزات المكان"),
    quantity: 9,
    location: "كل الفرع",
    cost: "45000.00",
    acquiredOn: on(-9, 14),
    note: "مدة الاستخدام تُكتب بعد سؤال المحاسب.",
  });
  await add("rower", {
    source: "OWNED",
    name: "جهاز تجديف قديم",
    categoryId: kind("أجهزة رياضية"),
    location: "المخزن",
    cost: "38000.00",
    openingDepreciation: "22000.00",
    acquiredOn: on(-30, 5),
  });
  await add("bench", {
    source: "OWNED",
    name: "مقعد تمرين مكسور",
    categoryId: kind("أثاث"),
    location: "المخزن",
    cost: "9000.00",
    openingDepreciation: "6500.00",
    acquiredOn: on(-30, 5),
  });
  await part("an asset out of an expense", async () => {
    const category = await prisma.expenseCategory.findFirstOrThrow({
      orderBy: { sortOrder: "desc" },
      where: { isActive: true },
    });
    const bought = await call(owner, "POST", "/expenses", {
      branchId,
      categoryId: category.id,
      amount: "52000.00",
      method: "BANK_TRANSFER",
      reference: "TR-9031",
      spentOn: today,
      payee: "شركة الأجهزة الرياضية",
      note: "جهاز تجديف جديد مع التركيب",
    });
    asset.newRower = await call(owner, "POST", "/assets", {
      branchId,
      source: "EXPENSE",
      expenseId: bought.id,
      name: "جهاز تجديف هوائي",
      categoryId: kind("أجهزة رياضية"),
      location: "الصالة الرئيسية",
      serialNo: "RW-2201",
      cost: "48000.00",
      residual: "4000.00",
      acquiredOn: today,
    });
    // Another one that can still become an asset.
    await call(owner, "POST", "/expenses", {
      branchId,
      categoryId: category.id,
      amount: "18500.00",
      method: "BANK_TRANSFER",
      reference: "TR-9032",
      spentOn: today,
      payee: "معرض الأثاث",
      note: "خزائن ملابس",
    });
  });
  await part("maintenance", async () => {
    const mend = (key, body) =>
      call(owner, "POST", `/assets/${asset[key].id}/maintenance`, body);
    await mend("treadmills", {
      startsOn: day(-64),
      endedOn: day(-62),
      note: "تغيير السيور وتزييت المحركات",
    });
    await mend("treadmills", {
      startsOn: day(-31),
      endedOn: day(-30),
      nextOn: today,
      note: "فحص شهري",
    });
    await mend("bikes", {
      startsOn: day(-3),
      note: "دواسة مكسورة في دراجتين، عند الورشة",
    });
    await mend("cooling", {
      startsOn: day(-20),
      endedOn: day(-20),
      nextOn: day(70),
      note: "تنظيف الفلاتر وتعبئة الغاز",
    });
  });
  await part("sold and written off", async () => {
    await call(owner, "POST", `/assets/${asset.rower.id}/dispose`, {
      kind: "SOLD",
      disposedOn: day(-1),
      amount: "19500.00",
      method: "BANK_TRANSFER",
      reference: "TR-9040",
      payer: "نادي الواحة",
      reason: "استُبدل بجهاز أحدث",
    });
    await call(owner, "POST", `/assets/${asset.bench.id}/dispose`, {
      kind: "SCRAPPED",
      disposedOn: day(-1),
      reason: "انكسر إطاره ولا يُصلح",
    });
  });
  await part("the months of depreciation", async () => {
    // As if they had been written down three months ago.
    await prisma.fixedAsset.updateMany({
      where: {
        branchId,
        status: "ACTIVE",
        source: { in: ["IN_BOOKS", "OWNED"] },
      },
      data: { depreciatesFrom: new Date(`${on(-3, 1)}T00:00:00.000Z`) },
    });
    for (let i = 0; i < 2; i += 1) {
      const { next } = await call(
        owner,
        "GET",
        `/assets/depreciation?branchId=${branchId}`,
      );
      await call(owner, "POST", "/assets/depreciation", {
        branchId,
        month: next.month,
        total: next.total,
      });
    }
  });

  // ---------- Budgets ----------

  await part("budgets", async () => {
    let before = new Map();
    for (const by of [-1, 0]) {
      const month = monthOf(by);
      const { rows } = await call(
        owner,
        "GET",
        `/budgets?branchId=${branchId}&month=${month}`,
      );
      // One is passed, one is nearly spent, and one is left without a budget.
      const spent = rows
        .filter((row) => cents(row.spent) > 0)
        .sort((a, b) => cents(b.spent) - cents(a.spent));
      const over = spent[1]?.category.id;
      const near = spent[0]?.category.id;
      const bare = spent[3]?.category.id;
      const round = (value) => Math.ceil(value / 50000) * 50000;
      await call(owner, "PUT", "/budgets", {
        branchId,
        month,
        items: rows
          .filter((row) => row.category.id !== bare)
          .map((row, i) => {
            const used = cents(row.spent);
            const amount =
              row.category.id === over
                ? Math.max(round(used * 0.85), 50000)
                : row.category.id === near
                  ? round(used * 1.08)
                  : Math.max(
                      round((before.get(row.category.id) ?? 0) * 1.1),
                      round(used * 1.4),
                      400000 + (i % 3) * 200000,
                    );
            return { categoryId: row.category.id, amount: money(amount) };
          }),
      });
      before = new Map(rows.map((row) => [row.category.id, cents(row.spent)]));
    }
  });

  // ---------- The printed invoice ----------

  await part("the paper of this branch", () =>
    call(owner, "PUT", "/invoice-templates", {
      branchId,
      paper: "A4",
      taxNumber: "300-118-774",
      footer: "شكراً لاشتراككم",
      showPayments: true,
      showBalance: true,
    }),
  );
  await part("the paper of the other branch", async () => {
    const other = await prisma.branch.findFirstOrThrow({
      where: { code: "TRB" },
    });
    await call(owner, "PUT", "/invoice-templates", {
      branchId: other.id,
      paper: "RECEIPT",
      footer: "شكراً لزيارتكم",
    });
  });
  await part("settings as they start", () =>
    call(owner, "PUT", "/accounting/settings", { branchId, backdateDays: 31 }),
  );

  writeFileSync(process.env.IDS_FILE, JSON.stringify(ids, null, 1));
  console.log("finance added; parts with a problem:", ids.problems.length);
  await prisma.$disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
