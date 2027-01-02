// Throwaway: made-up duplicates, coupons, guides, trainers' files, sessions and targets, for the pictures of SMALL-01,
// TRN-FILE-01 and TRN-TARGETS-01. Never run it on a real database.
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
      "X-Forwarded-For": `10.12.${Math.floor(ip / 250)}.${ip++ % 250}`,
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
const today = new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 10);
const day = (n) =>
  new Date(Date.parse(`${today}T00:00:00Z`) + n * 86400000)
    .toISOString()
    .slice(0, 10);
const monthOf = (by) => {
  const [y, m] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
const dbDate = (d) => new Date(`${d}T00:00:00.000Z`);
// A minute of the branch's day, which is two hours ahead of UTC.
const at = (d, minute) =>
  new Date(dbDate(d).getTime() + (minute - 120) * 60000);

(async () => {
  const owner = await login("+249900000001", "trial-owner-pass-1");
  const sara = await login("+249900000003");
  const user = {};
  for (const [key, phone] of [
    ["owner", "+249900000001"],
    ["manager", "+249900000002"],
    ["coach", "+249900000005"],
    ["coach2", "+249900000006"],
  ])
    user[key] = (await prisma.user.findFirstOrThrow({ where: { phone } })).id;
  // A trainer who has no employee file, so a bonus has no payslip to go on.
  user.coach3 = (
    await prisma.user.create({
      data: {
        phone: "+249900000007",
        fullName: "سامي فضل",
        passwordHash: await hashPassword(PASS),
        staffAssignments: { create: { role: "TRAINER", branchId } },
      },
    })
  ).id;
  const { currency } = await prisma.branch.findUniqueOrThrow({
    where: { id: branchId },
  });
  const other = (
    await prisma.branch.findFirstOrThrow({ where: { code: "TRB" } })
  ).id;
  const planOf = async (name) =>
    (await prisma.plan.findFirstOrThrow({ where: { name } })).id;
  const month = await planOf("شهر جيم");
  const quarter = await planOf("ثلاثة أشهر جيم");
  const personal = await planOf("تدريب شخصي 12 جلسة");

  let phone = 0;
  const addMember = async (fullName, more = {}, home = branchId) => {
    phone += 1;
    const { id } = await call(owner, "POST", "/members", {
      fullName,
      phone: `+2499001200${String(phone).padStart(2, "0")}`,
      homeBranchId: home,
    });
    if (Object.keys(more).length)
      await prisma.member.update({ where: { id }, data: more });
    return id;
  };
  const sell = async (memberId, planId, more = {}) => {
    const sold = await call(owner, "POST", "/subscriptions", {
      memberId,
      planId,
      branchId,
      ...more,
    });
    return sold.id ?? sold.subscription?.id;
  };
  const pay = (memberId, amount, method = "CASH", more = {}) =>
    call(owner, "POST", "/payments", {
      memberId,
      branchId,
      amount,
      method,
      ...(method === "CASH" ? {} : { reference: "TRX-5001" }),
      ...more,
    });
  const runs = (id, from, to, more = {}) =>
    prisma.subscription.update({
      where: { id },
      data: { startDate: dbDate(from), endDate: dbDate(to), ...more },
    });

  // ---------- Members entered twice ----------
  await part("twice: one identity number", async () => {
    const birthDate = dbDate("1994-03-12");
    const first = await addMember("أسماء حمزة", {
      birthDate,
      identityType: "NATIONAL_ID",
      identityNumber: "119-4031-220",
    });
    await sell(first, month);
    const second = await addMember("اسماء حمزه", {
      birthDate,
      identityType: "OTHER",
      identityNumber: "119-4031-220",
      email: "asma@example.com",
      createdAt: at(day(-90), 600),
    });
    // The old file still owes for a month that is over.
    await runs(await sell(second, month), day(-80), day(-51));
  });
  await part("twice: one e-mail, two branches", async () => {
    await prisma.member.update({
      where: { id: members[1] },
      data: { email: "mona@example.com" },
    });
    await addMember("منى الحاج", { email: "mona@example.com" }, other);
  });
  await part("twice: one phone in two countries", async () => {
    await addMember("هشام الدرديري", { phone: "+249912300450" });
    const second = await addMember("هشام ع. الدرديري", {
      phone: "+211912300450",
      createdAt: at(day(-200), 700),
    });
    await prisma.accessDecision.createMany({
      data: [-190, -180, -171].map((n) => ({
        branchId,
        memberId: second,
        method: "MANUAL",
        result: "ALLOWED",
        reason: "OK",
        decidedAt: at(day(n), 1080),
      })),
    });
  });
  await part("twice: one name only", async () => {
    await addMember("محمد أحمد");
    await addMember("محمد احمد", {}, other);
  });
  await part("a merge that was done", async () => {
    const keep = await addMember("بشير مكي");
    const copy = await addMember("بشير مكى", {
      email: "bashir@example.com",
      birthDate: dbDate("1990-08-01"),
      createdAt: at(day(-60), 600),
    });
    const sub = await sell(copy, month);
    await pay(copy, "10000.00", "CASH", { subscriptionId: sub });
    await call(owner, "POST", "/members/merge", {
      keepId: keep,
      duplicateId: copy,
      reason: "سُجّل مرتين عند الانتقال إلى النظام الجديد.",
    });
    ids.keptFile = keep;
    ids.closedFile = copy;
  });
  await part("two subscriptions on the same days", async () => {
    const one = await addMember("عواطف بدري");
    await sell(one, month);
    await runs(await sell(one, month), day(12), day(41));
    const two = await addMember("مجدي شريف");
    await sell(two, month);
    await runs(
      await sell(two, personal, { trainerId: user.coach3 }),
      day(5),
      day(64),
    );
  });

  // ---------- Coupons ----------
  const coupon = (body) =>
    call(owner, "POST", "/coupons", { kind: "PERCENT", ...body });
  await part("coupons", async () => {
    await coupon({
      code: "NEWYEAR15",
      name: "عرض السنة الجديدة",
      value: "15",
      startsOn: day(-1),
      endsOn: day(20),
      maxUses: 40,
      maxPerMember: 1,
      note: "لمن يسأل عن العرض فقط.",
    });
    await coupon({
      code: "FRIEND5000",
      name: "خصم صديق العضو",
      kind: "AMOUNT",
      value: "5000",
      currency,
      planIds: [quarter, personal],
      branchIds: [branchId],
      combinable: true,
    });
    await coupon({
      code: "FIRST3",
      name: "أول ثلاثة مشتركين",
      value: "30",
      maxUses: 3,
      maxPerMember: 1,
      planIds: [month],
    });
    await coupon({
      code: "RAMADAN27",
      name: "عرض رمضان",
      value: "20",
      startsOn: day(37),
      endsOn: day(66),
    });
    const old = await coupon({
      code: "AUTUMN10",
      name: "عرض الخريف",
      value: "10",
      endsOn: day(5),
    });
    await coupon({
      code: "STAFF25",
      name: "أقارب الموظفين",
      value: "25",
      isActive: false,
    });
    for (const [fullName, code, plan] of [
      ["تسنيم الفاضل", "NEWYEAR15", quarter],
      ["عثمان ميرغني", "NEWYEAR15", month],
      ["آلاء حسين", "FRIEND5000", quarter],
      ["نزار الباقر", "FIRST3", month],
      ["وفاء سليمان", "FIRST3", month],
      ["حاتم عبد الله", "FIRST3", month],
      ["سوسن يعقوب", "AUTUMN10", month],
    ])
      await sell(await addMember(fullName), plan, { couponCode: code });
    await prisma.coupon.update({
      where: { id: old.id },
      data: { startsOn: dbDate(day(-95)), endsOn: dbDate(day(-12)) },
    });
  });

  // ---------- The how-to library ----------
  await part("guides", async () => {
    for (const [i, guide] of [
      {
        title: "فتح درج النقد وإغلاقه",
        section: "الاستقبال",
        body: "1. افتح «درج النقد» من القائمة.\n2. اكتب المبلغ الموجود في الدرج.\n3. في نهاية الوردية عُدّ النقد واكتبه قبل الإغلاق.\n\nإن ظهر فرق، اكتب سببه ولا تضف نقداً من عندك.",
      },
      {
        title: "تسجيل عضو جديد",
        section: "الاستقبال",
        body: "اسأل عن الاسم الكامل ورقم الهاتف أولاً. ابحث عنه قبل إضافته حتى لا يتكرر ملفه.",
        videoUrl: "https://videos.example.com/add-member",
      },
      {
        title: "بيع اشتراك بكوبون",
        section: "الاستقبال",
        videoUrl: "https://videos.example.com/coupon",
      },
      {
        title: "تسجيل جلسة تدريب",
        section: "المدربون",
        body: "اضغط «تمت» على الجلسة بعد انتهائها، فتُخصم من رصيد العضو مرة واحدة.",
      },
      {
        title: "ماذا تفعل عند إصابة عضو",
        section: "السلامة",
        body: "أوقف التمرين، واتصل بالإسعاف إن لزم، ثم أبلغ مدير الفرع واكتب ما حدث.",
      },
      {
        title: "سياسة الإجازات",
        body: "مسودة تُراجع قبل أن تظهر للفريق.",
        isPublished: false,
      },
    ].entries())
      await call(owner, "POST", "/guides", { sortOrder: i + 1, ...guide });
  });

  // ---------- The trainers' files ----------
  await part("trainers' files", async () => {
    for (const [key, specialities, bio, experienceSince] of [
      [
        "coach",
        ["بناء القوة", "تخسيس", "المبتدئون"],
        "يبدأ مع كل عضو بقياس بسيط، ثم خطة من ثلاثة أيام في الأسبوع.",
        2016,
      ],
      ["coach2", ["لياقة النساء", "بعد الإصابات"], null, 2019],
    ])
      await call(owner, "PUT", `/trainers/${user[key]}/profile`, {
        branchId,
        specialities,
        bio,
        experienceSince,
      });
    for (const [title, issuer, issuedOn, expiresOn] of [
      ["مدرب لياقة معتمد", "أكاديمية التدريب", day(-400), day(330)],
      ["الإسعافات الأولية", "مركز الإسعاف", day(-340), day(25)],
      ["تدريب الأحمال", "أكاديمية التدريب", day(-800), day(-35)],
      ["دورة التغذية الرياضية", null, day(-600), null],
    ])
      await call(owner, "POST", `/trainers/${user.coach}/certificates`, {
        branchId,
        title,
        issuer,
        issuedOn,
        expiresOn,
      });
  });

  // ---------- The members of the trainers ----------
  const last = monthOf(-1);
  const sub = {};
  const person = {};
  await part("personal training", async () => {
    for (const [key, fullName, trainer, old, now] of [
      // The one that ended last month, and the one that runs now.
      ["yousif", "يوسف التجاني", "coach", [`${last}-20`], [`${last}-21`, 48]],
      ["nour", "نور الهادي", "coach", [`${last}-12`], [`${last}-13`, 40]],
      ["zuhair", "زهير آدم", "coach", [`${last}-27`], null],
      ["imad", "عماد الدين صالح", "coach", null, [`${last}-10`, 37]],
      ["roua", "رؤى محمد", "coach2", [`${last}-15`], [`${last}-16`, 43]],
      ["may", "مي الطاهر", "coach2", [`${last}-22`], null],
      ["salma", "سلمى عبد الرحيم", "coach2", null, [`${last}-05`, 4]],
      ["babiker", "بابكر حسن", "coach3", null, [`${last}-02`, 29]],
    ]) {
      const memberId = await addMember(fullName);
      person[key] = memberId;
      const trainerId = user[trainer];
      if (old) {
        const id = await sell(memberId, personal, { trainerId });
        await runs(id, `${monthOf(-2)}-01`, old[0], {
          remainingTrainerSessions: 0,
          createdAt: at(`${monthOf(-2)}-01`, 600),
        });
        sub[`${key}Old`] = id;
      }
      if (now) {
        const id = await sell(memberId, personal, { trainerId });
        await runs(id, now[0], day(now[1]), { createdAt: at(now[0], 660) });
        await pay(memberId, "36000.00", "BANK_TRANSFER", {
          subscriptionId: id,
        });
        sub[key] = id;
      }
    }
    await sell(await addMember("فاطمة الزين"), personal);
  });

  // ---------- What was given, missed and cancelled ----------
  let n = 0;
  const given = async (trainer, subKey, d, minute, more = {}) => {
    const row = await prisma.subscription.findUniqueOrThrow({
      where: { id: sub[subKey] },
    });
    n += 1;
    const status = more.status ?? "DONE";
    const startsAt = at(d, minute);
    const session =
      status === "DONE"
        ? await prisma.trainerSessionConsumption.create({
            data: {
              subscriptionId: row.id,
              branchId,
              idempotencyKey: `pictures-session-${n}`,
              sourceType: "TRAINING_COMPLETED",
              sourceReference: user[trainer],
              createdAt: new Date(startsAt.getTime() + 55 * 60000),
            },
          })
        : null;
    if (session && row.remainingTrainerSessions > 0)
      await prisma.subscription.update({
        where: { id: row.id },
        data: { remainingTrainerSessions: { decrement: 1 } },
      });
    return prisma.trainerAppointment.create({
      data: {
        branchId,
        trainerId: user[trainer],
        memberId: row.memberId,
        subscriptionId: row.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 60 * 60000),
        status,
        sessionId: session?.id ?? null,
        createdById: user.manager,
        createdAt: at(d < today ? d : day(-1), 480),
        decidedById: status === "PLANNED" ? null : user[trainer],
        decidedAt:
          status === "PLANNED"
            ? null
            : new Date(startsAt.getTime() + 60 * 60000),
        reason: more.reason ?? null,
        note: more.note ?? null,
      },
    });
  };
  const inLast = (d) => `${last}-${String(d).padStart(2, "0")}`;
  await part("sessions of last month", async () => {
    // A trainer, whose sessions, on which days, at which hour.
    for (const [trainer, key, days, hour] of [
      ["coach", "yousifOld", [1, 3, 6, 8, 10, 13, 15, 17, 20], 18],
      ["coach", "yousif", [22, 24, 27, 29, 31], 18],
      ["coach", "nourOld", [2, 5, 7, 9, 12], 19],
      ["coach", "nour", [14, 16, 19, 21, 23, 28], 19],
      ["coach", "zuhairOld", [1, 5, 8, 12], 10],
      ["coach", "imad", [13, 20], 17],
      ["coach2", "rouaOld", [1, 3, 5, 8, 10, 12, 15], 9],
      ["coach2", "roua", [17, 19, 22, 24, 26, 29, 31], 9],
      ["coach2", "mayOld", [2, 7, 9, 14, 16, 21], 11],
      ["coach2", "salma", [6, 10, 13, 17, 20, 24, 27, 30], 17],
      ["coach3", "babiker", [3, 6, 8, 10, 13, 15, 17, 20, 22, 24], 20],
    ])
      for (const d of days) await given(trainer, key, inLast(d), hour * 60);
  });
  await part("missed and cancelled", async () => {
    const missed = { status: "MISSED" };
    await given("coach", "imad", inLast(17), 17 * 60, missed);
    ids.madeUp = (await given("coach", "nour", inLast(26), 19 * 60, missed)).id;
    await given("coach", "yousif", inLast(30), 18 * 60, missed);
    await given("coach2", "salma", inLast(28), 17 * 60, {
      ...missed,
      note: "اتصلت قبل الموعد بساعة.",
    });
    await given("coach2", "roua", `${today.slice(0, 7)}-01`, 9 * 60, missed);
    await given("coach", "imad", inLast(24), 17 * 60, {
      status: "CANCELLED",
      reason: "سفر العضو",
    });
    await given("coach3", "babiker", inLast(27), 20 * 60, {
      status: "CANCELLED",
      reason: "عطل في الكهرباء",
    });
  });
  await part("a session taken back", async () => {
    const wrong = await given("coach", "imad", inLast(27), 17 * 60);
    await prisma.trainerAppointment.update({
      where: { id: wrong.id },
      data: {
        status: "CANCELLED",
        sessionId: null,
        reason: "سُجلت على عضو آخر",
      },
    });
    await prisma.trainerSessionConsumption.create({
      data: {
        subscriptionId: sub.imad,
        branchId,
        idempotencyKey: `trainer-session-reversal:${wrong.sessionId}`,
        sourceType: "REVERSAL",
        sourceReference: wrong.sessionId,
        createdAt: at(inLast(28), 600),
      },
    });
  });
  await part("sessions of the months before", async () => {
    const rows = [];
    for (const [trainer, key, counts] of [
      ["coach", "yousifOld", [14, 19, 22, 26]],
      ["coach2", "rouaOld", [17, 21, 20, 23]],
      ["coach3", "babiker", [0, 0, 6, 9]],
    ])
      counts.forEach((count, i) => {
        const of = monthOf(i - 5);
        for (let k = 0; k < count; k += 1)
          rows.push({
            subscriptionId: sub[key],
            branchId,
            idempotencyKey: `pictures-before-${trainer}-${of}-${k}`,
            sourceType: "TRAINING_COMPLETED",
            sourceReference: user[trainer],
            createdAt: at(`${of}-${String(1 + k).padStart(2, "0")}`, 1080),
          });
      });
    await prisma.trainerSessionConsumption.createMany({ data: rows });
  });

  // ---------- Today and the days to come ----------
  await part("today", async () => {
    await given("coach", "yousif", day(-1), 18 * 60);
    await given("coach", "nour", today, 9 * 60);
    await given("coach", "imad", today, 11 * 60, { status: "PLANNED" });
    await given("coach", "yousif", today, 21 * 60 + 30, { status: "PLANNED" });
    await given("coach3", "babiker", today, 12 * 60, { status: "PLANNED" });
    for (const [key, minute] of [
      ["nour", 532],
      ["imad", 651],
    ])
      await prisma.accessDecision.create({
        data: {
          branchId,
          memberId: person[key],
          subscriptionId: sub[key],
          method: "MANUAL",
          result: "ALLOWED",
          reason: "OK",
          decidedAt: at(today, minute),
        },
      });
  });
  const plan = (key, n2, minute, more = {}) =>
    call(owner, "POST", "/trainers/appointments", {
      branchId,
      subscriptionId: sub[key],
      date: day(n2),
      minute,
      duration: 60,
      ...more,
    });
  await part("planned", async () => {
    await plan("yousif", 1, 18 * 60, { weeks: 3 });
    await plan("imad", 1, 17 * 60, { note: "قياس الوزن قبل الجلسة." });
    await plan("nour", 2, 19 * 60, { makeUpForId: ids.madeUp });
    await plan("nour", 3, 19 * 60);
    await plan("babiker", 2, 20 * 60, { weeks: 2 });
    await plan("roua", 5, 9 * 60, { weeks: 2 });
    await plan("imad", 5, 17 * 60, { duration: 45 });
  });

  // ---------- Targets ----------
  await part("targets of the months before", async () => {
    const rows = [];
    const put = (key, by, sessions, renewalPercent, bonus, note = null) =>
      rows.push({
        branchId,
        trainerId: user[key],
        month: dbDate(`${monthOf(by)}-01`),
        sessions,
        renewalPercent,
        bonus,
        currency,
        note,
        createdById: user.owner,
        updatedById: user.owner,
      });
    put("coach", -3, 20, null, null);
    put("coach", -2, 24, null, "15000.00");
    put("coach", -1, 28, 60, "20000.00");
    put("coach2", -2, 24, null, null);
    put("coach2", -1, 25, 70, "20000.00", "ركّزي على تجديد من ينتهي اشتراكه.");
    put("coach3", -1, 10, null, "8000.00");
    await prisma.trainerTarget.createMany({ data: rows });
  });
  await part("targets of this month", () =>
    call(owner, "PUT", "/trainer-targets", {
      branchId,
      month: monthOf(0),
      targets: [
        {
          trainerId: user.coach,
          sessions: 30,
          renewalPercent: 60,
          bonus: "20000.00",
          note: "ابدأ بمن تنتهي اشتراكاتهم هذا الشهر.",
        },
        {
          trainerId: user.coach2,
          sessions: 26,
          renewalPercent: null,
          bonus: "15000.00",
        },
      ],
    }),
  );
  await part("the month before is paid again", () =>
    call(owner, "POST", "/hr/payroll/periods/calculate", {
      branchId,
      year: Number(last.slice(0, 4)),
      month: Number(last.slice(5, 7)),
    }),
  );
  // What the pages say, to compare the pictures with.
  await part("check the sums", async () => {
    for (const of of [monthOf(-1), monthOf(0)]) {
      const answer = await call(
        owner,
        "GET",
        `/trainer-targets?branchId=${branchId}&month=${of}`,
      );
      for (const row of answer.trainers) {
        const report = await call(
          owner,
          "GET",
          `/trainers/${row.trainer.id}/report?branchId=${branchId}&month=${of}`,
        );
        console.log(
          "TARGET",
          of,
          row.trainer.name,
          JSON.stringify(row.done),
          JSON.stringify(row.progress),
          JSON.stringify(row.bonus),
          "REPORT",
          report.sessions,
          report.takenBack,
          report.done,
          report.missed,
          report.cancelled,
          report.ended,
          report.endedRenewed,
        );
        if (report.sessions !== row.done.sessions)
          throw new Error(`${row.trainer.name}: the two pages do not agree`);
      }
    }
  });

  // ---------- Ways of paying: last, because the payments above use them all ----------
  await part("payment ways", () =>
    call(owner, "PUT", "/payment-methods", {
      branchId,
      methods: [
        { method: "CARD", enabled: false, referenceRequired: false },
        { method: "BANK_TRANSFER", enabled: true, referenceRequired: true },
      ],
    }),
  );
  await part("the desk sees them", () =>
    call(sara, "GET", `/payment-methods?branchId=${branchId}`),
  );

  ids.trainer1 = user.coach;
  ids.trainer2 = user.coach2;
  ids.trainer3 = user.coach3;
  ids.trainee = person.nour;
  writeFileSync(process.env.IDS_FILE, JSON.stringify(ids, null, 1));
  console.log("small pages and trainers added; problems:", ids.problems.length);
  await prisma.$disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
