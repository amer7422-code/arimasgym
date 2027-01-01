import { ApiError } from "../../api/client";
import { formatNumber } from "../../shared/formatters";
import { csvText } from "../hr/staffScreensShared";
import { outOfText } from "../reviews/reviewsShared";
import {
  branchWords,
  localeOf,
  say,
  statusWords,
  type TargetStatus,
} from "../targets/targetsShared";

// SALES-TEAM-01: the shapes of the /sales-team routes, with the words the sales team screens share. Shapes follow
// docs/openapi.json. Every figure comes from the server, which leaves out what the reader may not see; the browser only
// draws it.

export type SalesPerson = { id: string; name: string | null };
export type SalesTeamRow = {
  person: SalesPerson;
  sells: boolean;
  target: { status: TargetStatus; percent: number } | null;
  sales: { sold: string; target: string | null; currency: string } | null;
  contacts: { total: number; reached: number } | null;
  onTime: { percent: number | null; late: number; missed: number } | null;
  leads: { open: number; converted: number } | null;
  tasks: { done: number; overdue: number } | null;
  review: number | null;
};
export type SalesTeamSees = {
  sales: boolean;
  contacts: boolean;
  onTime: boolean;
  leads: boolean;
  tasks: boolean;
  review: boolean;
  attendance: boolean;
};
export type RankedSeller = {
  rank: number;
  person: SalesPerson;
  percent: number;
  reached: boolean;
};
export type SalesTeam = {
  branchId: string;
  branchName: string;
  month: string;
  today: string;
  daysLeft: number;
  rows: SalesTeamRow[];
  mine: SalesTeamRow | null;
  ranking: RankedSeller[];
  sees: SalesTeamSees;
  can: { team: boolean; handover: boolean };
};
export type SalesCardData = {
  branchId: string;
  month: string;
  today: string;
  daysLeft: number;
  own: boolean;
  row: SalesTeamRow;
  place: { rank: number; of: number } | null;
  attendance: {
    days: number;
    present: number;
    absent: number;
    onLeave: number;
    lateDays: number;
    lateMinutes: number;
  } | null;
  sees: SalesTeamSees;
};

export type HandoverPart = "SUBSCRIPTIONS" | "LEADS" | "FOLLOW_UPS";
export type HandoverHolder = {
  person: SalesPerson;
  sells: boolean;
  subscriptions: number;
  members: number;
  openLeads: number;
  openFollowUps: number;
};
export type HandoverReceiver = {
  person: SalesPerson;
  takesLeads: boolean;
  takesFollowUps: boolean;
};
export type HandoverOptions = {
  branchId: string;
  holders: HandoverHolder[];
  receivers: HandoverReceiver[];
};
export type HandoverRow = {
  id: string;
  from: SalesPerson;
  to: SalesPerson;
  reason: string;
  subscriptions: number;
  leads: number;
  followUps: number;
  by: SalesPerson;
  at: string;
};
export type HandoverPage = {
  items: HandoverRow[];
  total: number;
  page: number;
  pageSize: number;
};

// ---------- Words ----------

export const countText = (count: number, isArabic: boolean): string =>
  formatNumber(count, localeOf(isArabic));
export const nameOf = (person: SalesPerson, isArabic: boolean): string =>
  person.name ?? (isArabic ? "بلا اسم" : "No name");

export const reviewText = (average: number | null, isArabic: boolean): string =>
  average === null ? "—" : outOfText(average, isArabic);

/** Arabic counts one, two, a few and many in their own ways. */
type Counted = {
  one: string;
  two: string;
  few: string;
  many: string;
  en: [one: string, many: string];
};
const SUBSCRIPTIONS: Counted = {
  one: "اشتراك واحد",
  two: "اشتراكان",
  few: "اشتراكات",
  many: "اشتراكاً",
  en: ["subscription", "subscriptions"],
};
const LEADS: Counted = {
  one: "عميل محتمل واحد",
  two: "عميلان محتملان",
  few: "عملاء محتملين",
  many: "عميلاً محتملاً",
  en: ["lead", "leads"],
};
const FOLLOW_UPS: Counted = {
  one: "متابعة واحدة",
  two: "متابعتان",
  few: "متابعات",
  many: "متابعة",
  en: ["follow-up", "follow-ups"],
};
function counted(count: number, words: Counted, isArabic: boolean): string {
  const number = countText(count, isArabic);
  if (!isArabic) return `${number} ${words.en[count === 1 ? 0 : 1]}`;
  if (count === 1) return words.one;
  if (count === 2) return words.two;
  const tail = count % 100;
  return `${number} ${tail >= 3 && tail <= 10 ? words.few : words.many}`;
}

/** "12 subscriptions, 4 leads and 2 follow-ups": only what there is. */
export function movedText(
  moved: { subscriptions: number; leads: number; followUps: number },
  isArabic: boolean,
): string {
  const parts = [
    moved.subscriptions > 0 &&
      counted(moved.subscriptions, SUBSCRIPTIONS, isArabic),
    moved.leads > 0 && counted(moved.leads, LEADS, isArabic),
    moved.followUps > 0 && counted(moved.followUps, FOLLOW_UPS, isArabic),
  ].filter((part): part is string => part !== false);
  const last = parts.pop() ?? "";
  if (parts.length === 0) return last;
  return isArabic
    ? `${parts.join("، ")}، و${last}`
    : `${parts.join(", ")} and ${last}`;
}

// ---------- The file ----------

export function teamCsv(data: SalesTeam, isArabic: boolean): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { sees } = data;
  const of = <T>(shown: boolean, values: T[]): T[] => (shown ? values : []);
  return csvText(
    [
      p("الشهر", "Month"),
      p("الفرع", "Branch"),
      p("البائع", "Seller"),
      p("نسبة الهدف", "Share of the target"),
      p("الحالة", "State"),
      ...of(sees.sales, [
        p("المبيعات", "Sold"),
        p("الهدف", "Target"),
        p("العملة", "Currency"),
      ]),
      ...of(sees.contacts, [
        p("مرات التواصل", "Contacts"),
        p("تم الوصول إليهم", "Reached"),
      ]),
      ...of(sees.onTime, [p("نسبة الالتزام بالمواعيد", "On time")]),
      ...of(sees.leads, [
        p("عملاء محتملون مفتوحون", "Open leads"),
        p("اشتركوا هذا الشهر", "Became members"),
      ]),
      ...of(sees.tasks, [
        p("مهام منجزة", "Tasks done"),
        p("مهام متأخرة", "Tasks overdue"),
      ]),
      ...of(sees.review, [p("تقييم الشهر", "Month's review")]),
    ],
    data.rows.map((row) => [
      data.month,
      branchWords(data.branchName, isArabic),
      nameOf(row.person, isArabic),
      row.target?.percent ?? "",
      row.target ? say(statusWords(row.target.status, true), isArabic) : "",
      ...of(sees.sales, [
        row.sales?.sold ?? "",
        row.sales?.target ?? "",
        row.sales?.currency ?? "",
      ]),
      ...of(sees.contacts, [
        row.contacts?.total ?? "",
        row.contacts?.reached ?? "",
      ]),
      ...of(sees.onTime, [row.onTime?.percent ?? ""]),
      ...of(sees.leads, [row.leads?.open ?? "", row.leads?.converted ?? ""]),
      ...of(sees.tasks, [row.tasks?.done ?? "", row.tasks?.overdue ?? ""]),
      ...of(sees.review, [row.review ?? ""]),
    ]),
  );
}

// ---------- Refusals ----------

const REFUSALS: [start: string, ar: string][] = [
  ["This month has not started", "لم يبدأ هذا الشهر بعد."],
  ["You cannot open the sales team", "فريق المبيعات ليس في صلاحياتك."],
  ["You can see your own card only", "تظهر لك بطاقتك فقط."],
  ["This person does not sell", "هذا الموظف لا يبيع في هذا الفرع."],
  ["Choose somebody else", "اختر شخصاً آخر يستلم العملاء."],
  [
    "Customers can only go to somebody who sells",
    "يستلم العملاء من يبيع في هذا الفرع فقط.",
  ],
  [
    "There is nothing of theirs",
    "لا يوجد ما يُنقل مما اخترته. ربما نقله شخص آخر الآن.",
  ],
];

export function salesTeamError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  if (!isArabic) return reason.message;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  if (known) return known[1];
  const lacks =
    /^(.+) does not work on the (leads|follow-ups) of this branch$/.exec(
      reason.message,
    );
  return lacks
    ? `${lacks[1]}: لا يعمل على ${lacks[2] === "leads" ? "العملاء المحتملين" : "المتابعات"} في هذا الفرع.`
    : reason.message;
}
