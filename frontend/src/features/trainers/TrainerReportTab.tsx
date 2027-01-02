import { useState } from "react";
import { formatDate } from "../../shared/formatters";
import {
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { BarSeries } from "../../shared/ui/Charts";
import { Button, TextField } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  Panel,
} from "../../shared/ui/Primitives";
import { CalendarCheck, Download, Printer } from "../../shared/ui/solidGlyphs";
import { downloadText } from "../hr/attendanceCsv";
import { isoDay, query } from "../hr/hrShared";
import TrainerTargetsInFile from "../trainerTargets/TrainerTargetsInFile";
import { reportCsv, type TrainerReport } from "./trainerFile";
import { soldLabel } from "./trainersDesk";
import { useTrainerPart } from "./useTrainerPart";

// TRN-FILE-01: one trainer's month: sessions, how many planned ones took place, members, new subscriptions and
// renewals, beside the five months before it. It prints and downloads. It holds no money.
// Six months of the trainer's targets stand under it.
type Props = {
  branchId: string;
  trainerId: string;
  layout: ScreenLayout;
  isArabic: boolean;
};

export default function TrainerReportTab({
  branchId,
  trainerId,
  layout,
  isArabic,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  const [month, setMonth] = useState(() => isoDay(new Date()).slice(0, 7));
  const part = useTrainerPart<TrainerReport>(
    /^\d{4}-\d{2}$/.test(month)
      ? `/trainers/${encodeURIComponent(trainerId)}/report${query({ branchId, month })}`
      : null,
    isArabic,
  );
  const data = part.data;
  const rate = (value: number | null) => (value === null ? "—" : `${value}%`);
  const monthText = (value: string, style: "long" | "short") =>
    formatDate(`${value}-01T00:00:00Z`, locale, {
      month: style,
      ...(style === "long" ? { year: "numeric" } : {}),
      timeZone: "UTC",
    });
  const figures: { label: string; value: string | number; note?: string }[] =
    data
      ? [
          {
            label: p("جلسات", "Sessions"),
            value: data.sessions,
            note:
              data.takenBack > 0
                ? p(
                    `غير ${data.takenBack} أُلغيت`,
                    `besides ${data.takenBack} taken back`,
                  )
                : undefined,
          },
          { label: p("أعضاء درّبهم", "Members trained"), value: data.members },
          {
            label: p("التزام بالمواعيد", "Attendance"),
            value: rate(data.attendanceRate),
            note: p(
              `تمت ${data.done} وفاتت ${data.missed}`,
              `${data.done} done, ${data.missed} missed`,
            ),
          },
          {
            label: p("تجديدات بعد الانتهاء", "Renewed after ending"),
            value: rate(data.renewalRate),
            note: p(
              `${data.endedRenewed} من ${data.ended} انتهت`,
              `${data.endedRenewed} of ${data.ended} that ended`,
            ),
          },
          {
            label: soldLabel(data.renewalsMarked, isArabic),
            value: data.newSubscriptions,
          },
          ...(data.renewalsMarked
            ? [{ label: p("تجديدات", "Renewals"), value: data.renewals }]
            : []),
          {
            label: p("مواعيد ملغاة", "Cancelled"),
            value: data.cancelled,
            note:
              data.planned > 0
                ? p(
                    `${data.planned} لم تُسجَّل نتيجتها بعد`,
                    `${data.planned} not marked yet`,
                  )
                : undefined,
          },
          {
            label: p("حجوزات خدمات", "Service bookings"),
            value: data.bookings,
          },
        ]
      : [];
  const columns: DataTableColumn<TrainerReport["rows"][number]>[] = [
    {
      key: "member",
      header: p("العضو", "Member"),
      cell: (row) => (
        <a
          className="font-bold text-indigo-700 underline"
          href={`#/members/${encodeURIComponent(row.member.id)}`}
        >
          {row.member.fullName}
        </a>
      ),
      sortValue: (row) => row.member.fullName,
    },
    {
      key: "sessions",
      header: p("الجلسات", "Sessions"),
      cell: (row) => <span className="tabular-nums">{row.sessions}</span>,
      sortValue: (row) => row.sessions,
    },
    {
      key: "missed",
      header: p("فاتته", "Missed"),
      cell: (row) => <span className="tabular-nums">{row.missed}</span>,
      sortValue: (row) => row.missed,
    },
    {
      key: "last",
      header: p("آخر جلسة", "Last session"),
      cell: (row) => (row.lastOn ? formatDate(row.lastOn, locale) : "—"),
      sortValue: (row) => row.lastOn,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <TextField
          label={p("الشهر", "Month")}
          max={isoDay(new Date()).slice(0, 7)}
          onChange={(event) => setMonth(event.target.value)}
          type="month"
          value={month}
        />
        {data && (
          <div className="flex flex-wrap gap-2">
            {isShown(layout, "buttons", "print") && (
              <Button onClick={() => window.print()} variant="secondary">
                <Printer aria-hidden="true" className="h-4 w-4" />
                {p("طباعة", "Print")}
              </Button>
            )}
            {isShown(layout, "buttons", "export") && (
              <Button
                onClick={() =>
                  downloadText(
                    `trainer-report-${data.month}.csv`,
                    reportCsv(data, isArabic),
                  )
                }
                variant="secondary"
              >
                <Download aria-hidden="true" className="h-4 w-4" />
                {p("تنزيل", "Download")}
              </Button>
            )}
          </div>
        )}
      </div>
      {part.error && (
        <InlineAlert
          action={
            <Button onClick={part.reload} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={part.error}
        />
      )}
      {!data && part.loading && (
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
      )}
      {data && (
        <div
          className="space-y-4"
          dir={isArabic ? "rtl" : "ltr"}
          id="trainer-report-print-view"
        >
          <h2 className="text-lg font-black">
            {data.trainer.name} · {monthText(data.month, "long")}
          </h2>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {figures.map((figure) => (
              <div
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                key={figure.label}
              >
                <dt className="text-sm text-slate-500">{figure.label}</dt>
                <dd className="text-2xl font-black tabular-nums">
                  {figure.value}
                  {figure.note && (
                    <span className="block text-xs font-normal text-slate-500">
                      {figure.note}
                    </span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <Panel>
            <BarSeries
              bars={data.series.map((item) => ({
                key: item.month,
                label: monthText(item.month, "long"),
                short: monthText(item.month, "short"),
                value: item.sessions,
              }))}
              isArabic={isArabic}
              locale={locale}
              name={p("جلسات آخر ستة أشهر", "Sessions in six months")}
              opensOn="newest"
              summary={p(
                `${data.sessions} جلسة في ${monthText(data.month, "long")}`,
                `${data.sessions} sessions in ${monthText(data.month, "long")}`,
              )}
              valueText={(value) => String(value)}
            />
          </Panel>
          <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
            <DataTable
              columns={columns}
              empty={
                <EmptyState
                  description={p("اختر شهراً آخر.", "Choose another month.")}
                  icon={<CalendarCheck className="h-6 w-6" />}
                  title={p("لا جلسات في هذا الشهر", "No sessions this month")}
                />
              }
              isArabic={isArabic}
              label={p("أعضاء المدرب في الشهر", "The trainer's members")}
              rowKey={(row) => row.member.id}
              rows={data.rows}
            />
          </div>
        </div>
      )}
      {/* TRN-TARGETS-01. */}
      <TrainerTargetsInFile
        branchId={branchId}
        isArabic={isArabic}
        trainerId={trainerId}
      />
    </div>
  );
}
