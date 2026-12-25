// Throwaway: more made-up data, for the pictures of the sections already on the site. Never run it on a real database.
const { PrismaClient } = require("@prisma/client");
const { randomUUID } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");

const base = "http://127.0.0.1:4300";
const STAFF = "trial-staff-pass-1";
const prisma = new PrismaClient();
const ids = JSON.parse(readFileSync(process.env.IDS_FILE, "utf8"));
const { branchId, members } = ids;
let ip = 1;
async function call(token, method, url, body) {
  const res = await fetch(base + url, {
    method,
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": randomUUID(),
      "X-Forwarded-For": `10.7.${Math.floor(ip / 250)}.${ip++ % 250}`,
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
const day = (n) =>
  new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const at = (n, hour, minute = 0) =>
  new Date(
    `${day(n)}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00.000Z`,
  );
const login = async (phone, password) =>
  (await call(null, "POST", "/auth/staff/login", { login: phone, password }))
    .accessToken;
const rows = (page) =>
  Array.isArray(page) ? page : (page.items ?? page.data ?? page.rows);

(async () => {
  const owner = await login("+249900000001", "trial-owner-pass-1");
  const manager = await login("+249900000002", STAFF);
  const sara = await login("+249900000003", STAFF);
  const people = {};
  for (const [key, phone] of [
    ["owner", "+249900000001"],
    ["manager", "+249900000002"],
    ["sara", "+249900000003"],
    ["omar", "+249900000004"],
    ["coach", "+249900000005"],
    ["coach2", "+249900000006"],
  ]) {
    const user = await prisma.user.findFirstOrThrow({ where: { phone } });
    const profile = await prisma.employeeProfile.findFirst({
      where: { userId: user.id },
    });
    people[key] = { user: user.id, profile: profile?.id };
  }
  const subs = await prisma.subscription.findMany({
    orderBy: { createdAt: "asc" },
  });
  const subOf = (memberId) => subs.find((s) => s.memberId === memberId);

  await part("branch hours", () =>
    call(owner, "PUT", `/branches/${branchId}/hours`, {
      intervals: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        opens: "06:00",
        closes: "23:00",
      })),
    }),
  );
  await part("cash drawer", () =>
    call(sara, "POST", "/cash-sessions/open", {
      branchId,
      openingFloat: "5000.00",
    }),
  );
  await part("packages", async () => {
    const type = {};
    for (const name of ["اشتراك جيم", "تدريب شخصي"])
      type[name] = (await call(owner, "POST", "/plan-types", { name })).id;
    const make = (body) =>
      call(owner, "POST", "/plans", {
        branchId,
        access: "HOME_BRANCH",
        ...body,
      });
    await make({
      name: "ثلاثة أشهر جيم",
      durationDays: 90,
      price: "27000.00",
      maxFreezeDays: 14,
      guestPasses: 2,
      typeId: type["اشتراك جيم"],
    });
    await make({
      name: "سنة كاملة",
      durationDays: 365,
      price: "90000.00",
      maxFreezeDays: 30,
      guestPasses: 5,
      typeId: type["اشتراك جيم"],
    });
    const pt = await make({
      name: "تدريب شخصي 12 جلسة",
      durationDays: 60,
      price: "36000.00",
      trainerSessions: 12,
      trainerSessionDeductionMode: "ON_TRAINING_COMPLETION",
      typeId: type["تدريب شخصي"],
    });
    for (const [i, who] of [
      [4, "coach"],
      [5, "coach2"],
      [7, "coach"],
    ])
      await call(owner, "POST", "/subscriptions", {
        memberId: members[i],
        planId: pt.id,
        branchId,
        trainerId: people[who].user,
        startDate: i === 7 ? day(0) : undefined,
      }).then(async (sold) => {
        const id = sold.id ?? sold.subscription?.id;
        if (i !== 7) return;
        await call(owner, "POST", "/payments", {
          memberId: members[i],
          branchId,
          amount: "36000.00",
          method: "BANK_TRANSFER",
          subscriptionId: id,
          reference: "TRX-1007",
        });
        await call(owner, "POST", `/subscriptions/${id}/trainer-sessions`, {
          branchId,
        });
      });
  });
  await part("payments", async () => {
    for (const [i, amount, method] of [
      [0, "10000.00", "CASH"],
      [1, "10000.00", "CARD"],
      [2, "6000.00", "CASH"],
      [3, "10000.00", "BANK_TRANSFER"],
      [4, "10000.00", "MOBILE_WALLET"],
    ])
      await call(sara, "POST", "/payments", {
        memberId: members[i],
        branchId,
        amount,
        method,
        subscriptionId: subOf(members[i]).id,
        ...(method === "CASH" ? {} : { reference: `TRX-100${i}` }),
      });
  });
  await part("visits", async () => {
    // Started earlier, so the lists of ending subscriptions and past visits have something in them.
    for (const [i, start, end] of [
      [0, -20, 9],
      [1, -26, 3],
      [2, -28, 1],
      [3, -12, 17],
      [5, -35, -6],
    ])
      await prisma.subscription.update({
        where: { id: subOf(members[i]).id },
        data: {
          startDate: new Date(`${day(start)}T00:00:00.000Z`),
          endDate: new Date(`${day(end)}T00:00:00.000Z`),
        },
      });
    for (const i of [0, 1, 3, 4])
      for (let back = 1; back < 19; back += 1 + ((i + back) % 3))
        await prisma.accessDecision.create({
          data: {
            branchId,
            memberId: members[i],
            subscriptionId: subOf(members[i]).id,
            method: "MANUAL",
            result: "ALLOWED",
            reason: "OK",
            decidedAt: at(-back, 5 + ((i * 4 + back * 3) % 15), 10),
          },
        });
    for (const i of [0, 1, 2, 3, 5])
      await call(sara, "POST", "/check-ins", {
        branchId,
        memberId: members[i],
      });
  });
  await part("freeze", async () => {
    await call(owner, "POST", `/subscriptions/${subOf(members[6]).id}/cancel`, {
      reason: "انتقل العضو إلى مدينة أخرى",
    });
  });
  await part("follow-ups", async () => {
    for (const [i, due, channel, note] of [
      [1, -1, "CALL", "تجديد الاشتراك قبل نهايته"],
      [2, 0, "WHATSAPP", "المبلغ المتبقي 4000"],
      [3, 2, "VISIT", "تجربة حصة تدريب شخصي"],
    ])
      await call(owner, "POST", `/members/${members[i]}/follow-ups`, {
        dueAt: at(due, 15).toISOString(),
        channel,
        note,
        assignedToId: people.sara.user,
      });
    await call(owner, "PUT", `/members/${members[0]}/health-profile`, {
      goal: "BUILD_MUSCLE",
      fitnessLevel: "BEGINNER",
      preferredTime: "EVENING",
      daysPerWeek: 3,
      heightCm: 176,
    });
  });

  await part("expenses", async () => {
    const categories = (
      await prisma.expenseCategory.findMany({ orderBy: { sortOrder: "asc" } })
    ).map((c) => c.id);
    for (const [who, c, amount, method, payee, note, back] of [
      [owner, 0, "45000.00", "BANK_TRANSFER", "صاحب المبنى", "إيجار ديسمبر", 6],
      [
        owner,
        1,
        "8200.00",
        "MOBILE_WALLET",
        "شركة الكهرباء",
        "فاتورة الكهرباء",
        3,
      ],
      [owner, 2, "3500.00", "CASH", "فني الصيانة", "صيانة جهاز المشي", 0],
      [manager, 3, "1200.00", "BANK_TRANSFER", "محل النظافة", "مواد تنظيف", 0],
      [
        manager,
        4,
        "6000.00",
        "BANK_TRANSFER",
        "مطبعة النيل",
        "لافتات العرض الشهري",
        0,
      ],
    ])
      await call(who, "POST", "/expenses", {
        branchId,
        categoryId: categories[c],
        amount,
        method,
        spentOn: day(-back),
        payee,
        note,
        ...(method === "CASH" ? {} : { reference: `EXP-${c}` }),
      });
  });

  await part("shop", async () => {
    const units = rows(await call(owner, "GET", "/catalog/units"));
    const piece = units.find((u) => u.code === "piece").id;
    const category = {};
    for (const [name, sortOrder] of [
      ["مشروبات", 10],
      ["مكملات", 20],
      ["ملابس", 30],
    ])
      category[name] = (
        await call(owner, "POST", "/catalog/categories", {
          branchId,
          name,
          sortOrder,
        })
      ).id;
    const made = [];
    for (const [name, cat, price, quantity, low, cost, code] of [
      ["ماء 500 مل", "مشروبات", "300.00", "120", "24", "180.00", "W-500"],
      ["مشروب طاقة", "مشروبات", "1200.00", "36", "12", "850.00", "EN-01"],
      ["قهوة باردة", "مشروبات", "1500.00", "18", "6", "900.00", "CF-02"],
      ["بروتين 2 كجم", "مكملات", "48000.00", "6", "4", "39000.00", "PR-2K"],
      ["كرياتين 300 جم", "مكملات", "22000.00", "3", "5", "17500.00", "CR-300"],
      ["قميص النادي", "ملابس", "9000.00", "25", "5", "5200.00", "TS-01"],
      ["منشفة رياضية", "ملابس", "3500.00", "0", "5", "2100.00", "TW-01"],
    ]) {
      const p = await call(owner, "POST", "/catalog/products", {
        branchId,
        name,
        categoryId: category[cat],
        price,
        code,
        baseUnitId: piece,
        showInPos: true,
      });
      made.push(p.id);
      await call(owner, "POST", `/inventory/products/${p.id}/opening`, {
        quantity,
        lowStockThreshold: low,
      });
      await call(owner, "PUT", `/inventory/products/${p.id}/cost`, {
        costPrice: cost,
      });
    }
    const sale = (who, items, method, memberId) =>
      call(who, "POST", "/pos/sales", {
        branchId,
        items: items.map(([i, quantity]) => ({ productId: made[i], quantity })),
        method,
        ...(memberId ? { memberId } : {}),
        ...(method === "CASH" ? {} : { reference: "TRX-2001" }),
      });
    await sale(
      sara,
      [
        [0, "2"],
        [1, "1"],
      ],
      "CASH",
    );
    await sale(sara, [[3, "1"]], "CARD", members[0]);
    await sale(
      sara,
      [
        [5, "2"],
        [2, "1"],
      ],
      "CASH",
      members[1],
    );
    await sale(owner, [[0, "4"]], "CASH");
    const supplier = await call(owner, "POST", "/suppliers", {
      name: "شركة النيل للمشروبات",
      phone: "+249900060001",
      note: "يورّد كل أسبوع",
    });
    await call(owner, "POST", "/purchases", {
      branchId,
      supplierId: supplier.id,
      supplierInvoiceNo: "N-3308",
      purchasedOn: day(-1),
      lines: [
        {
          productId: made[0],
          unitId: piece,
          quantity: "48",
          unitCost: "175.00",
        },
        {
          productId: made[1],
          unitId: piece,
          quantity: "12",
          unitCost: "840.00",
        },
      ],
    });
  });

  await part("services", async () => {
    await call(owner, "PUT", "/service-settings", { enabled: true });
    const category = await call(owner, "POST", "/service-categories", {
      name: "علاج طبيعي",
      color: "#0ea5e9",
    });
    const service = {};
    for (const [name, price, minutes, categoryId] of [
      ["جلسة مساج", "8000.00", 45, category.id],
      ["قياس تركيب الجسم", "3000.00", 15, null],
      ["علاج طبيعي", "12000.00", 60, category.id],
    ])
      service[name] = (
        await call(owner, "POST", "/services", {
          name,
          price,
          categoryId,
          slotIntervalMinutes: 15,
          sessionMinutes: minutes,
          capacity: 1,
          showInQuickActions: true,
        })
      ).id;
    await call(owner, "PUT", `/services/${service["جلسة مساج"]}/specialists`, {
      userIds: [people.coach2.user],
    });
    for (const [name, back, start, i, paid] of [
      ["جلسة مساج", 1, "10:00", 0, "8000.00"],
      ["قياس تركيب الجسم", 1, "11:00", 1, null],
      ["علاج طبيعي", 1, "16:00", 3, null],
      ["جلسة مساج", 2, "18:00", 4, null],
    ])
      await call(sara, "POST", "/service-bookings", {
        branchId,
        serviceId: service[name],
        date: day(back),
        start,
        memberId: members[i],
        ...(name === "جلسة مساج" ? { specialistId: people.coach2.user } : {}),
        ...(paid ? { payments: [{ method: "CASH", amount: paid }] } : {}),
      });
  });

  await part("shifts", async () => {
    const template = async (name, color, from, to) =>
      (
        await call(owner, "POST", "/hr/shift-templates", {
          branchId,
          name,
          color,
          startMinute: from * 60,
          endMinute: to * 60,
          breakMinutes: 30,
        })
      ).id;
    const morning = await template("الصباح", "#0ea5e9", 6, 14);
    const evening = await template("المساء", "#8b5cf6", 14, 22);
    const dates = [0, 1, 2, 3, 4, 5].map(day);
    const { sara: s, omar: o, coach: c, coach2: c2 } = people;
    await call(owner, "POST", "/hr/shifts/assign", {
      branchId,
      templateId: morning,
      employeeProfileIds: [s.profile, c.profile],
      dates,
    });
    await call(owner, "POST", "/hr/shifts/assign", {
      branchId,
      templateId: evening,
      employeeProfileIds: [o.profile, c2.profile],
      dates,
    });
    for (const [who, list] of [
      [
        s,
        [
          [-3, 4, 0],
          [-2, 4, 12],
          [-1, 3, 58],
        ],
      ],
      [
        o,
        [
          [-3, 12, 3],
          [-1, 12, 25],
        ],
      ],
      [
        c,
        [
          [-2, 4, 5],
          [-1, 4, 1],
        ],
      ],
    ])
      for (const [n, hour, minute] of list) {
        const start = at(n, hour, minute);
        await prisma.employeeShift.create({
          data: {
            employeeProfileId: who.profile,
            branchId,
            workDate: new Date(`${day(n)}T00:00:00.000Z`),
            name: hour < 10 ? "الصباح" : "المساء",
            color: hour < 10 ? "#0ea5e9" : "#8b5cf6",
            startsAt: at(n, hour < 10 ? 4 : 12),
            endsAt: at(n, hour < 10 ? 12 : 20),
          },
        });
        for (const [type, occurredAt] of [
          ["IN", start],
          ["OUT", at(n, hour < 10 ? 12 : 20, 5)],
        ])
          await prisma.employeeAttendanceEvent.create({
            data: {
              employeeProfileId: who.profile,
              branchId,
              type,
              occurredAt,
              source: "MANUAL",
              recordedById: people.manager.user,
            },
          });
      }
    await call(owner, "POST", "/hr/attendance/events", {
      branchId,
      employeeProfileId: s.profile,
      type: "IN",
    });
    await call(manager, "POST", "/hr/attendance/corrections", {
      branchId,
      employeeProfileId: o.profile,
      action: "ADD",
      type: "IN",
      occurredAt: at(-2, 12).toISOString(),
      reason: "نسي تسجيل الحضور",
    });
  });
  await part("leaves", async () => {
    const type = {};
    for (const [name, color, paid, yearlyDays] of [
      ["إجازة سنوية", "#16a34a", true, 21],
      ["إجازة مرضية", "#f97316", true, 14],
      ["إجازة بلا أجر", "#64748b", false, null],
    ])
      type[name] = (
        await call(owner, "POST", "/hr/leave-types", {
          name,
          color,
          paid,
          yearlyDays,
        })
      ).id;
    const ask = (who, name, from, to, reason) =>
      call(manager, "POST", "/hr/leaves", {
        branchId,
        employeeProfileId: people[who].profile,
        leaveTypeId: type[name],
        startsOn: day(from),
        endsOn: day(to),
        reason,
      });
    await ask("coach2", "إجازة سنوية", 1, 4, "سفر عائلي");
    await call(
      await login("+249900000004", STAFF),
      "POST",
      "/hr/leaves",
      {
        branchId,
        leaveTypeId: type["إجازة مرضية"],
        startsOn: day(3),
        endsOn: day(4),
        reason: "موعد طبي",
      },
    );
  });
  await part("contracts", async () => {
    for (const [i, [who, amount]] of [
      ["sara", "120000.00"],
      ["omar", "110000.00"],
      ["coach", "150000.00"],
      ["coach2", "145000.00"],
    ].entries()) {
      const period = await prisma.employmentPeriod.findFirstOrThrow({
        where: { employeeProfileId: people[who].profile },
      });
      const contract = await prisma.employeeContract.create({
        data: {
          employeeProfileId: people[who].profile,
          employmentPeriodId: period.id,
          contractNumber: `CT-2026-00${i + 1}`,
          contractType: "EMPLOYMENT",
          status: "ACTIVE",
          createdById: people.manager.user,
        },
      });
      await prisma.employeeContractVersion.create({
        data: {
          contractId: contract.id,
          version: 1,
          startsOn: new Date("2026-01-01T00:00:00.000Z"),
          employmentType: "FULL_TIME",
          compensationType: "SALARY",
          compensationAmount: amount,
          compensationCurrency: "SDG",
          compensationFrequency: "MONTHLY",
          status: "APPROVED",
          createdById: people.manager.user,
          submittedById: people.manager.user,
          submittedAt: new Date(),
          approvedById: people.owner.user,
          approvedAt: new Date(),
        },
      });
    }
  });
  await part("payroll", async () => {
    const now = new Date();
    await call(owner, "POST", "/hr/payroll/periods/calculate", {
      branchId,
      year: now.getUTCFullYear(),
      month: now.getUTCMonth() + 1,
    });
  });
  await part("teams", async () => {
    const team = await call(owner, "POST", "/hr/teams", {
      branchId,
      name: "فريق الاستقبال",
    });
    await call(owner, "PUT", `/hr/teams/${team.id}/members`, {
      members: [
        { userId: people.sara.user },
        { userId: people.omar.user },
      ],
    });
  });
  await part("messages", async () => {
    await call(owner, "POST", "/whatsapp/templates/defaults", {});
  });

  ids.saraProfile = people.sara.profile;
  writeFileSync(process.env.IDS_FILE, JSON.stringify(ids, null, 1));
  console.log("live data added; parts with a problem:", ids.problems.length);
  await prisma.$disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
