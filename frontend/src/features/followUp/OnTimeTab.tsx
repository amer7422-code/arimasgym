import { useState } from "react";
import { Button } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
} from "../../shared/ui/Primitives";
import { LevelBar, Monogram, ProgressRing } from "../../shared/ui/Shapes";
import { CalendarCheck } from "../../shared/ui/solidGlyphs";
import { query } from "../hr/hrShared";
import PeriodFields, { isWhole, thisMonth } from "./PeriodFields";
import {
  countText,
  withinText,
  type OnTime,
  type OnTimeRow,
  type Tally,
} from "./followUpShared";
import { useLoaded } from "./useLoaded";

// FOLLOW-UP-01: of the contacts that were due in the period, how many were made by the end of their day. A manager compares
// the staff; everybody else sees their own.

type Props = { isArabic: boolean; branchId: string };
const sum = (row: OnTimeRow, part: keyof Tally): number =>
  row.leads[part] + row.members[part];

export default function OnTimeTab({ isArabic, branchId }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [period, setPeriod] = useState(thisMonth);
  const { data, error, reload } = useLoaded<OnTime>(
    isWhole(period)
      ? `/follow-up/on-time${query({ branchId, ...period })}`
      : null,
    isArabic,
    p("تعذر تحميل التقرير.", "Could not load the report."),
  );
  const due = data
    ? data.total.onTime + data.total.late + data.total.missed
    : 0;
  const goal = data?.goalPercent ?? null;
  const below = (percent: number | null) =>
    goal !== null && percent !== null && percent < goal;

  const number = (part: keyof Tally, header: string, alarm = false) => ({
    key: part,
    header,
    cell: (row: OnTimeRow) => (
      <span
        className={`tabular-nums ${alarm && sum(row, part) > 0 ? "font-bold text-rose-700" : ""}`}
      >
        {countText(sum(row, part), isArabic)}
      </span>
    ),
    sortValue: (row: OnTimeRow) => sum(row, part),
  });
  const columns: DataTableColumn<OnTimeRow>[] = [
    {
      key: "staff",
      header: p("الموظف", "Staff member"),
      cell: (row) =>
        row.staff ? (
          <span className="person-name font-bold">
            <Monogram id={row.staff.id} name={row.staff.name} />
            {row.staff.name}
          </span>
        ) : (
          <span className="text-slate-500">
            {p("دون موظف", "Given to nobody")}
          </span>
        ),
      sortValue: (row) => row.staff?.name,
    },
    {
      key: "percent",
      header: p("الالتزام", "On time"),
      cell: (row) =>
        row.percent === null ? (
          "—"
        ) : (
          <span className="grid gap-1">
            <span
              className={`font-bold tabular-nums ${below(row.percent) ? "text-amber-700" : ""}`}
            >
              {countText(row.percent, isArabic)}%
            </span>
            <LevelBar kind="compare" max={100} value={row.percent} />
          </span>
        ),
      sortValue: (row) => row.percent,
    },
    number("onTime", p("في موعدها", "On time")),
    number("late", p("بعد موعدها", "Late")),
    number("missed", p("لم تتم", "Not made"), true),
    number("waiting", p("باقٍ وقتها", "Still has time")),
  ];

  return (
    <div className="flex flex-col gap-5">
      <PeriodFields isArabic={isArabic} onChange={setPeriod} value={period} />
      {error && (
        <InlineAlert
          action={
            <Button onClick={() => void reload()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Retry")}
            </Button>
          }
          message={error}
        />
      )}
      {!data && !error && (
        <LoadingState label={p("جارٍ تحميل التقرير…", "Loading the report…")} />
      )}
      {data && data.rows.length === 0 && (
        <EmptyState
          description={p(
            "حدد موعداً للمتابعة القادمة عند تسجيل التواصل، ويظهر هنا هل تمت في يومها.",
            "Set the next date when recording a contact, and whether it was made on its day shows here.",
          )}
          icon={<CalendarCheck className="h-6 w-6" />}
          title={p(
            "لا متابعات مستحقة في هذه الفترة",
            "No follow-ups were due in this period",
          )}
        />
      )}
      {data && data.rows.length > 0 && (
        <>
          {data.percent !== null && (
            <div className="flex flex-wrap items-center gap-4">
              <ProgressRing
                centre={`${data.percent}%`}
                label={p(
                  `تمت في موعدها ${countText(data.total.onTime, true)} من ${countText(due, true)}`,
                  `${data.total.onTime} of ${due} were made on time`,
                )}
                max={100}
                tone={below(data.percent) ? "warning" : "success"}
                value={data.percent}
              />
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  {p(
                    `تمت في موعدها ${countText(data.total.onTime, true)} من ${countText(due, true)}`,
                    `${data.total.onTime} of ${due} were made on time`,
                  )}
                </p>
                {goal !== null && (
                  <p className="mt-1 text-sm text-slate-500">
                    {p("المطلوب في هذا الفرع", "The goal at this branch is")}{" "}
                    <bdi className="tabular-nums" dir="ltr">
                      {countText(goal, isArabic)}%
                    </bdi>
                  </p>
                )}
              </div>
            </div>
          )}
          <DataTable
            columns={columns}
            isArabic={isArabic}
            label={p("الالتزام بمواعيد المتابعة", "Follow-ups made on time")}
            rowKey={(row) => row.staff?.id ?? "nobody"}
            rows={data.rows}
          />
          <div className="space-y-1 text-xs leading-6 text-slate-500">
            <p>
              {data.graceDays === 0
                ? p(
                    "تُحسب في موعدها إذا تمت قبل نهاية يومها.",
                    "A contact is on time when it was made before its day ended.",
                  )
                : p(
                    `تُحسب في موعدها إذا تمت في يومها أو ${withinText(data.graceDays, true)} بعده.`,
                    `A contact is on time when it was made on its day, or ${withinText(data.graceDays, false)} after it.`,
                  )}
            </p>
            <p>
              {p(
                "متابعات الأعضاء محسوبة منذ بدايتها. العملاء المحتملون يُحسبون من يوم تشغيل هذه الصفحة، لأن مواعيدهم لم تكن محفوظة قبله.",
                "Members' follow-ups count from the beginning. Leads count from the day this page started, since their dates were not kept before it.",
              )}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
