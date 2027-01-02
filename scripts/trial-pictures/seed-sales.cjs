// Throwaway: made-up calls, ready texts, steps, a seller's handover and bonuses, for the pictures of FOLLOW-UP-01 and
// SALES-TEAM-01. Never run it on a real database.
const { PrismaClient } = require("@prisma/client");
const { randomUUID } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { hashPassword } = require(join(process.cwd(), "dist/auth/password"));

const base = "http://127.0.0.1:4300";
const PASS = "trial-staff-pass-1";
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
const login = async (phone, password = PASS) =>
  (await call(null, "POST", "/auth/staff/login", { login: phone, password }))
    .accessToken;
// A moment so many days before today, at an hour of the branch, which is two hours ahead of UTC.
const ago = (days, hour = 11, minute = 0) => {
  const local = new Date(Date.now() + 2 * 3600000 - days * 86400000);
  return new Date(
    Date.UTC(
      local.getUTCFullYear(),
      local.getUTCMonth(),
      local.getUTCDate(),
      hour - 2,
      minute,
    ),
  );
};
const month = new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 7);

(async () => {
  const owner = await login("+249900000001", "trial-owner-pass-1");
  const token = {};
  const user = {};
  for (const [key, phone] of [
    ["manager", "+249900000002"],
    ["sara", "+249900000003"],
    ["omar", "+249900000004"],
  ]) {
    token[key] = await login(phone);
    user[key] = (await prisma.user.findFirstOrThrow({ where: { phone } })).id;
  }

  // ---------- Ready texts, steps and the rules of the on-time report ----------
  const text = {};
  await part("ready texts", async () => {
    const { templates } = await call(
      owner,
      "POST",
      "/follow-up/templates/starters",
    );
    for (const one of templates) text[one.situation] = one.id;
    await call(owner, "POST", "/follow-up/templates", {
      situation: "GENERAL",
      title: "تهنئة بالعيد",
      body: "كل عام وأنت بخير {name}، من فريق {branch} في {club}.",
      isActive: false,
    });
  });
  await part("rules", () =>
    call(owner, "PUT", "/follow-up/settings", {
      branchId,
      graceDays: 0,
      goalPercent: 80,
    }),
  );
  const steps = {};
  await part("steps", async () => {
    const write = (body) => call(owner, "POST", "/follow-up/sequences", body);
    steps.lead = await write({
      branchId,
      name: "استفسار جديد",
      audience: "LEAD",
      starts: "NEW_LEAD",
      steps: [
        {
          afterDays: 0,
          channel: "CALL",
          note: "اسأل عن الهدف والوقت المناسب.",
        },
        { afterDays: 1, channel: "WHATSAPP", templateId: text.NO_ANSWER },
        { afterDays: 3, channel: "CALL", note: "ادعه إلى يوم تجربة." },
        { afterDays: 7, channel: "WHATSAPP", templateId: text.TRIAL },
      ],
    });
    steps.member = await write({
      name: "عودة عضو غائب",
      audience: "MEMBER",
      starts: "MANUAL",
      steps: [
        { afterDays: 0, channel: "WHATSAPP", templateId: text.ABSENT },
        { afterDays: 2, channel: "CALL" },
        { afterDays: 7, channel: "VISIT", note: "جلسة قصيرة مع المدرب." },
      ],
    });
    await write({
      name: "عرض الصيف",
      audience: "LEAD",
      starts: "MANUAL",
      isActive: false,
      steps: [{ afterDays: 0, channel: "WHATSAPP" }],
    });
  });

  // ---------- People in the steps now ----------
  const contact = (who, lead, body) =>
    call(token[who], "POST", `/leads/${lead.id}/follow-ups`, body);
  await part("new enquiries in the steps", async () => {
    const add = (i, fullName, source, who) =>
      call(owner, "POST", "/leads", {
        branchId,
        fullName,
        phone: `+2499000600${String(i).padStart(2, "0")}`,
        source,
        assignedToId: user[who],
      });
    const a = await add(1, "لمياء حمد", "إنستغرام", "sara");
    await contact("sara", a, { channel: "CALL", result: "NO_ANSWER" });
    const b = await add(2, "فيصل دفع الله", "زيارة", "omar");
    await contact("omar", b, {
      channel: "CALL",
      result: "INTERESTED",
      note: "يريد التدريب صباحاً قبل العمل.",
    });
    await add(3, "رحاب عوض الكريم", "صديق", "sara");
    await add(4, "مزمل عبد الباقي", "فيسبوك", "omar");
  });
  await part("a member in the steps", async () => {
    await call(owner, "POST", "/follow-up/runs", {
      sequenceId: steps.member.id,
      memberId: members[5],
      assignedToId: user.omar,
    });
    await call(owner, "POST", "/follow-up/runs", {
      sequenceId: steps.member.id,
      memberId: members[0],
      assignedToId: user.sara,
    });
  });
  await part("contacts of today", async () => {
    const with_ = (who, i, body) =>
      call(token[who], "POST", `/members/${members[i]}/contacts`, body);
    await with_("sara", 2, {
      channel: "WHATSAPP",
      result: "MESSAGE_SENT",
      note: "أرسلت له مواعيد الحصص.",
    });
    await with_("omar", 4, {
      channel: "VISIT",
      result: "ANSWERED",
      note: "سأل عن تجميد الاشتراك أسبوعين.",
    });
    const open = await prisma.lead.findMany({
      where: {
        branchId,
        status: { in: ["NEW", "CONTACTED"] },
        nextFollowUpAt: { lt: new Date() },
        assignedToId: { not: null },
      },
      take: 2,
    });
    for (const lead of open)
      await contact(lead.assignedToId === user.omar ? "omar" : "sara", lead, {
        channel: "CALL",
        result: "CALL_LATER",
        note: "مشغول الآن.",
        nextFollowUpAt: ago(-2, 17).toISOString(),
      });
  });

  // ---------- The weeks before ----------
  // Moments of the past cannot be written through the app, so this throwaway database gets the rows themselves.
  await part("the weeks before", async () => {
    const NAMES =
      "سليمان آدم|إيمان الزين|عثمان حامد|نجلاء بشرى|ياسين كرار|مها الطاهر|إبراهيم صديق|عبير الفكي|حاتم يعقوب|سلوى أبكر|معتز الريح|أميرة نصر|كمال الدين سعيد|وفاء تاج السر|أيمن خضر|شذى مبارك|عمار الضو|نسيبة جعفر|بكري العوض|رندا مكي|الصادق هارون|تهاني قسم السيد|منتصر بله|هويدا علي".split(
        "|",
      );
    const SOURCES = ["إنستغرام", "فيسبوك", "زيارة", "صديق"];
    const RESULTS = [
      "INTERESTED",
      "NO_ANSWER",
      "ANSWERED",
      "CALL_LATER",
      "VISIT_BOOKED",
      "MESSAGE_SENT",
      "NO_ANSWER",
      "NOT_INTERESTED",
      "ANSWERED",
      "WRONG_NUMBER",
    ];
    const WORDS = {
      INTERESTED: "مهتم بباقة ثلاثة أشهر.",
      ANSWERED: "سأل عن الأسعار والمواعيد.",
      CALL_LATER: "طلب الاتصال بعد المغرب.",
      VISIT_BOOKED: "حجز زيارة يوم السبت.",
      NOT_INTERESTED: "وجد نادياً أقرب إلى بيته.",
    };
    const CHANNELS = ["CALL", "CALL", "WHATSAPP", "CALL", "VISIT"];
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        "SET LOCAL session_replication_role = replica",
      );
      for (const [i, fullName] of NAMES.entries()) {
        const back = 31 - i;
        const who = i % 3 === 0 ? user.omar : user.sara;
        // The first ones have come further than the last ones.
        const end =
          i % 6 === 0
            ? "CONVERTED"
            : i % 6 === 3
              ? "LOST"
              : i % 6 === 1
                ? "TRIAL"
                : i % 6 === 5 && i > 12
                  ? "NEW"
                  : "CONTACTED";
        const late = i % 4 === 2 ? 2 : 0;
        const made = back - 1 - late;
        const lead = await tx.lead.create({
          data: {
            branchId,
            fullName,
            phone: `+2499000700${String(i).padStart(2, "0")}`,
            source: SOURCES[i % 4],
            status: end,
            assignedToId: who,
            createdById: who,
            createdAt: ago(back, 10),
            contactedAt: end === "NEW" ? null : ago(made, 12),
            trialAt: end === "TRIAL" || i % 12 === 0 ? ago(back - 4, 17) : null,
            convertedAt: end === "CONVERTED" ? ago(back - 6, 18) : null,
            lostAt: end === "LOST" ? ago(back - 5, 18) : null,
            nextFollowUpAt:
              end === "TRIAL" || end === "CONTACTED"
                ? ago(i % 5 === 1 ? 3 : -1 - (i % 4), 16)
                : end === "NEW"
                  ? ago(back - 1, 16)
                  : null,
          },
        });
        if (end === "NEW") continue;
        const rows = [
          { back: made, due: back - 1, result: RESULTS[i % 10] },
          ...(i % 2 === 0
            ? [{ back: made - 2, due: made - 2, result: RESULTS[(i + 3) % 10] }]
            : []),
        ];
        for (const [n, row] of rows.entries())
          await tx.leadFollowUp.create({
            data: {
              leadId: lead.id,
              note: WORDS[row.result] ?? "",
              channel: CHANNELS[(i + n) % 5],
              result: row.result,
              dueAt: ago(Math.max(row.due, 1), 16),
              createdById: who,
              createdAt: ago(Math.max(row.back, 1), 12 + (i % 6), 15),
            },
          });
      }
      for (let i = 0; i < 16; i += 1) {
        const due = 30 - i * 2;
        const who = i % 2 ? user.omar : user.sara;
        const late = i % 5 === 3 ? 1 : 0;
        const missed = i === 9 || i === 13;
        const result = RESULTS[(i * 3) % 10];
        await tx.memberFollowUp.create({
          data: {
            memberId: members[i % 7],
            branchId,
            dueAt: ago(Math.max(due, 1), 15),
            channel: CHANNELS[i % 5],
            note: "تذكير بتجديد الاشتراك",
            assignedToId: who,
            createdById: user.manager,
            createdAt: ago(due + 2, 9),
            planned: true,
            ...(missed
              ? {}
              : {
                  status: "DONE",
                  result,
                  outcome: WORDS[result] ?? null,
                  doneAt: ago(Math.max(due - late, 0), 9, 20),
                  doneById: who,
                }),
          },
        });
      }
    });
  });

  // ---------- The sales team ----------
  await part("targets with a bonus", () =>
    call(owner, "PUT", "/targets", {
      branchId,
      month,
      targets: [
        { sellerId: user.sara, amount: "150000.00", bonus: "7500.00" },
        {
          sellerId: user.omar,
          amount: "30000.00",
          counts: "SUBSCRIPTIONS",
          bonus: "3000.00",
        },
      ],
    }),
  );
  await part("sellers see the ranking", () =>
    call(owner, "PUT", "/screen-layouts/salesTeam", {
      columns: { rankingForSellers: "SHOWN" },
    }),
  );
  await part("somebody who stopped selling", async () => {
    const left = await prisma.user.create({
      data: {
        phone: "+249900000008",
        fullName: "نسرين آدم",
        passwordHash: await hashPassword(PASS),
        staffAssignments: { create: { role: "RECEPTIONIST", branchId } },
      },
    });
    const plan = await prisma.plan.findFirstOrThrow({
      where: { name: "شهر جيم" },
    });
    for (let i = 1; i <= 4; i += 1) {
      const member = await call(owner, "POST", "/members", {
        fullName: `عميل سابق ${i}`,
        phone: `+2499000800${String(i).padStart(2, "0")}`,
        homeBranchId: branchId,
      });
      await call(owner, "POST", "/subscriptions", {
        memberId: member.id,
        planId: plan.id,
        branchId,
        sellerId: left.id,
      });
      if (i < 3)
        await call(owner, "POST", `/members/${member.id}/follow-ups`, {
          dueAt: ago(-i, 15).toISOString(),
          channel: "CALL",
          assignedToId: left.id,
        });
    }
    for (const [i, fullName] of [
      "مأمون جبريل",
      "سامية حسين",
      "عادل بخيت",
    ].entries())
      await call(owner, "POST", "/leads", {
        branchId,
        fullName,
        phone: `+2499000810${String(i).padStart(2, "0")}`,
        source: "فيسبوك",
        assignedToId: left.id,
        nextFollowUpAt: ago(-3, 16).toISOString(),
      });
    await call(token.manager, "POST", "/sales-team/handover", {
      branchId,
      fromUserId: left.id,
      toUserIds: [user.sara, user.omar],
      parts: ["LEADS"],
      reason: "انتقلت إلى العمل الإداري.",
    });
    await prisma.staffAssignment.updateMany({
      where: { userId: left.id },
      data: { role: "TRAINER" },
    });
  });

  writeFileSync(process.env.IDS_FILE, JSON.stringify(ids, null, 1));
  console.log("sales added; parts with a problem:", ids.problems.length);
  await prisma.$disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
