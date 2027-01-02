import { ApiError } from "../../api/client";
import { formatDate } from "../../shared/formatters";
import type { StatusBadgeProps } from "../../shared/ui/Controls";
import { FINANCE_REFUSALS } from "../finance/financeRefusals";
import { csvText } from "../hr/staffScreensShared";
import { cents, fromCents, localeOf, say } from "../targets/targetsShared";
import { memoText } from "./entryNotes";

// ACC-02: the shapes of the /accounting routes and the words their screens share. Shapes follow docs/openapi.json. Every
// figure comes from the server; the browser only draws it, and adds up a journal while it is being written.

export type AccountType =
  "ASSET" | "LIABILITY" | "EQUITY" | "REVENUE" | "EXPENSE";
export type AccountName = { code: string; nameAr: string; nameEn: string };
export type IncomeMethod = "CASH" | "CARD" | "BANK_TRANSFER" | "MOBILE_WALLET";
type Person = { id: string; name: string | null };
type Result = { revenue: string; expenses: string; net: string };
type Page<T> = { items: T[]; total: number; page: number; pageSize: number };

export type AccountingSettings = {
  branchId: string;
  currency: string;
  journalsEnabled: boolean;
  secondPersonRequired: boolean;
  backdateDays: number;
  incomeEnabled: boolean;
  incomeReferenceRequired: boolean;
  autoCloseMonth: boolean;
  closeAfterDays: number;
};

export type AccountingOptions = AccountingSettings & {
  today: string;
  drawerOpen: boolean;
  postsAtOnce: boolean;
  closedUntil: string | null;
  hasOpeningBalances: boolean;
  accounts: (AccountName & { type: AccountType })[];
  incomeAccounts: AccountName[];
  can: {
    createJournal: boolean;
    recordIncome: boolean;
    closeMonth: boolean;
    reopenMonth: boolean;
    manageAccounts: boolean;
  };
};

export type Account = AccountName & {
  type: AccountType;
  parentCode: string | null;
  isHeading: boolean;
  isCash: boolean;
  isSystem: boolean;
  isActive: boolean;
  balances: { currency: string; amount: string }[];
};

export type OverviewCurrency = {
  currency: string;
  month: Result;
  previousMonth: Result;
  cash: (AccountName & { amount: string })[];
  cashTotal: string;
  receivables: string;
  payables: string;
  trend: (Result & { month: string })[];
};
export type Overview = {
  month: string;
  today: string;
  currencies: OverviewCurrency[];
  journalsWaiting: number;
  monthToClose: string | null;
  closedUntil: string | null;
};

export type EntryLink =
  | { kind: "member"; memberId: string }
  | { kind: "expenses" }
  | { kind: "payroll" }
  | { kind: "advances" }
  | { kind: "cash" }
  | { kind: "invoices" }
  | { kind: "journals" }
  | { kind: "income" }
  | { kind: "assets" }
  | { kind: "bank" };
export type Entry = {
  id: string;
  branchId: string;
  branchName: string;
  day: string;
  postedAt: string;
  sourceType: string;
  sourceId: string | null;
  memo: string | null;
  currency: string;
  total: string;
  createdBy: Person | null;
  reversalOfId: string | null;
  reversedById: string | null;
};
export type EntryPage = Page<Entry>;
export type EntryDetail = Entry & {
  lines: (AccountName & {
    id: string;
    debit: string;
    credit: string;
    member: Person | null;
  })[];
  link: EntryLink | null;
};

export type LedgerRow = {
  entryId: string;
  day: string;
  branchName: string;
  sourceType: string;
  memo: string | null;
  debit: string;
  credit: string;
  balance: string;
};
export type Ledger = Page<LedgerRow> & {
  account: AccountName & { type: AccountType };
  currency: string;
  currencies: string[];
  from: string;
  to: string;
  opening: string;
  debit: string;
  credit: string;
  closing: string;
};

type TrialSides = {
  openingDebit: string;
  openingCredit: string;
  debit: string;
  credit: string;
  closingDebit: string;
  closingCredit: string;
};
export type TrialRow = AccountName & TrialSides & { type: AccountType };
export type TrialBalance = {
  from: string;
  to: string;
  currencies: {
    currency: string;
    rows: TrialRow[];
    totals: TrialSides;
    balanced: boolean;
  }[];
};
export type StatementRow = AccountName & { amount: string; previous: string };
export type IncomeStatement = {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  currencies: {
    currency: string;
    revenue: StatementRow[];
    expenses: StatementRow[];
    totals: Result;
    previous: Result;
  }[];
};
type Amounts = (AccountName & { amount: string })[];
export type BalanceSheet = {
  asOf: string;
  currencies: {
    currency: string;
    assets: Amounts;
    liabilities: Amounts;
    equity: Amounts;
    earlierResult: string;
    yearResult: string;
    totals: { assets: string; liabilities: string; equity: string };
    balanced: boolean;
  }[];
};
export type CashFlow = {
  from: string;
  to: string;
  currencies: {
    currency: string;
    opening: string;
    operating: Amounts;
    investing: Amounts;
    financing: Amounts;
    totals: {
      operating: string;
      investing: string;
      financing: string;
      net: string;
    };
    closing: string;
  }[];
};

export type JournalKind = "GENERAL" | "OPENING";
export type JournalStatus =
  "PENDING" | "POSTED" | "REJECTED" | "CANCELLED" | "REVERSED";
export type Journal = {
  id: string;
  journalNo: string;
  kind: JournalKind;
  branchId: string;
  branchName: string;
  entryDate: string;
  memo: string;
  currency: string;
  total: string;
  status: JournalStatus;
  lines: (AccountName & {
    debit: string;
    credit: string;
    description: string | null;
  })[];
  requestedBy: Person;
  requestedAt: string;
  decidedBy: Person | null;
  decidedAt: string | null;
  decisionNote: string | null;
  entryId: string | null;
  reversedBy: Person | null;
  reversedAt: string | null;
  reversalReason: string | null;
  reversalEntryId: string | null;
  actions: {
    approve: boolean;
    reject: boolean;
    withdraw: boolean;
    reverse: boolean;
  };
};
export type JournalPage = Page<Journal> & { pendingCount: number };

export type Income = {
  id: string;
  incomeNo: string;
  branchId: string;
  branchName: string;
  account: AccountName;
  amount: string;
  currency: string;
  method: IncomeMethod;
  payer: string | null;
  reference: string | null;
  note: string | null;
  receivedOn: string;
  status: "POSTED" | "REVERSED";
  recordedBy: Person;
  recordedAt: string;
  entryId: string;
  reversedBy: Person | null;
  reversedAt: string | null;
  reversalReason: string | null;
  actions: { reverse: boolean };
};
export type IncomeTotal = AccountName & {
  currency: string;
  amount: string;
  count: number;
};
export type IncomePage = Page<Income> & { totals: IncomeTotal[] };

export type MonthState = "FUTURE" | "CURRENT" | "OPEN" | "CLOSED" | "OTHER";
export type Month = {
  month: string;
  state: MonthState;
  entries: number;
  journalsWaiting: number;
  results: (Result & { currency: string })[];
  closedAt: string | null;
  closedBy: Person | null;
  automatic: boolean;
  note: string | null;
  reopenedAt: string | null;
  reopenReason: string | null;
  actions: { close: boolean; reopen: boolean };
};
/** The months of a year worth a line: none to come, and none before the first that has something in it. */
export function monthsToShow(months: readonly Month[]): Month[] {
  const begun = months.filter((one) => one.state !== "FUTURE");
  const first = begun.findIndex(
    (one) =>
      one.state !== "OPEN" ||
      one.entries > 0 ||
      one.journalsWaiting > 0 ||
      one.actions.close,
  );
  return first < 0 ? [] : begun.slice(first);
}
export type Months = {
  branchId: string;
  branchName: string;
  year: number;
  months: Month[];
  monthToClose: string | null;
  autoCloseMonth: boolean;
  closeAfterDays: number;
};

// ---------- Words ----------

type Label = { ar: string; en: string };
type Tone = NonNullable<StatusBadgeProps["tone"]>;

export const ACCOUNT_TYPES: Record<AccountType, Label> = {
  ASSET: { ar: "الأصول", en: "Assets" },
  LIABILITY: { ar: "الالتزامات", en: "Liabilities" },
  EQUITY: { ar: "حقوق الملكية", en: "Equity" },
  REVENUE: { ar: "الإيرادات", en: "Revenue" },
  EXPENSE: { ar: "المصروفات", en: "Expenses" },
};
export const TYPE_ORDER = Object.keys(ACCOUNT_TYPES) as AccountType[];

export const JOURNAL_STATUS: Record<JournalStatus, Label & { tone: Tone }> = {
  PENDING: {
    ar: "بانتظار الموافقة",
    en: "Waiting for approval",
    tone: "warning",
  },
  POSTED: { ar: "مرحّل", en: "Posted", tone: "success" },
  REJECTED: { ar: "مرفوض", en: "Rejected", tone: "danger" },
  CANCELLED: { ar: "مسحوب", en: "Withdrawn", tone: "neutral" },
  REVERSED: { ar: "مُلغى بقيد عكسي", en: "Reversed", tone: "neutral" },
};
export const JOURNAL_STATUSES = Object.keys(JOURNAL_STATUS) as JournalStatus[];

export const INCOME_METHODS: IncomeMethod[] = [
  "CASH",
  "CARD",
  "BANK_TRANSFER",
  "MOBILE_WALLET",
];

export const MONTH_STATES: Record<
  MonthState,
  Label & { tone: Tone; key: string }
> = {
  FUTURE: {
    ar: "لم يبدأ",
    en: "Not started",
    tone: "neutral",
    key: "UPCOMING",
  },
  CURRENT: {
    ar: "الشهر الجاري",
    en: "Running",
    tone: "info",
    key: "IN_PROGRESS",
  },
  OPEN: { ar: "مفتوح", en: "Open", tone: "warning", key: "OPEN" },
  CLOSED: { ar: "مغلق", en: "Closed", tone: "success", key: "CLOSED" },
  OTHER: {
    ar: "ضمن فترة بتواريخ أخرى",
    en: "In a period of other dates",
    tone: "neutral",
    key: "SCHEDULED",
  },
};

/** What made an entry. An unknown one keeps the code it came with. */
const SOURCES: Record<string, Label> = {
  SUBSCRIPTION_SALE: { ar: "بيع اشتراك", en: "Subscription sale" },
  INVOICE: { ar: "فاتورة", en: "Invoice" },
  PAYMENT: { ar: "دفعة", en: "Payment" },
  REFUND: { ar: "استرداد", en: "Refund" },
  CREDIT_NOTE: { ar: "إشعار دائن", en: "Credit note" },
  CASH_OVER_SHORT: { ar: "فرق الخزينة", en: "Cash over or short" },
  EXPENSE: { ar: "مصروف", en: "Expense" },
  EXPENSE_REVERSAL: { ar: "إلغاء مصروف", en: "Expense reversed" },
  PAYROLL_ACCRUAL: { ar: "استحقاق رواتب", en: "Payroll due" },
  PAYROLL_PAYMENT: { ar: "صرف رواتب", en: "Payroll paid" },
  SALARY_ADVANCE: { ar: "صرف سلفة موظف", en: "Salary advance paid" },
  SALARY_ADVANCE_RETURN: {
    ar: "إعادة سلفة موظف",
    en: "Salary advance given back",
  },
  OPENING_BALANCE: { ar: "رصيد سابق لعضو", en: "A member's earlier balance" },
  SUBSCRIPTION_CHANGE_FEE: { ar: "رسوم تغيير باقة", en: "Package change fee" },
  SUBSCRIPTION_CHANGE_CREDIT: {
    ar: "رصيد تغيير باقة",
    en: "Package change credit",
  },
  SUBSCRIPTION_TRANSFER_FEE: {
    ar: "رسوم تحويل اشتراك",
    en: "Subscription transfer fee",
  },
  SUBSCRIPTION_CANCEL: { ar: "إلغاء اشتراك", en: "Subscription cancelled" },
  SUBSCRIPTION_CANCEL_CREDIT: {
    ar: "رصيد إلغاء اشتراك",
    en: "Cancellation credit",
  },
  SUBSCRIPTION_CANCEL_FEE: {
    ar: "رسوم إلغاء اشتراك",
    en: "Cancellation fee",
  },
  // FIN-PAGES-01.
  ASSET_ADDED: { ar: "أصل دخل الدفاتر", en: "Asset added" },
  ASSET_REMOVED: { ar: "حذف أصل", en: "Asset removed" },
  ASSET_DISPOSAL: { ar: "بيع أصل أو استبعاده", en: "Asset sold or written off" },
  ASSET_DISPOSAL_REVERSAL: {
    ar: "إلغاء بيع أصل أو استبعاده",
    en: "Sale or write-off taken back",
  },
  DEPRECIATION: { ar: "إهلاك شهر", en: "Depreciation of a month" },
  DEPRECIATION_REVERSAL: {
    ar: "إلغاء إهلاك شهر",
    en: "Depreciation taken back",
  },
  BANK_CHARGE: { ar: "رسوم بنكية", en: "Bank charge" },
  BANK_CHARGE_REVERSAL: {
    ar: "إلغاء رسوم بنكية",
    en: "Bank charge taken back",
  },
  MANUAL_JOURNAL: { ar: "قيد يدوي", en: "Manual journal" },
  MANUAL_JOURNAL_REVERSAL: {
    ar: "إلغاء قيد يدوي",
    en: "Manual journal reversed",
  },
  OTHER_INCOME: { ar: "إيراد آخر", en: "Other income" },
  OTHER_INCOME_REVERSAL: {
    ar: "إلغاء إيراد آخر",
    en: "Other income reversed",
  },
};
export const SOURCE_KEYS = Object.keys(SOURCES);

export function sourceText(source: string, isArabic: boolean): string {
  const known = SOURCES[source];
  return known ? say(known, isArabic) : source;
}

export const accountText = (account: AccountName, isArabic: boolean): string =>
  isArabic ? account.nameAr : account.nameEn;

export const personText = (person: Person | null, isArabic: boolean): string =>
  person?.name ?? (isArabic ? "غير معروف" : "Unknown");

/** A day as 05/01/2027. */
export const dayText = (day: string, isArabic: boolean): string =>
  formatDate(`${day}T00:00:00Z`, localeOf(isArabic), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });

export const isZero = (amount: string): boolean => Number(amount) === 0;

// ---------- Days ----------

export function shiftDay(day: string, by: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

export type Range = { from: string; to: string };
export type Period = "month" | "lastMonth" | "quarter" | "year" | "lastYear";
export const PERIODS: Record<Period, Label> = {
  month: { ar: "هذا الشهر", en: "This month" },
  lastMonth: { ar: "الشهر السابق", en: "Last month" },
  quarter: { ar: "هذا الربع", en: "This quarter" },
  year: { ar: "هذه السنة", en: "This year" },
  lastYear: { ar: "السنة السابقة", en: "Last year" },
};
export const PERIOD_KEYS = Object.keys(PERIODS) as Period[];

/** The days of a ready-made period. One that is not over yet ends today. */
export function periodRange(period: Period, today: string): Range {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const first = (ofYear: number, ofMonth: number) =>
    new Date(Date.UTC(ofYear, ofMonth - 1, 1)).toISOString().slice(0, 10);
  switch (period) {
    case "month":
      return { from: first(year, month), to: today };
    case "lastMonth":
      return {
        from: first(year, month - 1),
        to: shiftDay(first(year, month), -1),
      };
    case "quarter":
      return { from: first(year, month - ((month - 1) % 3)), to: today };
    case "year":
      return { from: first(year, 1), to: today };
    case "lastYear":
      return { from: first(year - 1, 1), to: `${year - 1}-12-31` };
  }
}

/** The ready-made period these days are, or null for days a person chose. */
export function periodOf(range: Range, today: string): Period | null {
  return (
    PERIOD_KEYS.find((period) => {
      const own = periodRange(period, today);
      return own.from === range.from && own.to === range.to;
    }) ?? null
  );
}

/** Today where the person sits, until the server says what day it is at the branch. */
export function localToday(now = new Date()): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

// ---------- Writing a journal ----------

export type DraftLine = {
  key: number;
  accountCode: string;
  debit: string;
  credit: string;
  description: string;
};

/** The sums of a journal being written, in whole cents, and how far its two sides are apart. */
export function draftTotals(
  lines: readonly { debit: string | null; credit: string | null }[],
): { debit: string; credit: string; difference: number } {
  const sum = (side: "debit" | "credit") =>
    lines.reduce((total, line) => total + cents(line[side] ?? "0"), 0);
  const debit = sum("debit");
  const credit = sum("credit");
  return {
    debit: fromCents(debit),
    credit: fromCents(credit),
    difference: debit - credit,
  };
}

/** The largest first inside each currency, with that currency's total. */
export function incomeByCurrency(
  totals: readonly IncomeTotal[],
): { currency: string; amount: string; rows: IncomeTotal[] }[] {
  const currencies = [...new Set(totals.map((row) => row.currency))].sort();
  return currencies.map((currency) => {
    const rows = totals
      .filter((row) => row.currency === currency)
      .sort((a, b) => cents(b.amount) - cents(a.amount));
    return {
      currency,
      amount: fromCents(rows.reduce((sum, row) => sum + cents(row.amount), 0)),
      rows,
    };
  });
}

// ---------- Files ----------

export type Statement = "income" | "balance" | "trial" | "cashFlow";
export const STATEMENTS: Record<Statement, Label> = {
  income: { ar: "قائمة الدخل", en: "Income statement" },
  balance: { ar: "الميزانية", en: "Balance sheet" },
  trial: { ar: "ميزان المراجعة", en: "Trial balance" },
  cashFlow: { ar: "التدفقات النقدية", en: "Cash flow" },
};
export const STATEMENT_KEYS = Object.keys(STATEMENTS) as Statement[];

export type StatementData =
  | { kind: "income"; data: IncomeStatement }
  | { kind: "balance"; data: BalanceSheet }
  | { kind: "trial"; data: TrialBalance }
  | { kind: "cashFlow"; data: CashFlow };

export function statementCsv(
  statement: StatementData,
  isArabic: boolean,
): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const number = p("رقم الحساب", "Account number");
  const name = p("الحساب", "Account");
  const currencyHead = p("العملة", "Currency");
  const part = p("القسم", "Section");
  const amount = p("المبلغ", "Amount");
  if (statement.kind === "trial") {
    return csvText(
      [
        currencyHead,
        number,
        name,
        p("أول المدة مدين", "Opening debit"),
        p("أول المدة دائن", "Opening credit"),
        p("مدين", "Debit"),
        p("دائن", "Credit"),
        p("آخر المدة مدين", "Closing debit"),
        p("آخر المدة دائن", "Closing credit"),
      ],
      statement.data.currencies.flatMap((one) =>
        [
          ...one.rows.map((row) => ({
            ...row,
            title: accountText(row, isArabic),
          })),
          { ...one.totals, code: "", title: p("المجموع", "Total") },
        ].map((row) => [
          one.currency,
          row.code,
          row.title,
          row.openingDebit,
          row.openingCredit,
          row.debit,
          row.credit,
          row.closingDebit,
          row.closingCredit,
        ]),
      ),
    );
  }
  if (statement.kind === "income") {
    return csvText(
      [
        currencyHead,
        part,
        number,
        name,
        amount,
        p("الفترة السابقة", "Period before"),
      ],
      statement.data.currencies.flatMap((one) => [
        ...(["revenue", "expenses"] as const).flatMap((side) => {
          const title = say(
            ACCOUNT_TYPES[side === "revenue" ? "REVENUE" : "EXPENSE"],
            isArabic,
          );
          return [
            ...one[side].map((row) => [
              one.currency,
              title,
              row.code,
              accountText(row, isArabic),
              row.amount,
              row.previous,
            ]),
            [
              one.currency,
              title,
              "",
              p("المجموع", "Total"),
              one.totals[side],
              one.previous[side],
            ],
          ];
        }),
        [
          one.currency,
          p("النتيجة", "Result"),
          "",
          p("صافي الربح أو الخسارة", "Net profit or loss"),
          one.totals.net,
          one.previous.net,
        ],
      ]),
    );
  }
  const rows =
    statement.kind === "balance"
      ? statement.data.currencies.flatMap((one) => {
          const line = (
            title: string,
            code: string,
            text: string,
            value: string,
          ) => [one.currency, title, code, text, value];
          const block = (
            title: string,
            list: Amounts,
            more: [string, string][],
            total: string,
          ) => [
            ...list.map((row) =>
              line(title, row.code, accountText(row, isArabic), row.amount),
            ),
            ...more.map(([text, value]) => line(title, "", text, value)),
            line(title, "", p("المجموع", "Total"), total),
          ];
          return [
            ...block(
              say(ACCOUNT_TYPES.ASSET, isArabic),
              one.assets,
              [],
              one.totals.assets,
            ),
            ...block(
              say(ACCOUNT_TYPES.LIABILITY, isArabic),
              one.liabilities,
              [],
              one.totals.liabilities,
            ),
            ...block(
              say(ACCOUNT_TYPES.EQUITY, isArabic),
              one.equity,
              [
                [say(EARLIER_RESULT, isArabic), one.earlierResult],
                [say(YEAR_RESULT, isArabic), one.yearResult],
              ],
              one.totals.equity,
            ),
          ];
        })
      : statement.data.currencies.flatMap((one) => [
          [one.currency, "", "", say(CASH_OPENING, isArabic), one.opening],
          ...CASH_PARTS.flatMap(({ key, ...words }) => [
            ...one[key].map((row) => [
              one.currency,
              say(words, isArabic),
              row.code,
              accountText(row, isArabic),
              row.amount,
            ]),
            [
              one.currency,
              say(words, isArabic),
              "",
              p("المجموع", "Total"),
              one.totals[key],
            ],
          ]),
          [one.currency, "", "", say(CASH_CLOSING, isArabic), one.closing],
        ]);
  return csvText([currencyHead, part, number, name, amount], rows);
}

export const EARLIER_RESULT: Label = {
  ar: "نتيجة السنوات السابقة",
  en: "Result of earlier years",
};
export const YEAR_RESULT: Label = {
  ar: "نتيجة هذه السنة",
  en: "Result of this year",
};
export const CASH_OPENING: Label = {
  ar: "النقد أول المدة",
  en: "Cash at the start",
};
export const CASH_CLOSING: Label = {
  ar: "النقد آخر المدة",
  en: "Cash at the end",
};
export const CASH_PARTS = [
  { key: "operating", ar: "من عمل النادي اليومي", en: "From daily work" },
  { key: "investing", ar: "من الأجهزة والأثاث", en: "From equipment" },
  { key: "financing", ar: "من المالك والقروض", en: "From the owner and loans" },
] as const;

export function entriesCsv(items: readonly Entry[], isArabic: boolean): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return csvText(
    [
      p("التاريخ", "Date"),
      p("الفرع", "Branch"),
      p("المصدر", "Source"),
      p("البيان", "Note"),
      p("المبلغ", "Amount"),
      p("العملة", "Currency"),
      p("سجّله", "Recorded by"),
    ],
    items.map((row) => [
      row.day,
      row.branchName,
      sourceText(row.sourceType, isArabic),
      memoText(row.memo, isArabic),
      row.total,
      row.currency,
      row.createdBy?.name ?? "",
    ]),
  );
}

export function ledgerCsv(
  ledger: Ledger,
  items: readonly LedgerRow[],
  isArabic: boolean,
): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const edge = (title: string, day: string, balance: string) => [
    day,
    "",
    title,
    "",
    "",
    "",
    balance,
  ];
  return csvText(
    [
      p("التاريخ", "Date"),
      p("الفرع", "Branch"),
      p("المصدر", "Source"),
      p("البيان", "Note"),
      p("مدين", "Debit"),
      p("دائن", "Credit"),
      `${p("الرصيد", "Balance")} (${ledger.currency})`,
    ],
    [
      edge(p("رصيد أول المدة", "Opening balance"), ledger.from, ledger.opening),
      ...items.map((row) => [
        row.day,
        row.branchName,
        sourceText(row.sourceType, isArabic),
        memoText(row.memo, isArabic),
        row.debit,
        row.credit,
        row.balance,
      ]),
      edge(p("رصيد آخر المدة", "Closing balance"), ledger.to, ledger.closing),
    ],
  );
}

// ---------- Refusals ----------

// The refusals a person can meet in daily work, in Arabic. Anything else shows as the server wrote it.
const REFUSALS: [start: string, ar: string][] = [
  [
    "Manual journals are switched off",
    "القيود اليدوية متوقفة في هذا الفرع من الإعدادات.",
  ],
  [
    "Other income is switched off",
    "الإيرادات الأخرى متوقفة في هذا الفرع من الإعدادات.",
  ],
  [
    "The month of this day is closed",
    "شهر هذا التاريخ مغلق في هذا الفرع. اختر تاريخاً بعده أو افتح الشهر.",
  ],
  ["The accounts from", "حسابات هذا الشهر مغلقة في هذا الفرع."],
  ["A journal cannot be dated in the future", "لا يُكتب قيد بتاريخ قادم."],
  ["Income cannot be dated in the future", "لا يُسجَّل إيراد بتاريخ قادم."],
  [
    "A journal can be dated at most",
    "التاريخ أقدم مما تسمح به إعدادات المحاسبة في هذا الفرع.",
  ],
  [
    "Income can be dated at most",
    "التاريخ أقدم مما تسمح به إعدادات المحاسبة في هذا الفرع.",
  ],
  ["The debits and the credits", "مجموع المدين لا يساوي مجموع الدائن."],
  ["A journal needs at least two lines", "القيد سطران على الأقل."],
  ["Each line is either a debit or a credit", "كل سطر إما مدين وإما دائن."],
  [
    "What members owe changes only",
    "مستحقات الأعضاء تتغير من فواتيرهم ومدفوعاتهم فقط، وما على الموظفين من سلفهم فقط.",
  ],
  [
    "Opening balances are for what",
    "الأرصدة الافتتاحية لما يملكه الفرع وما عليه، لا للإيرادات والمصروفات.",
  ],
  ["Each account has one opening balance", "لكل حساب رصيد افتتاحي واحد."],
  [
    "This branch already has its opening balances",
    "لهذا الفرع أرصدة افتتاحية. ألغِها أولاً ثم اكتب الجديدة.",
  ],
  ["Nobody decides a journal they wrote", "لا أحد يوافق على قيد كتبه بنفسه."],
  ["This journal was already", "تغيّرت حالة هذا القيد قبل قليل. حدّثتُ القائمة."],
  ["Only a posted journal can be reversed", "لا يُلغى إلا قيد مرحّل."],
  [
    "Cash moves through the open cash drawer",
    "النقد يمر بدرج الفرع المفتوح. افتح الصندوق أولاً.",
  ],
  [
    "A card, bank transfer or wallet payment needs",
    "اكتب رقم المرجع للبطاقة أو التحويل أو المحفظة.",
  ],
  ["Write who paid", "اكتب ممن استُلم المبلغ."],
  ["Write a note", "اكتب ملاحظة."],
  [
    "This income was already reversed",
    "أُلغي هذا الإيراد قبل قليل. حدّثتُ القائمة.",
  ],
  ["This account number is taken", "رقم الحساب مستخدم. اختر رقماً آخر."],
  [
    "An account number is three to eight digits",
    "رقم الحساب من ثلاثة إلى ثمانية أرقام.",
  ],
  [
    "Switch off or move the accounts under",
    "أوقف الحسابات التي تحت هذا العنوان أو انقلها أولاً.",
  ],
  [
    "An expense category uses this account",
    "فئة مصروفات تستخدم هذا الحساب. غيّر الفئة أولاً.",
  ],
  [
    "A journal that waits for approval uses",
    "قيد ينتظر الموافقة يستخدم هذا الحساب.",
  ],
  ["This account still has a balance", "في هذا الحساب رصيد. انقله بقيد أولاً."],
  ["Switch its heading on first", "شغّل العنوان الذي فوقه أولاً."],
  [
    "The app posts to this account by itself",
    "التطبيق يسجّل في هذا الحساب تلقائياً، فلا يتغير إلا اسمه.",
  ],
  ["Choose a heading of the same type", "اختر عنواناً من النوع نفسه."],
  ["A month closes once it is over", "يُغلق الشهر بعد أن ينتهي."],
  ["Close ", "تُغلق الأشهر بالترتيب. أغلق الشهر الأقدم أولاً."],
  [
    "A journal of this month still waits",
    "قيد من هذا الشهر ما زال ينتظر الموافقة.",
  ],
  ["This month has nothing to close", "لا شيء في هذا الشهر لإغلاقه."],
  [
    "Financial period is already closed",
    "أُغلق هذا الشهر قبل قليل. حدّثتُ القائمة.",
  ],
  [
    "Only the latest closed period",
    "يُفتح آخر شهر مغلق فقط. افتح الأشهر الأحدث أولاً.",
  ],
  [
    "A financial period already overlaps",
    "جزء من هذا الشهر في فترة بتواريخ أخرى، فلا يُغلق من هنا.",
  ],
  ["This month is not closed", "هذا الشهر ليس مغلقاً."],
];

export function accountingError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = [...FINANCE_REFUSALS, ...REFUSALS].find(([start]) =>
    reason.message.startsWith(start),
  );
  return known && isArabic ? known[1] : reason.message;
}

/** Where the document behind an entry is, or null when it is a part of this same page. */
export function entryRoute(link: EntryLink): string | null {
  switch (link.kind) {
    case "member":
      return `#/members/${encodeURIComponent(link.memberId)}`;
    case "expenses":
      return "#/finance/expenses";
    case "payroll":
      return "#/hr/payroll";
    case "advances":
      return "#/advances";
    case "cash":
      return "#/finance/cash";
    case "invoices":
      return "#/finance/invoices";
    // FIN-PAGES-01.
    case "assets":
      return "#/finance/assets";
    case "bank":
      return "#/finance/bank";
    case "journals":
    case "income":
      return null;
  }
}
