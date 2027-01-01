// Throwaway: made-up commissions, salary advances, allowances and overtime, for the pictures of COMM-01, ADV-01 and
// PAY-EXTRAS-01. Never run it on a real database.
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
      "X-Forwarded-For": `10.6.${Math.floor(ip / 250)}.${ip++ % 250}`,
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
const login = async (phone, password = "trial-staff-pass-1") =>
  (
    await call(null, "POST", "/auth/staff/login", {
      login: phone,
      password,
    })
  ).accessToken;
const now = new Date();
const monthOf = (by) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + by, 1))
    .toISOString()
    .slice(0, 7);
// The branch is two hours ahead of UTC.
const at = (date, minute) =>
  new Date(
    new Date(`${date}T00:00:00.000Z`).getTime() + (minute - 120) * 60_000,
  );

(async () => {
  const owner = await login("+249900000001", "trial-owner-pass-1");
  const token = {};
  const person = {};
  for (const [key, phone] of [
    ["manager", "+249900000002"],
    ["sara", "+249900000003"],
    ["omar", "+249900000004"],
    ["coach", "+249900000005"],
    ["coach2", "+249900000006"],
  ]) {
    token[key] = await login(phone);
    const user = await prisma.user.findFirstOrThrow({ where: { phone } });
    const profile = await prisma.employeeProfile.findFirst({
      where: { userId: user.id },
    });
    person[key] = { user: user.id, profile: profile?.id };
  }
  const month = monthOf(0);
  const last = monthOf(-1);

  // ---------- Commissions ----------
  await part("commission rates", () =>
    call(owner, "PUT", "/commissions/rates", {
      branchId,
      month,
      branch: {
        active: true,
        subscriptions: "3",
        renewals: "2",
        shop: "1",
        services: "5",
        sessionAmount: "500.00",
      },
      people: [
        {
          userId: person.sara.user,
          active: true,
          subscriptions: "5",
          renewals: "2.5",
        },
      ],
    }),
  );
  await part("sales that are paid for", async () => {
    const plan = {};
    for (const [key, name] of [
      ["month", "شهر جيم"],
      ["quarter", "ثلاثة أشهر جيم"],
      ["year", "سنة كاملة"],
    ])
      plan[key] = await prisma.plan.findFirstOrThrow({ where: { name } });
    let made = 0;
    for (const [seller, key, paid, method] of [
      ["sara", "year", "90000.00", "BANK_TRANSFER"],
      ["sara", "quarter", "15000.00", "CASH"],
      ["omar", "quarter", "27000.00", "BANK_TRANSFER"],
      ["omar", "month", null, "CASH"],
      ["manager", "quarter", "27000.00", "CASH"],
    ]) {
      made += 1;
      const member = await call(owner, "POST", "/members", {
        fullName: `مشترك تجربة ${made}`,
        phone: `+2499003000${String(made).padStart(2, "0")}`,
        homeBranchId: branchId,
      });
      const sold = await call(owner, "POST", "/subscriptions", {
        memberId: member.id,
        planId: plan[key].id,
        branchId,
        sellerId: person[seller].user,
      });
      await call(owner, "POST", "/payments", {
        memberId: member.id,
        branchId,
        amount: paid ?? plan[key].price.toFixed(2),
        method,
        subscriptionId: sold.id ?? sold.subscription?.id,
        ...(method === "CASH" ? {} : { reference: `TRX-30${made}` }),
      });
    }
  });

  // ---------- Salary advances ----------
  await part("advance rules", () =>
    call(owner, "PUT", "/advances/settings", {
      branchId,
      enabled: true,
      maxPercent: "30",
      maxPerMonth: 2,
      fromDay: 1,
      untilDay: 31,
      staffMayAsk: true,
      reasonRequired: true,
      referenceRequired: true,
    }),
  );
  const record = (key, amount, reason) =>
    call(token.manager, "POST", "/advances", {
      branchId,
      employeeProfileId: person[key].profile,
      amount,
      reason,
    });
  await part("an advance refused", async () => {
    const one = await call(token.omar, "POST", "/advances/me", {
      amount: "33000.00",
      reason: "شراء هاتف",
    });
    await call(owner, "POST", `/advances/${one.id}/reject`, {
      note: "المبلغ كبير في أول الشهر. اطلب أقل منه.",
    });
  });
  await part("an advance to pay", async () => {
    const one = await call(token.omar, "POST", "/advances/me", {
      amount: "15000.00",
      reason: "إيجار البيت",
    });
    await call(owner, "POST", `/advances/${one.id}/approve`, {});
  });
  await part("an advance paid by transfer", async () => {
    const one = await record("coach", "30000.00", "رسوم مدرسة");
    await call(owner, "POST", `/advances/${one.id}/approve`, {});
    await call(token.manager, "POST", `/advances/${one.id}/pay`, {
      method: "BANK_TRANSFER",
      reference: "TRX-4401",
    });
  });
  await part("an advance given back", async () => {
    const one = await record("coach2", "10000.00", "سفر");
    await call(owner, "POST", `/advances/${one.id}/approve`, {});
    await call(token.manager, "POST", `/advances/${one.id}/pay`, {
      method: "CASH",
    });
    await call(token.manager, "POST", `/advances/${one.id}/return`, {
      method: "CASH",
      reason: "ألغيت الرحلة",
    });
  });
  await part("an advance that waits", () =>
    call(token.sara, "POST", "/advances/me", {
      amount: "20000.00",
      reason: "علاج الأسنان",
    }),
  );

  // ---------- Allowances and overtime ----------
  await part("allowance and overtime rules", () =>
    call(owner, "PUT", "/overtime/settings", {
      branchId,
      overtimeEnabled: true,
      allowancesEnabled: true,
      dayPercent: "35",
      nightPercent: "70",
      nightFromMinute: 1200,
      nightUntilMinute: 360,
      minMinutes: 30,
      hoursPerDay: "8",
      withAllowances: false,
    }),
  );
  await part("shift templates that count it", () =>
    prisma.shiftTemplate.updateMany({ data: { overtimeAllowed: true } }),
  );
  const allow = (key, name, amount, endsMonth) =>
    call(token.manager, "POST", "/allowances", {
      branchId,
      employeeProfileId: person[key].profile,
      name,
      amount,
      startsMonth: month,
      ...(endsMonth ? { endsMonth } : {}),
    });
  const agree = (id) => call(owner, "POST", `/allowances/${id}/approve`, {});
  await part("allowances", async () => {
    await agree((await allow("coach", "بدل مواصلات", "8000.00")).id);
    await agree((await allow("omar", "بدل سكن", "15000.00", monthOf(5))).id);
    const phone = await allow("omar", "بدل هاتف", "3000.00");
    await agree(phone.id);
    await call(owner, "POST", `/allowances/${phone.id}/stop`, {
      lastMonth: month,
    });
    const refused = await allow("coach2", "بدل ملابس", "12000.00");
    await call(owner, "POST", `/allowances/${refused.id}/reject`, {
      note: "الزي يصرفه النادي.",
    });
    await allow("sara", "بدل مواصلات", "5000.00");
  });

  // A shift of last month that the person came to, and left `extra` minutes after its end.
  const worked = async (key, dayOfMonth, from, to, name, extra) => {
    const date = `${last}-${String(dayOfMonth).padStart(2, "0")}`;
    const shift = await prisma.employeeShift.create({
      data: {
        employeeProfileId: person[key].profile,
        branchId,
        workDate: new Date(`${date}T00:00:00.000Z`),
        name,
        color: "#6366f1",
        startsAt: at(date, from),
        endsAt: at(date, to),
        overtimeAllowed: true,
      },
    });
    await prisma.employeeAttendanceEvent.createMany({
      data: [
        { type: "IN", occurredAt: at(date, from) },
        { type: "OUT", occurredAt: at(date, to + extra) },
      ].map((event) => ({
        ...event,
        employeeProfileId: person[key].profile,
        branchId,
        source: "MANUAL",
      })),
    });
    return shift.id;
  };
  await part("overtime of last month", async () => {
    const decide = (id, step, body = {}) =>
      call(token.manager, "POST", `/overtime/shifts/${id}/${step}`, body);
    await decide(await worked("omar", 7, 840, 1320, "المساء", 95), "approve", {
      note: "شكراً على تغطية الإغلاق.",
    });
    await decide(
      await worked("omar", 10, 840, 1320, "المساء", 120),
      "approve",
      { minutes: 60 },
    );
    await decide(await worked("omar", 16, 840, 1320, "المساء", 50), "reject", {
      note: "لم يُطلب البقاء بعد الوردية.",
    });
    await decide(await worked("coach", 13, 600, 1080, "الظهر", 150), "approve");
    await worked("sara", 9, 360, 840, "الصباح", 70);
    await worked("coach2", 14, 600, 1080, "الظهر", 190);
  });

  // ---------- Both months of the payroll, with all of it in ----------
  await part("payroll", async () => {
    for (const one of [last, month])
      await call(owner, "POST", "/hr/payroll/periods/calculate", {
        branchId,
        year: Number(one.slice(0, 4)),
        month: Number(one.slice(5, 7)),
      });
  });

  // Paid after the payroll was calculated, so it is in no payslip yet and can still be given back.
  await part("an advance paid later", async () => {
    const one = await record("coach2", "12000.00", "تجديد الرخصة");
    await call(owner, "POST", `/advances/${one.id}/approve`, {});
    await call(token.manager, "POST", `/advances/${one.id}/pay`, {
      method: "CASH",
    });
  });

  writeFileSync(process.env.IDS_FILE, JSON.stringify(ids, null, 1));
  console.log("pay added; parts with a problem:", ids.problems.length);
  await prisma.$disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
