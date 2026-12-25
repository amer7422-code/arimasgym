// Throwaway: made-up team tasks, for the pictures of TASKS-01. Never run it on a real database.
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
// The club's day, two hours ahead of the machine's.
const day = (n) =>
  new Date(Date.now() + n * 86400000 + 7200000).toISOString().slice(0, 10);
const login = async (phone) =>
  (
    await call(null, "POST", "/auth/staff/login", {
      login: phone,
      password: STAFF,
    })
  ).accessToken;

(async () => {
  const manager = await login("+249900000002");
  const sara = await login("+249900000003");
  const omar = await login("+249900000004");
  const user = {};
  for (const [key, phone] of [
    ["manager", "+249900000002"],
    ["sara", "+249900000003"],
    ["omar", "+249900000004"],
    ["coach2", "+249900000006"],
  ])
    user[key] = (await prisma.user.findFirstOrThrow({ where: { phone } })).id;
  const add = (who, body) => call(who, "POST", "/tasks", { branchId, ...body });
  // The app refuses a day that has passed, so a late task is written for today and moved back.
  const late = (id, days) =>
    prisma.staffTask.update({
      where: { id },
      data: {
        dueOn: new Date(`${day(-days)}T00:00:00Z`),
        createdAt: new Date(Date.now() - (days + 2) * 86400000),
      },
    });
  const done = (who, id, note) =>
    call(who, "POST", `/tasks/${id}/status`, { status: "DONE", note });

  await part("tasks: late one with steps", async () => {
    const t = await add(manager, {
      title: "فحص أجهزة المشي قبل الذروة",
      details:
        "افحص الأجهزة الستة، واكتب رقم أي جهاز يتوقف. الفني يصل بعد المكالمة بيوم.",
      priority: "URGENT",
      assignedToId: user.omar,
      dueOn: day(0),
      steps: [
        "تشغيل كل جهاز خمس دقائق",
        "تنظيف الأحزمة",
        "الاتصال بفني الصيانة",
        "كتابة رقم الجهاز المتوقف",
      ],
    });
    for (const step of t.stepList.slice(0, 2))
      await call(omar, "POST", `/tasks/${t.id}/steps/${step.id}`, {
        done: true,
      });
    await call(omar, "POST", `/tasks/${t.id}/status`, {
      status: "IN_PROGRESS",
    });
    await call(manager, "POST", `/tasks/${t.id}/notes`, {
      note: "الجهاز رقم 3 متوقف منذ أمس، ابدأ به.",
    });
    await late(t.id, 1);
  });
  await part("tasks: today and later", async () => {
    await add(manager, {
      title: "فتح الصالة وتشغيل الإضاءة والتكييف",
      assignedToId: user.sara,
      dueOn: day(0),
      repeat: "DAILY",
      steps: ["فتح الباب الرئيسي", "الإضاءة والتكييف", "فحص جهاز الدخول"],
    });
    await add(manager, {
      title: "الاتصال بأحمد عن موعد التجديد",
      details: "يريد معرفة سعر ثلاثة أشهر.",
      assignedToId: user.sara,
      dueOn: day(0),
      memberId: members[0],
    });
    await add(manager, {
      title: "جرد مشروبات البيع",
      assignedToId: user.omar,
      dueOn: day(3),
      repeat: "WEEKLY",
    });
    await add(manager, {
      title: "تعليق إعلان مواعيد العيد",
      priority: "URGENT",
      dueOn: day(1),
    });
    await add(manager, {
      title:
        "ترتيب مناشف غرفة تبديل الملابس ووضع نسخة احتياطية في المخزن قرب الباب الخلفي",
      dueOn: day(5),
    });
    await add(manager, {
      title: "تجديد عقد شركة النظافة",
      assignedToId: user.manager,
      dueOn: day(24),
      repeat: "MONTHLY",
    });
    await add(manager, { title: "اقتراح مكان لأوزان النساء" });
    await add(sara, {
      title: "Print the new price list",
      assignedToId: user.sara,
      dueOn: day(2),
    });
  });
  await part("tasks: about a complaint", async () => {
    const about = await prisma.memberFeedback.findFirstOrThrow({
      where: { memberId: members[0] },
    });
    await add(manager, {
      title: "متابعة فني جهاز المشي رقم 3",
      assignedToId: user.omar,
      dueOn: day(1),
      feedbackId: about.id,
    });
  });
  await part("tasks: closed", async () => {
    const week = await add(manager, {
      title: "تعقيم الأوزان",
      assignedToId: user.sara,
      dueOn: day(0),
      repeat: "WEEKLY",
      steps: ["الأوزان الحرة", "الأجهزة"],
    });
    for (const step of week.stepList)
      await call(sara, "POST", `/tasks/${week.id}/steps/${step.id}`, {
        done: true,
      });
    await done(sara, week.id, "انتهيت قبل الذروة.");
    const card = await add(manager, {
      title: "تسليم بطاقة منى الجديدة",
      assignedToId: user.sara,
      dueOn: day(0),
      memberId: members[1],
    });
    await late(card.id, 2);
    await done(sara, card.id);
    const lamp = await add(manager, {
      title: "تغيير لمبة المدخل",
      assignedToId: user.omar,
      dueOn: day(0),
    });
    await done(omar, lamp.id);
    const off = await add(manager, {
      title: "حجز قاعة للاجتماع",
      assignedToId: user.coach2,
      dueOn: day(4),
    });
    await call(manager, "POST", `/tasks/${off.id}/status`, {
      status: "CANCELLED",
      note: "الاجتماع صار في الفرع.",
    });
  });

  writeFileSync(process.env.IDS_FILE, JSON.stringify(ids, null, 1));
  console.log("tasks added; parts with a problem:", ids.problems.length);
  await prisma.$disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
