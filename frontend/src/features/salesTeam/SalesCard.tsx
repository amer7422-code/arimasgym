import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { ProgressRing } from "../../shared/ui/Shapes";
import { CALLS_HASH, CALLS_READERS } from "../followUp/followUpShared";
import { useLoaded } from "../followUp/useLoaded";
import { query } from "../hr/hrShared";
import { REVIEWS_HASH, REVIEW_READERS } from "../reviews/reviewsShared";
import TargetHistoryChart from "../targets/TargetHistoryChart";
import {
  TARGETS_HASH,
  TARGET_READERS,
  daysText,
  money,
  percentText,
  say,
  statusWords,
} from "../targets/targetsShared";
import { TASK_READERS } from "../tasks/tasksShared";
import {
  countText,
  reviewText,
  salesTeamError,
  type SalesCardData,
} from "./salesTeamShared";

// SALES-TEAM-01: one seller's month on one card: how far the target is, and the figures of their work, each with the way to
// the page it comes from for whoever may open that page.

type Props = {
  isArabic: boolean;
  branchId: string;
  month: string;
  userId: string;
  layout: ScreenLayout;
};
type Figure = {
  key: string;
  label: string;
  value: string;
  note?: string;
  /** The page it comes from, and who can open it; everybody when left out. */
  page?: { hash: string; readers?: readonly string[] };
};

export default function SalesCard({
  isArabic,
  branchId,
  month,
  userId,
  layout,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const pace = isShown(useScreenLayout("targets"), "columns", "pace");
  const { data, error, reload } = useLoaded<SalesCardData>(
    `/sales-team/card${query({ branchId, month, userId })}`,
    isArabic,
    p("تعذر تحميل بطاقة الأداء.", "Could not load the performance card."),
    salesTeamError,
  );
  const opens = (readers: readonly string[]) =>
    readers.some((code) => auth.hasPermission(code));

  if (error)
    return (
      <InlineAlert
        action={
          <Button onClick={() => void reload()} size="sm" variant="secondary">
            {p("إعادة المحاولة", "Try again")}
          </Button>
        }
        message={error}
      />
    );
  if (!data || data.month !== month || data.row.person.id !== userId)
    return <LoadingState label={p("جارٍ التحميل…", "Loading…")} />;

  const { row, place, attendance, own } = data;
  const { target, sales } = row;
  const count = (value: number) => countText(value, isArabic);
  const shows = (part: string) => isShown(layout, "columns", part);
  const words = target && statusWords(target.status, pace);
  const calls = { hash: CALLS_HASH, readers: CALLS_READERS };

  const figures: Figure[] = [
    ...(sales && shows("sales")
      ? [
          {
            key: "sales",
            label: p("المبيعات", "Sales"),
            value: money(sales.sold, sales.currency, isArabic),
            note: sales.target
              ? p(
                  `من هدف ${money(sales.target, sales.currency, true)}`,
                  `of a target of ${money(sales.target, sales.currency, false)}`,
                )
              : undefined,
            page: { hash: TARGETS_HASH, readers: TARGET_READERS },
          },
        ]
      : []),
    ...(row.contacts && shows("contacts")
      ? [
          {
            key: "contacts",
            label: p("مرات التواصل", "Contacts"),
            value: count(row.contacts.total),
            note: p(
              `تم الوصول في ${count(row.contacts.reached)} منها`,
              `${count(row.contacts.reached)} of them reached`,
            ),
            page: calls,
          },
        ]
      : []),
    ...(row.onTime && shows("onTime")
      ? [
          {
            key: "onTime",
            label: p("متابعات في موعدها", "Follow-ups on time"),
            value:
              row.onTime.percent === null
                ? "—"
                : percentText(row.onTime.percent, isArabic),
            note: p(
              `بعد موعدها ${count(row.onTime.late)}، لم تتم ${count(row.onTime.missed)}`,
              `${count(row.onTime.late)} late, ${count(row.onTime.missed)} not made`,
            ),
            page: calls,
          },
        ]
      : []),
    ...(row.leads && shows("leads")
      ? [
          {
            key: "leads",
            label: p("عملاء محتملون مفتوحون الآن", "Leads open now"),
            value: count(row.leads.open),
            note: p(
              `اشترك منهم في الشهر ${count(row.leads.converted)}`,
              `${count(row.leads.converted)} became members in the month`,
            ),
            page: { hash: "#/leads", readers: ["lead.manage"] },
          },
        ]
      : []),
    ...(row.tasks && shows("tasks")
      ? [
          {
            key: "tasks",
            label: p("مهام منجزة", "Tasks done"),
            value: count(row.tasks.done),
            note: p(
              `متأخرة ${count(row.tasks.overdue)}`,
              `${count(row.tasks.overdue)} overdue`,
            ),
            page: { hash: "#/hr/tasks", readers: TASK_READERS },
          },
        ]
      : []),
    ...(attendance && shows("attendance")
      ? [
          {
            key: "attendance",
            label: p("أيام الحضور", "Days present"),
            value: p(
              `${count(attendance.present)} من ${count(attendance.days)}`,
              `${count(attendance.present)} of ${count(attendance.days)}`,
            ),
            note: p(
              `غياب ${count(attendance.absent)}، تأخير ${count(attendance.lateDays)}`,
              `${count(attendance.absent)} absent, ${count(attendance.lateDays)} late`,
            ),
            page: own
              ? { hash: "#/hr/attendance/me" }
              : { hash: "#/hr/attendance", readers: ["hr.attendance.read"] },
          },
        ]
      : []),
    ...(data.sees.review && shows("review")
      ? [
          {
            key: "review",
            label: p("تقييم الشهر", "Month's review"),
            value: reviewText(row.review, isArabic),
            note:
              row.review === null
                ? p("لا تقييم معروض", "None shared yet")
                : undefined,
            page: { hash: REVIEWS_HASH, readers: REVIEW_READERS },
          },
        ]
      : []),
  ];
  const history =
    shows("history") && data.sees.sales && (!own || opens(TARGET_READERS));

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        {target && words && (
          <ProgressRing
            centre={percentText(target.percent, isArabic)}
            label={p(
              `تحقق ${percentText(target.percent, true)} من هدف الشهر`,
              `${percentText(target.percent, false)} of the month's target`,
            )}
            max={100}
            tone={words.ring}
            value={target.percent}
          />
        )}
        <div className="min-w-0 space-y-1">
          {target && words ? (
            <StatusBadge status={words.key} tone={words.tone}>
              {say(words, isArabic)}
            </StatusBadge>
          ) : (
            <p className="font-bold">
              {p("لا هدف لهذا الشهر", "No target for this month")}
            </p>
          )}
          <p className="text-sm text-slate-500">
            {[
              place &&
                p(
                  `المركز ${count(place.rank)} من ${count(place.of)}`,
                  `Place ${count(place.rank)} of ${count(place.of)}`,
                ),
              data.daysLeft > 0 && daysText(data.daysLeft, isArabic),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {figures.map((figure) => (
          <div key={figure.key}>
            <dt className="text-xs text-slate-500">
              {figure.page &&
              (!figure.page.readers || opens(figure.page.readers)) ? (
                <a
                  className="text-indigo-700 underline"
                  href={figure.page.hash}
                >
                  {figure.label}
                </a>
              ) : (
                figure.label
              )}
            </dt>
            <dd className="mt-1 text-lg font-black tabular-nums">
              <bdi>{figure.value}</bdi>
              {figure.note && (
                <span className="block text-xs font-normal text-slate-500">
                  {figure.note}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {history && (
        <section>
          <h3 className="mb-3 font-black">
            {p("المبيعات في آخر ستة أشهر", "Sales over six months")}
          </h3>
          <TargetHistoryChart
            branchId={branchId}
            empty={p(
              "لا مبيعات في الأشهر الستة الماضية.",
              "No sales in the last six months.",
            )}
            isArabic={isArabic}
            sellerId={userId}
          />
        </section>
      )}
    </div>
  );
}
