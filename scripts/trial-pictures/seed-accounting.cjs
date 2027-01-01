// Throwaway: made-up accounts and team reviews, for the pictures of ACC-02 and REVIEWS-01. Never run it on a real database.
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
const now = new Date();
const monthOf = (by) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + by, 1))
    .toISOString()
    .slice(0, 7);
const on = (by, day) => `${monthOf(by)}-${String(day).padStart(2, "0")}`;
const today = now.toISOString().slice(0, 10);
const login = async (phone, password) =>
  (await call(null, "POST", "/auth/staff/login", { login: phone, password }))
    .accessToken;
// Nothing posted ever moves in the system itself; only this throwaway database does it, to have months to show.
const unguarded = (work) =>
  prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET LOCAL session_replication_role = replica");
    await work(tx);
  });
const moveEntry = (where, day) =>
  unguarded((tx) =>
    tx.journalEntry.updateMany({
      where,
      data: { postedAt: new Date(`${day}T10:00:00.000Z`) },
    }),
  );

(async () => {
  const STAFF = "trial-staff-pass-1";
  const owner = await login("+249900000001", "trial-owner-pass-1");
  const manager = await login("+249900000002", STAFF);
  const settings = (body) =>
    call(owner, "PUT", "/accounting/settings", { branchId, ...body });
  const journal = (who, entryDate, memo, lines, kind) =>
    call(who, "POST", "/accounting/journals", {
      branchId,
      entryDate,
      memo,
      ...(kind ? { kind } : {}),
      lines: lines.map(([accountCode, debit, credit, description]) => ({
        accountCode,
        ...(debit ? { debit } : {}),
        ...(credit ? { credit } : {}),
        ...(description ? { description } : {}),
      })),
    });
  const income = (who, receivedOn, accountCode, amount, method, payer, note) =>
    call(who, "POST", "/accounting/income", {
      branchId,
      accountCode,
      amount,
      method,
      receivedOn,
      payer,
      note,
      ...(method === "CASH"
        ? {}
        : { reference: `INC-${receivedOn.slice(5).replace("-", "")}` }),
    });

  await part("rights of the manager", () =>
    call(owner, "PUT", "/roles/BRANCH_MANAGER/permissions", {
      changes: [
        "accounting.read",
        "accounting.journal.create",
        "accounting.income.record",
      ].map((permission) => ({ permission, granted: true })),
      reason: "تجربة الصور",
    }),
  );
  await part("settings", () => settings({ backdateDays: 366 }));

  await part("the months before", async () => {
    const sales = await prisma.invoice.findMany({
      where: { branchId, issueDate: { lt: new Date(`${on(0, 1)}T00:00:00Z`) } },
      orderBy: { issueDate: "asc" },
    });
    const methods = ["BANK_TRANSFER", "CARD", "MOBILE_WALLET"];
    for (const [i, sale] of sales.entries()) {
      const day = sale.issueDate.toISOString().slice(0, 10);
      await moveEntry({ id: sale.journalEntryId }, day);
      const paid = await call(owner, "POST", "/payments", {
        memberId: sale.memberId,
        branchId,
        // The last of each five still owes half.
        amount: sale.total.times(i % 5 === 4 ? 0.5 : 1).toFixed(2),
        method: methods[i % 3],
        invoiceId: sale.id,
        reference: `TRX-2${String(i).padStart(3, "0")}`,
      });
      const { id } =
        paid.payment ??
        (paid.id
          ? paid
          : await prisma.payment.findFirstOrThrow({
              where: { memberId: sale.memberId },
            }));
      await moveEntry({ sourceType: "PAYMENT", sourceId: id }, day);
    }
  });
  await part("expenses of the months before", async () => {
    const categories = (
      await prisma.expenseCategory.findMany({ orderBy: { sortOrder: "asc" } })
    ).map((c) => c.id);
    for (const by of [-5, -4, -3, -2, -1])
      for (const [c, amount, payee, day] of [
        [0, "45000.00", "صاحب المبنى", 2],
        [1, `${7400 + by * -260}.00`, "شركة الكهرباء", 9],
        [2, `${3000 + by * by * 150}.00`, "فني الصيانة", 17],
      ]) {
        const spent = await call(owner, "POST", "/expenses", {
          branchId,
          categoryId: categories[c],
          amount,
          method: "BANK_TRANSFER",
          spentOn: today,
          payee,
          reference: `EXP-${by * -1}${c}`,
        });
        await moveEntry(
          { sourceType: "EXPENSE", sourceId: spent.id },
          on(by, day),
        );
        await unguarded((tx) =>
          tx.expense.updateMany({
            where: { id: spent.id },
            data: { spentOn: new Date(`${on(by, day)}T00:00:00.000Z`) },
          }),
        );
      }
  });

  await part("opening balances", () =>
    journal(
      owner,
      on(-5, 1),
      "أرصدة الفرع عند بدء العمل بالنظام",
      [
        ["1000", "15000.00"],
        ["1020", "350000.00"],
        ["1500", "900000.00", null, "أجهزة الصالة"],
        ["2300", null, "200000.00", "قرض الأجهزة"],
        ["2000", null, "30000.00"],
        ["3100", null, "800000.00"],
      ],
      "OPENING",
    ),
  );
  await part("accounts", async () => {
    await call(owner, "POST", "/accounting/accounts", {
      code: "1025",
      nameAr: "بنك النيل، حساب الرواتب",
      nameEn: "Nile Bank, payroll account",
      type: "ASSET",
      isCash: true,
    });
    await call(owner, "POST", "/accounting/accounts", {
      code: "5280",
      nameAr: "اشتراكات البرامج",
      nameEn: "Software",
      type: "EXPENSE",
    });
  });
  await part("journals", async () => {
    for (const by of [-5, -4, -3, -2, -1]) {
      await journal(owner, on(by, 28), "إهلاك الأجهزة والأثاث", [
        ["5310", "7500.00"],
        ["1500", null, "7500.00"],
      ]);
      await journal(owner, on(by, 25), "قسط قرض الأجهزة", [
        ["2300", "10000.00"],
        ["1020", null, "10000.00"],
      ]);
    }
    await journal(owner, on(-1, 30), "رسوم بنكية", [
      ["5300", "450.00"],
      ["1020", null, "450.00"],
    ]);
    await journal(owner, on(-1, 20), "مسحوبات المالك", [
      ["3200", "30000.00"],
      ["1020", null, "30000.00"],
    ]);
    await journal(owner, on(-1, 22), "تحويل إلى حساب الرواتب", [
      ["1025", "60000.00"],
      ["1020", null, "60000.00"],
    ]);
    const wrong = await journal(owner, on(-1, 15), "اشتراك برنامج التصميم", [
      ["5280", "9000.00"],
      ["1020", null, "9000.00"],
    ]);
    await call(owner, "POST", `/accounting/journals/${wrong.id}/reverse`, {
      reason: "سُجل المبلغ مرتين",
    });
  });
  await part("journals of the manager", async () => {
    const refused = await journal(manager, on(-1, 10), "مكافأة للفريق", [
      ["5290", "5000.00"],
      ["1020", null, "5000.00"],
    ]);
    await call(owner, "POST", `/accounting/journals/${refused.id}/reject`, {
      note: "تُسجل المكافآت في كشف الراتب.",
    });
    const taken = await journal(manager, on(-1, 11), "مواد نظافة", [
      ["5230", "800.00"],
      ["1020", null, "800.00"],
    ]);
    await call(manager, "POST", `/accounting/journals/${taken.id}/withdraw`);
    await journal(manager, on(-1, 29), "دفعة مقدمة لإيجار ثلاثة أشهر", [
      ["1200", "135000.00", null, "يناير إلى مارس"],
      ["1020", null, "135000.00", "تحويل بنكي"],
    ]);
    await journal(manager, today, "جهاز مشي جديد بالأجل", [
      ["1500", "180000.00", null, "جهاز مشي"],
      ["2000", null, "180000.00", "شركة الأجهزة الرياضية"],
    ]);
  });
  await part("other income", async () => {
    for (const by of [-5, -4, -3, -2, -1])
      await income(
        owner,
        on(by, 5),
        "4300",
        "15000.00",
        "BANK_TRANSFER",
        "كافيه النادي",
        "إيجار ركن المشروبات",
      );
    await income(
      owner,
      on(-1, 18),
      "4310",
      "40000.00",
      "BANK_TRANSFER",
      "شركة المياه",
      "رعاية بطولة الفرع",
    );
    const wrong = await income(
      manager,
      on(-1, 19),
      "4390",
      "2500.00",
      "MOBILE_WALLET",
      "عضو سابق",
      "بيع كراسي قديمة",
    );
    await call(owner, "POST", `/accounting/income/${wrong.id}/reverse`, {
      reason: "لم يصل المبلغ",
    });
    await income(
      manager,
      today,
      "4390",
      "1500.00",
      "CASH",
      "زائر",
      "بيع كراسي قديمة",
    );
  });
  await part("the other branch", async () => {
    const other = await prisma.branch.findFirstOrThrow({
      where: { code: "TRB" },
    });
    await call(owner, "POST", "/accounting/income", {
      branchId: other.id,
      accountCode: "4300",
      amount: "12000.00",
      method: "BANK_TRANSFER",
      receivedOn: today,
      reference: "INC-B1",
      payer: "محل الملابس الرياضية",
    });
  });
  await part("months", async () => {
    for (const by of [-5, -4, -3, -2])
      await call(owner, "POST", "/accounting/months/close", {
        branchId,
        month: monthOf(by),
      });
    await call(owner, "POST", "/accounting/months/reopen", {
      branchId,
      month: monthOf(-2),
      reason: "فاتورة كهرباء وصلت متأخرة",
    });
  });
  await part("settings as they start", () =>
    settings({ backdateDays: 31, autoCloseMonth: false }),
  );

  // ---------- Team reviews ----------
  await part("reviews", async () => {
    const sara = await login("+249900000003", STAFF);
    const criteria = await call(owner, "GET", "/hr/reviews/criteria");
    const items = criteria.criteria ?? criteria.items ?? criteria;
    const { rows } = await call(
      owner,
      "GET",
      `/hr/reviews?branchId=${branchId}&month=${monthOf(-1)}`,
    );
    const profile = (name) => {
      const row = rows.find((r) => r.employee.fullName === name);
      if (!row) throw new Error(`no ${name} among the month's people`);
      return row.employee.employeeProfileId;
    };
    const write = (who, name, by, scores, words, share = true) =>
      call(who, "PUT", "/hr/reviews", {
        branchId,
        month: monthOf(by),
        employeeProfileId: profile(name),
        scores: items
          .map((item, i) => ({
            criterionId: item.id,
            score: scores[i],
            ...(words.notes?.[i] ? { note: words.notes[i] } : {}),
          }))
          .filter((s) => s.score),
        strengths: words.strengths ?? null,
        improvements: words.improvements ?? null,
        privateNote: words.privateNote ?? null,
        share,
      });
    const short = {
      strengths: "ترحب بالأعضاء وتعرف أسماءهم.",
      improvements: "الوصول قبل الوردية بعشر دقائق.",
    };
    const SARA = "سارة خالد";
    const OMAR = "عمر الطيب";
    for (const [by, a, b] of [
      [-5, [3, 2, 3, 3, 3], [2, 3, 3, 2, 3]],
      [-4, [3, 3, 4, 3, 3], [3, 3, 3, 2, 3]],
      [-3, [4, 3, 4, 3, 4], [3, 2, 3, 3, 3]],
      [-2, [4, 3, 4, 4, 4], [3, 3, 4, 3, 3]],
    ]) {
      const one = await write(manager, SARA, by, a, short);
      await call(
        sara,
        "POST",
        `/hr/reviews/${one.id ?? one.review.id}/acknowledge`,
        {},
      );
      await write(manager, OMAR, by, b, {
        strengths: "يتابع العملاء المحتملين أولاً بأول.",
        improvements: "ترتيب مكتب الاستقبال.",
      });
    }
    const last = await write(manager, SARA, -1, [5, 3, 5, 4, 5], {
      strengths: "أنهت كل متابعات الشهر، وأعادت ثلاثة أعضاء انتهى اشتراكهم.",
      improvements:
        "تأخرت مرتين عن وردية الصباح. نتفق على تنبيه قبل الوردية بساعة.",
      privateNote: "مرشحة لمسؤولة الاستقبال.",
      notes: ["ثلاثة أعضاء شكروها بالاسم", "تأخرت مرتين"],
    });
    await call(
      sara,
      "POST",
      `/hr/reviews/${last.id ?? last.review.id}/acknowledge`,
      { reply: "شكراً، وسألتزم بموعد وردية الصباح." },
    );
    await write(manager, OMAR, -1, [3, 2, 4, 3, 3], {
      strengths: "يتابع العملاء المحتملين أولاً بأول.",
      improvements: "الغياب دون إشعار يترك الاستقبال فارغاً.",
      privateNote: "نراجع الإنذار بعد شهر.",
      notes: [null, "غياب يومين"],
    });
    await write(
      manager,
      "ياسر حسن",
      -1,
      [4, 5, 4],
      { strengths: "ملتزم بمواعيد الجلسات." },
      false,
    );
    await write(owner, "هالة عمر", -1, [4, 4, 5, 4, 4], {
      strengths: "تقود الفريق بهدوء وتحل الشكاوى في يومها.",
      improvements: "توزيع المهام قبل بداية الأسبوع.",
    });
  });

  writeFileSync(process.env.IDS_FILE, JSON.stringify(ids, null, 1));
  console.log("accounts and reviews added; problems:", ids.problems.length);
  await prisma.$disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
