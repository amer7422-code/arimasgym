// Throwaway: made-up WhatsApp conversations and months of points, for the pictures of WA-010 and POINTS-01. Never run it on
// a real database. Nothing here connects to WhatsApp: the rows are written as if it had.
const { PrismaClient } = require("@prisma/client");
const { randomUUID } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");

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
      "X-Forwarded-For": `10.11.${Math.floor(ip / 250)}.${ip++ % 250}`,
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
const minutesAgo = (n) => new Date(Date.now() - n * 60000);
const H = 60;
const D = 24 * 60;
const today = new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 10);
const monthOf = (by) => {
  const [y, m] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
const dbDate = (day) => new Date(`${day}T00:00:00.000Z`);
// A minute of the branch's day, which is two hours ahead of UTC.
const at = (day, minute) =>
  new Date(dbDate(day).getTime() + (minute - 120) * 60000);

(async () => {
  const owner = await login("+249900000001", "trial-owner-pass-1");
  const token = {};
  const user = {};
  const file = {};
  for (const [key, phone] of [
    ["manager", "+249900000002"],
    ["sara", "+249900000003"],
    ["omar", "+249900000004"],
    ["coach", "+249900000005"],
    ["coach2", "+249900000006"],
  ]) {
    token[key] = await login(phone);
    user[key] = (await prisma.user.findFirstOrThrow({ where: { phone } })).id;
    file[key] = (
      await prisma.employeeProfile.findFirstOrThrow({
        where: { userId: user[key] },
      })
    ).id;
  }

  // ---------- The WhatsApp inbox ----------
  await part("inbox on", () =>
    call(owner, "PUT", "/whatsapp/inbox/settings", {
      enabled: true,
      retentionDays: 90,
      replyMinutes: 60,
    }),
  );
  const number = {};
  await part("numbers", async () => {
    const add = async (label, status, branch) =>
      (
        await prisma.whatsappAccount.create({
          data: {
            label,
            status,
            branchId: branch,
            phoneNumber:
              status === "CONNECTED" ? "+249900090001" : "+249900090002",
            lastConnectedAt: minutesAgo(status === "CONNECTED" ? 5 : 3 * H),
          },
        })
      ).id;
    number.desk = await add("رقم الاستقبال", "CONNECTED", null);
    number.branch = await add("رقم فرع الرياض", "DISCONNECTED", branchId);
  });
  await part("a ready text", () =>
    call(owner, "POST", "/whatsapp/templates", {
      name: "ساعات العمل",
      category: "GENERAL",
      body: "أهلاً {name}، يفتح {branch_name} كل يوم من 6 صباحاً إلى 11 مساءً، والجمعة من 4 عصراً.",
    }),
  );

  // [minutes ago, who wrote, text, more]. "them" and "phone" are kept messages; a name or "auto" is what the app sent.
  const talk = async (phone, account, lines, more = {}) => {
    const kept = lines.filter(([, by]) => by === "them" || by === "phone");
    const last = lines.at(-1);
    const answered = lines.filter(([, by]) => by !== "them" && by !== "auto");
    const answeredAt = answered.length ? minutesAgo(answered.at(-1)[0]) : null;
    const waiting = lines.find(
      ([ago, by]) =>
        by === "them" && (!answeredAt || minutesAgo(ago) > answeredAt),
    );
    const one = await prisma.whatsappConversation.create({
      data: {
        accountId: number[account],
        phone,
        branchId,
        lastInboundAt: minutesAgo(
          lines.filter(([, by]) => by === "them").at(-1)[0],
        ),
        answeredAt,
        waitingSince:
          more.status === "CLOSED" || !waiting ? null : minutesAgo(waiting[0]),
        lastMessageAt: minutesAgo(last[0]),
        lastKind: last[3]?.kind ?? "TEXT",
        lastText: last[2]?.slice(0, 200) ?? null,
        lastFromUs: last[1] !== "them",
        createdAt: minutesAgo(lines[0][0]),
        ...more,
      },
    });
    await prisma.whatsappInboxMessage.createMany({
      data: kept.map(([ago, by, body, extra]) => ({
        conversationId: one.id,
        fromUs: by === "phone",
        kind: extra?.kind ?? "TEXT",
        body,
        providerMessageId: randomUUID(),
        at: minutesAgo(ago),
      })),
    });
    for (const [ago, by, body, extra] of lines)
      if (by !== "them" && by !== "phone")
        await prisma.whatsappMessage.create({
          data: {
            accountId: number[account],
            conversationId: by === "auto" ? null : one.id,
            toPhone: phone,
            consentKind: "SERVICE",
            source: by === "auto" ? "AUTOMATION" : "REPLY",
            body,
            status: extra?.status ?? "SENT",
            reason: extra?.reason ?? null,
            createdById: by === "auto" ? null : user[by],
            createdAt: minutesAgo(ago),
            sentAt: extra?.status ? null : minutesAgo(ago),
          },
        });
    return one.id;
  };
  const member = (i) => `+24990001000${i}`;
  await part("waiting: a member, for two hours", () =>
    talk(
      member(0),
      "desk",
      [
        [6 * D + 200, "auto", "مرحباً أحمد، سعداء بانضمامك إلى ARIMAS GYM."],
        [D + 320, "them", "السلام عليكم، متى تبدأ حصة اللياقة يوم السبت؟"],
        [
          D + 305,
          "sara",
          "وعليكم السلام أحمد، تبدأ الساعة 7 مساءً مع المدرب ياسر.",
        ],
        [D + 300, "them", "ممتاز، شكراً"],
        [
          D + 180,
          "auto",
          "أحمد، يتبقى على اشتراكك 3 أيام. نسعد بتجديدك من الاستقبال.",
        ],
        [140, "them", "هل الصالة مفتوحة يوم الجمعة صباحاً؟"],
        [138, "them", "وهذه صورة الإيصال القديم", { kind: "IMAGE" }],
      ],
      { assignedToId: user.sara },
    ),
  );
  await part("waiting: a lead", () =>
    talk("+249900020000", "desk", [
      [95, "them", "أريد أسعار الاشتراك الشهري ولثلاثة أشهر لو سمحتم"],
      [94, "them", "وهل يوجد وقت خاص للنساء؟"],
    ]),
  );
  await part("waiting: a voice message", () =>
    talk(member(1), "desk", [
      [2 * D, "them", "هل يمكن تجميد الاشتراك أسبوعين؟"],
      [2 * D - 30, "manager", "نعم يا منى، أرسلي لنا تاريخ البداية."],
      [22, "them", null, { kind: "AUDIO" }],
    ]),
  );
  await part("waiting: nobody knows who", () =>
    talk(
      "+249900095001",
      "desk",
      [[6, "them", "مساء الخير، أين موقع النادي؟ وكم سعر الحصة الواحدة؟"]],
      { branchId: null, contactName: "أبو ياسين" },
    ),
  );
  await part("open: answered from the phone", () =>
    talk(
      member(2),
      "desk",
      [
        [5 * H, "them", "نسيت حقيبتي في غرفة الملابس أمس"],
        [5 * H - 12, "phone", "وجدناها يا خالد، هي عند الاستقبال."],
      ],
      { assignedToId: user.omar },
    ),
  );
  await part("open: the number is not connected", () =>
    talk(
      member(5),
      "branch",
      [
        [7 * H, "them", "متى يبدأ الاشتراك الجديد؟"],
        [
          3 * H,
          "sara",
          "يبدأ من أول حضور يا إسراء.",
          { status: "HELD", reason: "ACCOUNT_DISCONNECTED" },
        ],
      ],
      { assignedToId: user.sara },
    ),
  );
  await part("open: one that could not be sent", () =>
    talk(
      member(6),
      "desk",
      [
        [D + 60, "them", "أرجو إرسال جدول الحصص"],
        [
          D + 20,
          "omar",
          "الجدول معلق في الاستقبال، وأرسله لك الآن.",
          { status: "FAILED", reason: "SEND_FAILED" },
        ],
        [D + 10, "omar", "حصص السبت والاثنين والأربعاء الساعة 7 مساءً."],
      ],
      { assignedToId: user.omar },
    ),
  );
  await part("open: wrote long ago, no consent", () =>
    talk(
      "+249900095002",
      "desk",
      [
        [3 * D + 40, "them", "هل عندكم تدريب للأطفال؟"],
        [3 * D + 10, "sara", "لدينا تدريب من عمر 12 سنة، مع ولي الأمر."],
        [3 * D, "them", "شكراً، أفكر وأرد عليكم"],
      ],
      { waitingSince: null, answeredAt: minutesAgo(3 * D - 5) },
    ),
  );
  await part("stopped", async () => {
    const phone = member(4);
    await talk(
      phone,
      "desk",
      [
        [4 * D, "auto", "مصطفى، اشتقنا إليك. ننتظرك هذا الأسبوع."],
        [4 * D - 50, "them", "إيقاف"],
      ],
      { status: "CLOSED", answeredAt: minutesAgo(4 * D - 60) },
    );
    const refused = { status: "REVOKED", source: "STOP_WORD" };
    for (const kind of ["SERVICE", "MARKETING"])
      await prisma.whatsappConsent.upsert({
        where: { phone_kind: { phone, kind } },
        update: refused,
        create: { phone, kind, ...refused },
      });
  });
  await part("closed, with a long history", () => {
    const lines = [];
    const pairs = [
      ["هل المسبح مفتوح اليوم؟", "نعم يا ريم، حتى العاشرة مساءً."],
      ["أريد موعداً مع المدربة ندى", "حجزنا لك الأحد الساعة 5 عصراً."],
      ["وصلت متأخرة ربع ساعة", "لا بأس، تنتظرك ندى."],
    ];
    for (let i = 20; i > 0; i -= 1) {
      const [asks, answer] = pairs[i % 3];
      const when = Math.round(i * 2.6 * D);
      lines.push([when, "them", asks]);
      lines.push([when - 12, i % 2 ? "sara" : "omar", answer]);
      lines.push([when - 15, "them", "شكراً"]);
    }
    return talk(member(3), "desk", lines, { status: "CLOSED" });
  });

  // ---------- Points ----------
  const values = { onTimeDay: 2, task: 3, target: 30, review: 25 };
  await part("points on", () =>
    call(owner, "PUT", "/hr/points/rules", { isActive: true, ...values }),
  );
  // As if they had started four months ago: a month that is over keeps the values it was counted with.
  await part("points of the months before", () =>
    prisma.staffPointRules.create({
      data: {
        month: dbDate(`${monthOf(-4)}-01`),
        isActive: true,
        ...values,
        updatedById: user.manager,
      },
    }),
  );
  await part("the days of the months before", async () => {
    const plan = {
      // Start, end, every which day late, every which day away.
      manager: [480, 960, 0, 0],
      sara: [360, 840, 11, 0],
      omar: [840, 1320, 6, 12],
      coach: [600, 1080, 0, 0],
      coach2: [600, 1080, 8, 19],
    };
    for (const [key, [from, to, late, away]] of Object.entries(plan)) {
      const taken = new Set(
        (
          await prisma.employeeShift.findMany({
            where: { employeeProfileId: file[key] },
            select: { workDate: true },
          })
        ).map((one) => one.workDate.toISOString().slice(0, 10)),
      );
      const shifts = [];
      const events = [];
      for (let by = -4; by < 0; by += 1)
        for (let n = 1; n <= 31; n += 1) {
          const day = `${monthOf(by)}-${String(n).padStart(2, "0")}`;
          const date = dbDate(day);
          if (date.toISOString().slice(0, 10) !== day) continue;
          // The months before had fewer planned days, and Friday is free.
          if (date.getUTCDay() === 5 || taken.has(day)) continue;
          if (n > 22 + by * -1 && by < -1) continue;
          shifts.push({
            employeeProfileId: file[key],
            branchId,
            workDate: date,
            name: from < 600 ? "الصباح" : from < 800 ? "الظهر" : "المساء",
            color: "#0ea5e9",
            startsAt: at(day, from),
            endsAt: at(day, to),
          });
          if (away && n % away === 0) continue;
          const came = late && n % late === 0 ? from + 28 : from - 4;
          for (const [type, minute] of [
            ["IN", came],
            ["OUT", to + 2],
          ])
            events.push({
              employeeProfileId: file[key],
              branchId,
              type,
              occurredAt: at(day, minute),
              source: "MANUAL",
              recordedById: user.manager,
            });
        }
      await prisma.employeeShift.createMany({ data: shifts });
      await prisma.employeeAttendanceEvent.createMany({ data: events });
    }
  });
  await part("tasks of the months before", async () => {
    const TITLES = [
      "ترتيب الأوزان بعد الذروة",
      "الاتصال بمن ينتهي اشتراكهم",
      "فحص غرف الملابس",
      "تجهيز قاعة الحصة",
      "جرد المشروبات",
      "تحديث لوحة المواعيد",
      "متابعة الشكاوى المفتوحة",
    ];
    const rows = [];
    const put = (key, by, done, missed) => {
      for (let i = 0; i < done + missed; i += 1) {
        const day = `${monthOf(by)}-${String(3 + i * 3).padStart(2, "0")}`;
        const ok = i < done;
        rows.push({
          branchId,
          title: TITLES[i % TITLES.length],
          status: ok ? "DONE" : "TODO",
          assignedToId: user[key],
          assignedAt: at(day, 480),
          dueOn: dbDate(day),
          closedAt: ok ? at(day, 900) : null,
          closedById: ok ? user[key] : null,
          createdById: user.manager,
          createdAt: at(day, 470),
        });
      }
    };
    for (const [by, sara, omar, coach, coach2] of [
      [-4, [3, 1], [2, 1], [2, 0], [1, 0]],
      [-3, [4, 0], [3, 1], [3, 0], [2, 1]],
      [-2, [5, 0], [3, 0], [4, 1], [2, 0]],
      [-1, [7, 0], [4, 1], [5, 0], [3, 1]],
    ]) {
      put("sara", by, ...sara);
      put("omar", by, ...omar);
      put("coach", by, ...coach);
      put("coach2", by, ...coach2);
    }
    await prisma.staffTask.createMany({ data: rows });
  });
  await part("badges of the month before", () =>
    prisma.staffPointAward.createMany({
      data: [
        ["sara", "CARE", 15, "أعادت ثلاثة أعضاء توقفوا عن الحضور."],
        ["coach", "TEAMWORK", 10, "غطى حصة زميلته مرتين."],
        ["omar", "THANKS", 0, "بقي حتى الإغلاق ليلة العطل."],
      ].map(([key, badge, points, reason], i) => ({
        branchId,
        employeeProfileId: file[key],
        month: dbDate(`${monthOf(-1)}-01`),
        badge,
        points,
        reason,
        givenById: user.manager,
        givenAt: at(`${monthOf(-1)}-${18 + i}`, 900),
      })),
    }),
  );
  await part("badges of this month", async () => {
    const give = (who, key, badge, points, reason) =>
      call(who, "POST", "/hr/points/awards", {
        branchId,
        employeeProfileId: file[key],
        badge,
        points,
        reason,
      });
    await give(
      token.manager,
      "coach2",
      "INITIATIVE",
      20,
      "رتبت حصة تجريبية للعضوات الجدد.",
    );
    await give(
      token.manager,
      "sara",
      "THANKS",
      5,
      "فتحت النادي مبكراً يوم رأس السنة.",
    );
    await give(
      owner,
      "manager",
      "TEAMWORK",
      10,
      "نسقت ورديات الأعياد دون نقص.",
    );
  });
  await part("the staff see the ranking", () =>
    call(owner, "PUT", "/screen-layouts/staffPoints", {
      columns: { rankForStaff: "SHOWN" },
    }),
  );
  // What the page says, to compare the pictures with.
  await part("check the sums", async () => {
    for (const by of [-1, 0]) {
      const month = await call(
        token.manager,
        "GET",
        `/hr/points?branchId=${branchId}&month=${monthOf(by)}`,
      );
      for (const row of month.people) {
        const sum =
          row.parts.onTimeDay +
          row.parts.task +
          row.parts.target +
          row.parts.review +
          row.given;
        console.log(
          "POINTS",
          month.month,
          row.rank,
          row.employee.fullName,
          JSON.stringify(row.work),
          JSON.stringify(row.parts),
          row.given,
          row.total,
          row.badges.join(),
        );
        if (sum !== row.total)
          throw new Error(
            `${row.employee.fullName}: ${sum} is not ${row.total}`,
          );
      }
    }
  });

  ids.coachProfile = file.coach;
  writeFileSync(process.env.IDS_FILE, JSON.stringify(ids, null, 1));
  console.log("inbox and points added; problems:", ids.problems.length);
  await prisma.$disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
