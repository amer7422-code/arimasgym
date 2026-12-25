// Throwaway: made-up people for the pictures of the four waiting sections. Never run it on a real database.
const { PrismaClient } = require("@prisma/client");
const { randomUUID } = require("node:crypto");
const { writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { hashPassword } = require(join(process.cwd(), "dist/auth/password"));

const base = "http://127.0.0.1:4300";
const OWNER = { login: "+249900000001", password: "trial-owner-pass-1" };
const PASS = "trial-staff-pass-1";
const prisma = new PrismaClient();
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
// One part that fails is written down and the others still get their data.
const problems = [];
async function part(name, work) {
  try {
    await work();
  } catch (e) {
    problems.push(`${name}: ${e.message}`);
    console.error("SEED PROBLEM", name, e.message);
  }
}
const day = (n) =>
  new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const login = async (who) =>
  (await call(null, "POST", "/auth/staff/login", who)).accessToken;
const rows = (page) =>
  Array.isArray(page) ? page : (page.items ?? page.data ?? page.rows);
const PDF = Buffer.from("%PDF-1.4 made-up file").toString("base64");
const file = (name) => ({
  name,
  contentType: "application/pdf",
  dataBase64: PDF,
});

(async () => {
  await prisma.user.updateMany({
    data: { mustChangePassword: false, fullName: "مالك النادي" },
  });
  const owner = await login(OWNER);
  const branchId = (
    await call(owner, "POST", "/branches", { code: "TRA", name: "فرع الرياض" })
  ).id;
  await call(owner, "POST", "/branches", { code: "TRB", name: "فرع النيل" });
  const user = {};
  const profile = {};
  for (const [key, phone, role, fullName, title] of [
    ["manager", "+249900000002", "BRANCH_MANAGER", "هالة عمر", "مديرة الفرع"],
    ["sara", "+249900000003", "RECEPTIONIST", "سارة خالد", "موظفة استقبال"],
    ["omar", "+249900000004", "RECEPTIONIST", "عمر الطيب", "موظف استقبال"],
    ["coach", "+249900000005", "TRAINER", "ياسر حسن", "مدرب لياقة"],
    ["coach2", "+249900000006", "TRAINER", "ندى إبراهيم", "مدربة لياقة"],
  ]) {
    user[key] = (
      await prisma.user.create({
        data: {
          phone,
          fullName,
          passwordHash: await hashPassword(PASS),
          staffAssignments: { create: { role, branchId } },
        },
      })
    ).id;
    profile[key] = (
      await call(owner, "POST", "/hr/employees", {
        userId: user[key],
        fullName,
        branchId,
        title,
        startsOn: "2026-01-01",
      })
    ).id;
  }
  const manager = await login({ login: "+249900000002", password: PASS });
  const sara = await login({ login: "+249900000003", password: PASS });

  const planId = (
    await call(owner, "POST", "/plans", {
      name: "شهر جيم",
      durationDays: 30,
      price: "10000.00",
      access: "HOME_BRANCH",
      branchId,
    })
  ).id;
  const members = [];
  for (const [i, fullName] of [
    "أحمد عبد الله",
    "منى الحاج",
    "خالد بابكر",
    "ريم صلاح",
    "مصطفى النور",
    "إسراء محجوب",
    "طارق عثمان",
    "هبة الأمين",
  ].entries()) {
    const m = await call(owner, "POST", "/members", {
      fullName,
      phone: `+24990001000${i}`,
      homeBranchId: branchId,
    });
    members.push(m.id);
    if (i < 7)
      await call(owner, "POST", "/subscriptions", {
        memberId: m.id,
        planId,
        branchId,
      });
  }

  await part("hiring", async () => {
    const trainer = await call(owner, "POST", "/hr/openings", {
      branchId,
      title: "مدرب لياقة",
      classification: "TRAINER",
      positions: 2,
      description: "خبرة سنتين على الأقل، ووردية مسائية.",
      closesOn: day(20),
    });
    const desk = await call(owner, "POST", "/hr/openings", {
      branchId,
      title: "موظف استقبال",
      positions: 1,
      closesOn: day(9),
    });
    for (const [i, [name, source, stage, rating, opening]] of [
      ["محمد إدريس", "فيسبوك", "INTERVIEW", 4, trainer],
      ["رانيا يوسف", "ترشيح موظف", "OFFER", 5, trainer],
      ["عبد الرحمن علي", "إعلان في النادي", null, null, trainer],
      ["سلمى الشيخ", "فيسبوك", "REJECTED", 2, trainer],
      ["نهى معتصم", "واتساب", null, null, desk],
      ["بدر الدين حسن", "فيسبوك", "INTERVIEW", 3, desk],
    ].entries()) {
      const a = await call(owner, "POST", "/hr/applicants", {
        openingId: opening.id,
        fullName: name,
        phone: `+24990005000${i}`,
        source,
        cv: file("cv.pdf"),
      });
      if (rating)
        await call(owner, "PATCH", `/hr/applicants/${a.id}`, { rating });
      if (stage)
        await call(owner, "POST", `/hr/applicants/${a.id}/stage`, {
          stage,
          ...(stage === "INTERVIEW"
            ? { interviewAt: `${day(3)}T10:00:00.000Z` }
            : {}),
          note: "بعد مكالمة هاتفية",
        });
    }
  });
  await part("documents", async () => {
    const types = [];
    for (const [nameAr, nameEn, hasExpiry] of [
      ["عقد العمل", "Contract", true],
      ["البطاقة الصحية", "Health card", true],
      ["صورة الهوية", "ID copy", false],
    ])
      types.push(
        await call(owner, "POST", "/hr/document-types", {
          nameAr,
          nameEn,
          isRequired: true,
          hasExpiry,
        }),
      );
    for (const [who, type, ends] of [
      ["sara", 0, day(200)],
      ["sara", 1, day(12)],
      ["sara", 2, null],
      ["omar", 0, day(-6)],
      ["coach", 0, day(150)],
      ["coach", 1, day(90)],
    ])
      await call(owner, "POST", "/hr/documents", {
        employeeProfileId: profile[who],
        typeId: types[type].id,
        issuedOn: "2026-01-01",
        ...(ends ? { expiresOn: ends } : {}),
        file: file("document.pdf"),
      });
  });
  await part("warnings", async () => {
    for (const [who, level, reason] of [
      ["sara", "VERBAL", "تأخر متكرر عن بداية الوردية"],
      ["omar", "WRITTEN", "غياب يومين دون إشعار"],
    ])
      await call(manager, "POST", "/hr/warnings", {
        branchId,
        employeeProfileId: profile[who],
        level,
        happenedOn: day(-4),
        reason,
        requiredAction: "الالتزام بمواعيد الوردية",
        endsOn: day(86),
      });
  });
  await part("training", async () => {
    const aid = await call(owner, "POST", "/hr/courses", {
      name: "الإسعافات الأولية",
      description: "أساسيات الإسعاف داخل صالة التدريب",
      validMonths: 12,
    });
    const care = await call(owner, "POST", "/hr/courses", {
      name: "خدمة العملاء",
      description: "استقبال الزوار والرد على الشكاوى",
    });
    await call(owner, "POST", "/hr/training", {
      branchId,
      courseId: aid.id,
      employeeProfileIds: [profile.sara, profile.coach, profile.coach2],
      dueOn: day(15),
    });
    await call(owner, "POST", "/hr/training", {
      branchId,
      courseId: care.id,
      employeeProfileIds: [profile.omar],
      dueOn: day(1),
    });
    const list = rows(
      await call(owner, "GET", `/hr/training?branchId=${branchId}`),
    );
    await call(owner, "POST", `/hr/training/${list[0].id}/complete`, {
      completedOn: day(-1),
      score: 92,
    });
  });
  await part("announcements", async () => {
    await call(owner, "POST", "/hr/announcements", {
      title: "اجتماع الفريق",
      body: "اجتماع يوم الأحد الساعة 9 صباحاً في قاعة الفرع. نراجع فيه جدول الورديات.",
      audience: [],
      mustRead: true,
      endsOn: day(10),
    });
    await call(owner, "POST", "/hr/announcements", {
      branchId,
      title: "صيانة أجهزة المشي",
      body: "تتوقف أجهزة المشي مساء الثلاثاء للصيانة.",
      audience: ["TRAINER"],
      mustRead: false,
    });
  });

  await part("workouts and meals", async () => {
    const exercises = rows(await call(owner, "GET", "/fitness/exercises"));
    const pick = (i) => exercises[i % exercises.length].id;
    const line = (dayNo, i, sets = 3, reps = "12") => ({
      dayNo,
      exerciseId: pick(i),
      sets,
      reps,
      weight: "20 كجم",
      restSeconds: 60,
    });
    const work = [
      line(1, 0),
      line(1, 4),
      line(1, 8),
      line(2, 11, 4, "10"),
      line(2, 14),
      line(3, 18),
      line(3, 22, 2, "15"),
    ];
    const meals = [];
    for (const [name, slot, calories, proteinG, carbsG, fatG, allergens] of [
      ["شوفان بالحليب والموز", "BREAKFAST", 420, 18, 62, 11, "حليب"],
      ["دجاج مشوي مع الأرز", "LUNCH", 610, 45, 68, 15, null],
      ["سلطة تونة", "DINNER", 380, 34, 18, 17, "سمك"],
      ["زبادي ومكسرات", "SNACK", 240, 12, 14, 15, "حليب، مكسرات"],
    ])
      meals.push(
        await call(owner, "POST", "/fitness/meals", {
          name,
          slot,
          calories,
          proteinG,
          carbsG,
          fatG,
          allergens,
          ingredients: "مكونات بسيطة من السوق",
        }),
      );
    const food = [1, 2].flatMap((dayNo) =>
      meals.map((m) => ({
        dayNo,
        mealId: m.id,
        slot: m.slot,
        amount: "حصة واحدة",
      })),
    );
    for (const [name, goal, weeks] of [
      ["قوة للمبتدئين", "بناء القوة", 6],
      ["نزول الوزن", "حرق الدهون", 8],
      ["لياقة عامة", "تحسين اللياقة", 4],
    ])
      await call(owner, "POST", "/fitness/templates", {
        kind: "WORKOUT",
        name,
        goal,
        days: 3,
        weeks,
        lines: work,
      });
    await call(owner, "POST", "/fitness/templates", {
      kind: "MEAL",
      name: "يومان متوازنان",
      goal: "ثبات الوزن",
      days: 2,
      weeks: 4,
      lines: food,
    });
    const plan = (memberId, kind, name, endsOn, lines, days, goal) =>
      call(owner, "POST", "/fitness/plans", {
        memberId,
        kind,
        name,
        goal,
        days,
        startsOn: day(-14),
        endsOn,
        lines,
      });
    await plan(
      members[0],
      "WORKOUT",
      "قوة للمبتدئين",
      day(28),
      work,
      3,
      "بناء القوة",
    );
    await plan(
      members[1],
      "WORKOUT",
      "نزول الوزن",
      day(4),
      work,
      3,
      "حرق الدهون",
    );
    await plan(
      members[2],
      "WORKOUT",
      "لياقة عامة",
      day(20),
      work,
      3,
      "تحسين اللياقة",
    );
    await plan(
      members[0],
      "MEAL",
      "يومان متوازنان",
      day(28),
      food,
      2,
      "ثبات الوزن",
    );
    await plan(
      members[3],
      "MEAL",
      "وجبات خفيفة",
      day(5),
      food.slice(0, 3),
      1,
      "نزول الوزن",
    );
  });

  await part("leads", async () => {
    for (const [i, [fullName, source, status, next, who]] of [
      ["ليلى مأمون", "إنستغرام", null, 1, "sara"],
      ["حسام فضل", "فيسبوك", "CONTACTED", -1, "sara"],
      ["آمنة سيد", "زيارة", "TRIAL", 2, "omar"],
      ["وليد جابر", "إنستغرام", null, 3, null],
      ["سحر عوض", "صديق", "CONTACTED", 0, "omar"],
      ["ماجد الفاتح", "فيسبوك", "LOST", null, "sara"],
      ["دعاء كمال", "زيارة", null, null, null],
      ["أنس بشير", "صديق", "TRIAL", 5, "sara"],
      ["هاجر عبد القادر", "إنستغرام", null, 6, "omar"],
    ].entries()) {
      const lead = await call(owner, "POST", "/leads", {
        branchId,
        fullName,
        phone: `+24990002000${i}`,
        source,
        notes: "يسأل عن الاشتراك الشهري",
        ...(next === null ? {} : { nextFollowUpAt: `${day(next)}T15:00:00Z` }),
        ...(who ? { assignedToId: user[who] } : {}),
      });
      if (status) await call(owner, "PATCH", `/leads/${lead.id}`, { status });
      if (i === 7)
        await call(owner, "POST", `/leads/${lead.id}/convert`, {
          gender: "MALE",
        });
    }
  });

  await part("complaints", async () => {
    const add = (body) =>
      call(sara, "POST", "/feedback", { branchId, ...body });
    const a = await add({
      kind: "COMPLAINT",
      category: "EQUIPMENT",
      priority: "URGENT",
      memberId: members[0],
      details: "جهاز المشي رقم 3 متوقف منذ أسبوع، وأنتظر دوري كل يوم.",
    });
    const b = await add({
      kind: "COMPLAINT",
      category: "CLEANLINESS",
      contactName: "زائر",
      contactPhone: "+249900040001",
      details: "غرفة تبديل الملابس تحتاج تنظيفاً مساءً.",
    });
    await add({
      kind: "SUGGESTION",
      category: "TRAINING",
      memberId: members[1],
      details: "حصة إضافية للنساء يوم السبت مساءً.",
    });
    await add({
      kind: "COMPLAINT",
      category: "CROWDING",
      memberId: members[2],
      details: "الصالة مزدحمة بين السابعة والتاسعة.",
    });
    const e = await add({
      kind: "COMPLAINT",
      category: "PAYMENT",
      memberId: members[4],
      details: "لم يصلني إيصال الدفعة الأخيرة.",
    });
    await call(manager, "POST", `/feedback/${a.id}/assign`, {
      assignedToId: user.omar,
    });
    await call(manager, "PATCH", `/feedback/${a.id}`, { dueOn: day(2) });
    await call(manager, "POST", `/feedback/${a.id}/notes`, {
      note: "تواصلنا مع فني الصيانة، ويصل غداً.",
    });
    await call(manager, "POST", `/feedback/${b.id}/assign`, {
      assignedToId: user.sara,
    });
    await call(manager, "POST", `/feedback/${e.id}/status`, {
      status: "RESOLVED",
      note: "أرسلنا الإيصال إلى هاتفك.",
    });
    await call(manager, "POST", `/feedback/${e.id}/rating`, { rating: 5 });
  });

  writeFileSync(
    process.env.IDS_FILE,
    JSON.stringify({ branchId, members, problems }, null, 1),
  );
  console.log("seeded; parts with a problem:", problems.length);
  await prisma.$disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
