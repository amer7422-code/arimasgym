import { formatDate, formatNumber } from "../../shared/formatters";
import { durationText } from "../hr/hrShared";
import { localeOf, percentText } from "../targets/targetsShared";
import type { ReviewFacts } from "./reviewsShared";

// REVIEWS-01: what the app already knows about the month, beside the review. Each figure is counted by the page it belongs
// to. Nothing here is a score.
export default function ReviewFactsList({
  facts,
  isArabic,
}: {
  facts: ReviewFacts;
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const n = (value: number) => formatNumber(value, localeOf(isArabic));
  const { attendance, tasks, target, sessions, warnings } = facts;
  const notes = (...parts: (string | false)[]) =>
    parts.filter(Boolean).join(" · ");

  const figures = [
    attendance && {
      key: "attendance",
      label: p("أيام الحضور", "Days present"),
      value: p(
        `${n(attendance.present)} من ${n(attendance.days)}`,
        `${n(attendance.present)} of ${n(attendance.days)}`,
      ),
      note: notes(
        attendance.absent > 0 &&
          p(`غياب ${n(attendance.absent)}`, `${n(attendance.absent)} absent`),
        attendance.onLeave > 0 &&
          p(
            `إجازة ${n(attendance.onLeave)}`,
            `${n(attendance.onLeave)} on leave`,
          ),
        attendance.lateDays > 0 &&
          p(
            `تأخير ${n(attendance.lateDays)} (${durationText(attendance.lateMinutes, true)})`,
            `${n(attendance.lateDays)} late (${durationText(attendance.lateMinutes, false)})`,
          ),
      ),
    },
    tasks && {
      key: "tasks",
      label: p("المهام المنجزة", "Tasks finished"),
      value: n(tasks.done),
      note: notes(
        tasks.withDay > 0 &&
          p(
            `في موعدها ${n(tasks.onTime)} من ${n(tasks.withDay)}`,
            `${n(tasks.onTime)} of ${n(tasks.withDay)} on time`,
          ),
        tasks.overdue > 0 &&
          p(`لم تُنجز ${n(tasks.overdue)}`, `${n(tasks.overdue)} overdue`),
      ),
    },
    target && {
      key: "target",
      label: p("هدف المبيعات", "Sales target"),
      value: percentText(target.percent, isArabic),
      note: target.reached ? p("تحقق الهدف", "Reached") : "",
    },
    sessions !== null && {
      key: "sessions",
      label: p("جلسات التدريب", "Trainer sessions"),
      value: n(sessions),
      note: "",
    },
    warnings !== null && {
      key: "warnings",
      label: p("الإنذارات", "Warnings"),
      value: n(warnings),
      note: "",
    },
  ].filter((one) => one !== false && one !== null);
  if (figures.length === 0) return null;

  const title = p("أرقام الشهر", "The month in figures");
  return (
    <section
      aria-label={title}
      className="space-y-3 rounded-2xl bg-slate-50 p-4"
    >
      <h3 className="text-sm font-bold">
        {title}{" "}
        <span className="font-normal text-slate-500">
          {p("حتى ", "up to ")}
          {formatDate(`${facts.through}T00:00:00Z`, localeOf(isArabic), {
            day: "numeric",
            month: "long",
            timeZone: "UTC",
          })}
        </span>
      </h3>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {figures.map((one) => (
          <div key={one.key}>
            <dt className="text-xs text-slate-500">{one.label}</dt>
            <dd className="mt-1 text-lg font-black tabular-nums">
              {one.value}
              {one.note && (
                <span className="block text-xs font-normal text-slate-500">
                  {one.note}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
