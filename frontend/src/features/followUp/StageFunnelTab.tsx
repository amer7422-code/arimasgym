import { useState } from "react";
import { Button } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
} from "../../shared/ui/Primitives";
import { LevelBar } from "../../shared/ui/Shapes";
import { TrendingUp } from "../../shared/ui/solidGlyphs";
import { query } from "../hr/hrShared";
import { leadStatusLabels, percent } from "../leads/leadsShared";
import PeriodFields, { isWhole, thisMonth } from "./PeriodFields";
import { countText, withinText, type StageFunnel } from "./followUpShared";
import { useLoaded } from "./useLoaded";

// FOLLOW-UP-01: of the leads recorded in the period, how many were contacted, came for a trial and became members, where the
// others stopped, and how long each stage takes.

type Props = { isArabic: boolean; branchId: string };
type Stop = { stage: keyof StageFunnel["lostAt"]; lost: number; open: number };

export default function StageFunnelTab({ isArabic, branchId }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const labels = leadStatusLabels(isArabic);
  const [period, setPeriod] = useState(thisMonth);
  const { data, error, reload } = useLoaded<StageFunnel>(
    isWhole(period)
      ? `/follow-up/funnel${query({ branchId, ...period })}`
      : null,
    isArabic,
    p("تعذر تحميل التقرير.", "Could not load the report."),
  );

  const daysText = (days: number | null) =>
    days === null ? null : withinText(days, isArabic);
  const steps = data
    ? [
        {
          key: "total",
          label: p("استفسارات", "Enquiries"),
          value: data.total,
          note: null,
        },
        {
          key: "contacted",
          label: p("تم التواصل", "Contacted"),
          value: data.contacted,
          note: daysText(data.days.toContact),
        },
        {
          key: "trial",
          label: p("جاؤوا لتجربة", "Came for a trial"),
          value: data.trial,
          note: daysText(data.days.toTrial),
        },
        {
          key: "converted",
          label: p("أصبحوا أعضاء", "Became members"),
          value: data.converted,
          note: daysText(data.days.toMember),
        },
      ]
    : [];
  const stops: Stop[] = data
    ? (["NEW", "CONTACTED", "TRIAL"] as const).map((stage) => ({
        stage,
        lost: data.lostAt[stage],
        open: data.openAt[stage],
      }))
    : [];
  const columns: DataTableColumn<Stop>[] = [
    {
      key: "stage",
      header: p("وصلوا إلى", "Got as far as"),
      cell: (row) => <span className="font-bold">{labels[row.stage]}</span>,
    },
    {
      key: "open",
      header: p("ما زالوا مفتوحين", "Still open"),
      cell: (row) => countText(row.open, isArabic),
    },
    {
      key: "lost",
      header: p("فُقدوا", "Lost"),
      cell: (row) => countText(row.lost, isArabic),
    },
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
      {data && data.total === 0 && (
        <EmptyState
          icon={<TrendingUp className="h-6 w-6" />}
          title={p("لا استفسارات في هذه الفترة", "No enquiries in this period")}
        />
      )}
      {data && data.total > 0 && (
        <>
          <ol className="grid gap-3">
            {steps.map((step) => (
              <li
                className="grid gap-2 rounded-ui-card border border-border-default bg-surface p-4"
                key={step.key}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="text-sm font-bold text-slate-900">
                    {step.label}
                  </span>
                  <span className="text-lg font-black tabular-nums">
                    {countText(step.value, isArabic)}{" "}
                    <span className="text-sm font-semibold text-slate-500">
                      {countText(percent(step.value, data.total), isArabic)}%
                    </span>
                  </span>
                </div>
                <LevelBar
                  kind="compare"
                  max={data.total}
                  value={step.value}
                  wide
                />
                {step.note && (
                  <p className="text-xs text-slate-500">
                    {p(
                      `نصفهم ${step.note} من تسجيلهم`,
                      `Half of them ${step.note} of being recorded`,
                    )}
                  </p>
                )}
              </li>
            ))}
          </ol>
          {data.converted > 0 && (
            <p className="text-sm text-slate-600">
              {p(
                `من الذين أصبحوا أعضاء: ${countText(data.convertedAfterTrial, true)} بعد تجربة، و${countText(data.convertedWithoutTrial, true)} دون تجربة.`,
                `Of those who became members, ${data.convertedAfterTrial} came for a trial first and ${data.convertedWithoutTrial} did not.`,
              )}
            </p>
          )}
          <section className="flex flex-col gap-3">
            <h2 className="text-base font-extrabold text-slate-900">
              {p("أين توقف الباقون", "Where the others stopped")}
            </h2>
            <DataTable
              columns={columns}
              isArabic={isArabic}
              label={p("أين توقف الباقون", "Where the others stopped")}
              rowKey={(row) => row.stage}
              rows={stops}
            />
          </section>
          <p className="text-xs leading-6 text-slate-500">
            {p(
              "يتابع التقرير من سُجلوا في هذه الفترة حتى اليوم، فترتفع أرقامه مع الوقت.",
              "The report follows the people recorded in this period until today, so its figures grow with time.",
            )}
          </p>
        </>
      )}
    </div>
  );
}
