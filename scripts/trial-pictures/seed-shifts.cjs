// Throwaway: made-up shift swaps and permits, for the pictures of SHIFT-SWAP-01. Never run it on a real database.
const { PrismaClient } = require("@prisma/client");
const { randomUUID } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");

const base = "http://127.0.0.1:4300";
const STAFF = "trial-staff-pass-1";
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
      "X-Forwarded-For": `10.5.${Math.floor(ip / 250)}.${ip++ % 250}`,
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
const at = (n, clock) => `${day(n)}T${clock}:00.000Z`;

(async () => {
  const who = {};
  for (const [key, phone] of [
    ["manager", "+249900000002"],
    ["sara", "+249900000003"],
    ["omar", "+249900000004"],
    ["coach", "+249900000005"],
    ["coach2", "+249900000006"],
  ]) {
    const token = (
      await call(null, "POST", "/auth/staff/login", {
        login: phone,
        password: STAFF,
      })
    ).accessToken;
    const profile = await prisma.employeeProfile.findFirstOrThrow({
      where: { user: { phone } },
    });
    who[key] = { token, id: profile.id };
  }
  const { manager, sara, omar, coach, coach2 } = who;
  const shift = async (person, n) =>
    (
      await prisma.employeeShift.findFirstOrThrow({
        where: {
          employeeProfileId: person.id,
          workDate: new Date(`${day(n)}T00:00:00.000Z`),
        },
      })
    ).id;
  const swap = (from, n, to, theirs, reason) =>
    Promise.all([
      shift(from, n),
      theirs === null ? null : shift(to, theirs),
    ]).then(([shiftId, colleagueShiftId]) =>
      call(from.token, "POST", "/hr/shift-swaps", {
        shiftId,
        colleagueId: to.id,
        colleagueShiftId,
        reason,
      }),
    );
  const answer = (person, one, accept, note) =>
    call(person.token, "POST", `/hr/shift-swaps/${one.id}/answer`, {
      accept,
      note,
    });
  const permit = async (by, person, n, body) =>
    call(by.token, "POST", "/hr/time-permits", {
      shiftId: await shift(person, n),
      ...body,
    });

  await part("limits", () =>
    call(manager.token, "PUT", "/hr/shifts/settings", {
      branchId,
      permitMaxMinutes: 180,
      permitsPerMonth: 3,
      swapNoticeHours: 12,
    }),
  );
  await part("the manager's own shift", async () => {
    const template = await prisma.shiftTemplate.findFirstOrThrow({
      where: { branchId, name: "الصباح" },
    });
    await call(manager.token, "POST", "/hr/shifts/assign", {
      branchId,
      templateId: template.id,
      employeeProfileIds: [manager.id],
      dates: [day(0), day(1), day(2)],
    });
  });
  await part("swap: approved", async () => {
    const one = await swap(sara, 5, coach2, 5, "موعد في الصباح لا يتأجل");
    await answer(coach2, one, true, "يناسبني الصباح.");
    await call(manager.token, "POST", `/hr/shift-swaps/${one.id}/approve`, {});
  });
  await part("swap: declined", async () => {
    const one = await swap(sara, 3, omar, null, "زيارة طبيب الأسنان");
    await answer(
      omar,
      one,
      false,
      "أعمل مساءً في اليوم نفسه، ولا أستطيع الورديتين.",
    );
  });
  await part("swap: waiting for the manager", async () => {
    const one = await swap(coach, 4, omar, 5, "دورة تدريبية في الصباح");
    await answer(omar, one, true);
  });
  await part("swap: waiting for the colleague", () =>
    swap(omar, 2, sara, 2, "مناسبة عائلية مساءً"),
  );
  await part("permits", async () => {
    await permit(sara, sara, 1, {
      kind: "LATE",
      toAt: at(1, "06:00"),
      reason: "توصيل ابني إلى المدرسة",
    });
    await permit(coach, coach, 1, {
      kind: "EARLY",
      fromAt: at(1, "10:30"),
      reason: "موعد في البنك",
    });
    await permit(manager, manager, 1, {
      kind: "OUT",
      fromAt: at(1, "08:00"),
      toAt: at(1, "09:00"),
      reason: "اجتماع مع المورد",
    });
    const out = await permit(omar, omar, 0, {
      kind: "OUT",
      fromAt: at(0, "14:00"),
      toAt: at(0, "15:00"),
      reason: "استلام طرد",
    });
    await call(manager.token, "POST", `/hr/time-permits/${out.id}/approve`, {});
    const early = await permit(omar, omar, 1, {
      kind: "EARLY",
      fromAt: at(1, "18:00"),
      reason: "سفر",
    });
    await call(manager.token, "POST", `/hr/time-permits/${early.id}/reject`, {
      note: "لا بديل في الاستقبال ذلك المساء.",
    });
    await permit(manager, omar, -1, {
      kind: "LATE",
      toAt: at(-1, "12:30"),
      reason: "تعطلت سيارته في الطريق",
    });
  });

  ids.omarProfile = omar.id;
  writeFileSync(process.env.IDS_FILE, JSON.stringify(ids, null, 1));
  console.log(
    "shift requests added; parts with a problem:",
    ids.problems.length,
  );
  await prisma.$disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
