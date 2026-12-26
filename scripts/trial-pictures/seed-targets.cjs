// Throwaway: made-up sales targets and past sales, for the pictures of TARGETS-01. Never run it on a real database.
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
      "X-Forwarded-For": `10.4.${Math.floor(ip / 250)}.${ip++ % 250}`,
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
const now = new Date();
const monthOf = (by) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + by, 1))
    .toISOString()
    .slice(0, 7);
const dateOf = (by, day) =>
  new Date(`${monthOf(by)}-${String(day).padStart(2, "0")}T00:00:00.000Z`);

(async () => {
  const owner = (
    await call(null, "POST", "/auth/staff/login", {
      login: "+249900000001",
      password: "trial-owner-pass-1",
    })
  ).accessToken;
  const who = {};
  for (const [key, phone] of [
    ["owner", "+249900000001"],
    ["manager", "+249900000002"],
    ["sara", "+249900000003"],
    ["omar", "+249900000004"],
  ])
    who[key] = (await prisma.user.findFirstOrThrow({ where: { phone } })).id;
  const plan = {};
  for (const [key, name] of [
    ["month", "شهر جيم"],
    ["quarter", "ثلاثة أشهر جيم"],
    ["year", "سنة كاملة"],
  ])
    plan[key] = (await prisma.plan.findFirstOrThrow({ where: { name } })).id;

  // One member buys one package from one seller; a sale of a past month has its invoice moved there.
  let made = 0;
  const sell = async (seller, key, by = 0) => {
    made += 1;
    const member = await call(owner, "POST", "/members", {
      fullName: `عضو تجربة ${made}`,
      phone: `+249900200${String(made).padStart(3, "0")}`,
      homeBranchId: branchId,
    });
    const before = new Date();
    await call(owner, "POST", "/subscriptions", {
      memberId: member.id,
      planId: plan[key],
      branchId,
      sellerId: who[seller],
    });
    if (by === 0) return;
    // Invoices never change in the system itself; only this throwaway database moves one, to have months to show.
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        "SET LOCAL session_replication_role = replica",
      );
      await tx.invoice.updateMany({
        where: { memberId: member.id, createdAt: { gte: before } },
        data: { issueDate: dateOf(by, 12), dueDate: dateOf(by, 12) },
      });
    });
  };

  await part("sales of this month", async () => {
    await sell("omar", "quarter");
    await sell("omar", "month");
    await sell("manager", "quarter");
  });
  await part("sales of the months before", async () => {
    for (const [by, seller, keys] of [
      [-5, "sara", ["month", "quarter"]],
      [-5, "omar", ["quarter"]],
      [-4, "sara", ["quarter", "quarter"]],
      [-4, "owner", ["year"]],
      [-3, "sara", ["year"]],
      [-3, "omar", ["month", "month"]],
      [-2, "sara", ["quarter", "month"]],
      [-2, "manager", ["quarter"]],
      [-1, "sara", ["year", "quarter"]],
      [-1, "omar", ["quarter", "month"]],
      [-1, "manager", ["month"]],
    ])
      for (const key of keys) await sell(seller, key, by);
  });
  await part("targets of the months before", async () => {
    const row = (by, seller, amount, counts = "ALL") => ({
      branchId,
      sellerId: seller && who[seller],
      month: dateOf(by, 1),
      amount,
      currency: "SDG",
      counts,
      createdById: who.owner,
      updatedById: who.owner,
    });
    await prisma.salesTarget.createMany({
      data: [
        row(-4, null, "120000.00"),
        row(-4, "sara", "60000.00"),
        row(-3, null, "120000.00"),
        row(-3, "sara", "80000.00"),
        row(-2, null, "120000.00"),
        row(-2, "sara", "60000.00"),
        row(-1, null, "150000.00"),
        row(-1, "sara", "100000.00"),
        row(-1, "omar", "50000.00", "SUBSCRIPTIONS"),
        row(-1, "manager", "20000.00"),
      ],
    });
  });
  const write = (by, targets) =>
    call(owner, "PUT", "/targets", { branchId, month: monthOf(by), targets });
  await part("targets of this month", () =>
    write(0, [
      { sellerId: null, amount: "400000.00", note: "أول شهر فوق 350 ألفاً." },
      {
        sellerId: who.sara,
        amount: "150000.00",
        note: "ابدئي بمن ينتهي اشتراكهم هذا الأسبوع.",
      },
      { sellerId: who.omar, amount: "30000.00", counts: "SUBSCRIPTIONS" },
      { sellerId: who.manager, amount: "60000.00" },
    ]),
  );
  // Two months ahead, so next month stays empty and can be copied into.
  await part("targets of a later month", () =>
    write(2, [
      { sellerId: null, amount: "300000.00" },
      { sellerId: who.sara, amount: "120000.00" },
    ]),
  );

  writeFileSync(process.env.IDS_FILE, JSON.stringify(ids, null, 1));
  console.log("targets added; parts with a problem:", ids.problems.length);
  await prisma.$disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
