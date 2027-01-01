import { useState } from "react";
import { apiRequest } from "../../api/client";
import { AppIcon } from "../../shared/ui/AppIcon";
import { askConfirm, askText } from "../../shared/ui/ConfirmDialog";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { BackChevron, ForwardChevron } from "../../shared/ui/DirectionIcons";
import { EmptyState } from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import { formatDate } from "../../shared/formatters";
import { query } from "../hr/hrShared";
import { localeOf, monthText, say } from "../targets/targetsShared";
import { Amount, Answer } from "./AccountingParts";
import {
  MONTH_STATES,
  accountingError,
  personText,
  type Month,
  type Months,
  monthsToShow,
} from "./accountingShared";
import { useAccounting } from "./useAccounting";

// ACC-02: closing a month keeps what was reported of it as it is. Nobody has to: a branch that closes nothing works the
// same. Months close in order, and the latest one can be opened again with a reason.
type Props = {
  branchId: string;
  isArabic: boolean;
  today: string;
  onChanged: () => void;
  onOpenWaiting: () => void;
};
const YEARS_BACK = 10;

export default function MonthsTab({
  branchId,
  isArabic,
  today,
  onChanged,
  onOpenWaiting,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [busy, setBusy] = useState<string | null>(null);
  const read = useAccounting<Months>({
    group: `months:${branchId}:${year}`,
    path: `/accounting/months${query({ branchId, year: String(year) })}`,
    isArabic,
    fallback: p("تعذر تحميل الأشهر.", "Could not load the months."),
    paused: busy !== null,
  });

  async function act(month: Month, step: "close" | "reopen") {
    const name = monthText(month.month, isArabic);
    let body: Record<string, string> = { branchId, month: month.month };
    if (step === "close") {
      const yes = await askConfirm({
        title: p(`إغلاق ${name}؟`, `Close ${name}?`),
        message: p(
          "لا يُسجَّل بعدها شيء بتاريخ هذا الشهر. يمكن فتحه لاحقاً بسبب مكتوب.",
          "Nothing dated in this month is recorded after that. It can be opened again later with a reason.",
        ),
        confirmLabel: p("إغلاق الشهر", "Close the month"),
      });
      if (!yes) return;
    } else {
      const text = await askText({
        title: p(`فتح ${name} من جديد؟`, `Open ${name} again?`),
        message: p(
          "يعود تسجيل القيود بتاريخه ممكناً حتى يُغلق من جديد.",
          "Entries dated in it are possible again until it is closed once more.",
        ),
        label: p("السبب", "Reason"),
        required: true,
        maxLength: 500,
        confirmLabel: p("فتح الشهر", "Open the month"),
      });
      if (text === null) return;
      if (text.trim().length < 3) {
        notify(
          p(
            "اكتب السبب في ثلاثة أحرف على الأقل.",
            "Write a reason of at least three letters.",
          ),
          { tone: "error" },
        );
        return;
      }
      body = { ...body, reason: text.trim() };
    }
    setBusy(month.month);
    try {
      await apiRequest<Months>(`/accounting/months/${step}`, {
        method: "POST",
        body,
      });
      notify(
        step === "close"
          ? p(`أُغلق ${name}.`, `${name} is closed.`)
          : p(`فُتح ${name}.`, `${name} is open again.`),
        { tone: "success" },
      );
      onChanged();
    } catch (reason) {
      notify(
        accountingError(
          reason,
          isArabic,
          p("تعذر تنفيذ العملية.", "Could not do that."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusy(null);
      await read.reload();
    }
  }

  const columns: DataTableColumn<Month>[] = [
    {
      key: "month",
      header: p("الشهر", "Month"),
      cell: (row) => (
        <span className="font-bold">{monthText(row.month, isArabic)}</span>
      ),
    },
    {
      key: "state",
      header: p("الحالة", "State"),
      cell: (row) => (
        <div className="space-y-1">
          <StatusBadge
            status={MONTH_STATES[row.state].key}
            tone={MONTH_STATES[row.state].tone}
          >
            {say(MONTH_STATES[row.state], isArabic)}
          </StatusBadge>
          {row.closedAt && (
            <p className="text-xs text-slate-500">
              {row.automatic
                ? p("أغلقه التطبيق", "Closed by the app")
                : personText(row.closedBy, isArabic)}
              {" · "}
              {formatDate(row.closedAt, localeOf(isArabic))}
            </p>
          )}
          {row.reopenReason && (
            <p className="text-xs text-slate-500">
              {p("فُتح من جديد: ", "Opened again: ")}
              {row.reopenReason}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "net",
      header: p("الصافي", "Net"),
      align: "end",
      cell: (row) =>
        row.results.length === 0
          ? "—"
          : row.results.map((result) => (
              <span className="block font-bold" key={result.currency}>
                <Amount
                  currency={result.currency}
                  isArabic={isArabic}
                  value={result.net}
                />
              </span>
            )),
    },
    {
      key: "entries",
      header: p("القيود", "Entries"),
      align: "end",
      cell: (row) => <span className="tabular-nums">{row.entries}</span>,
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-2">
          {row.journalsWaiting > 0 && (
            <Button onClick={onOpenWaiting} size="sm" variant="secondary">
              {p(
                `قيود تنتظر: ${row.journalsWaiting}`,
                `Journals waiting: ${row.journalsWaiting}`,
              )}
            </Button>
          )}
          {row.actions.close && (
            <Button
              loading={busy === row.month}
              onClick={() => void act(row, "close")}
              size="sm"
            >
              {p("إغلاق الشهر", "Close the month")}
            </Button>
          )}
          {row.actions.reopen && (
            <Button
              loading={busy === row.month}
              onClick={() => void act(row, "reopen")}
              size="sm"
              variant="secondary"
            >
              {p("فتح الشهر", "Open the month")}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div
        aria-label={p("السنة", "Year")}
        className="flex items-center gap-2"
        role="group"
      >
        <button
          aria-label={p("السنة السابقة", "Year before")}
          className="icon-button"
          disabled={year <= thisYear - YEARS_BACK}
          onClick={() => setYear(year - 1)}
          type="button"
        >
          <BackChevron />
        </button>
        <span
          aria-live="polite"
          className="min-w-16 text-center font-bold tabular-nums"
        >
          {year}
        </span>
        <button
          aria-label={p("السنة التالية", "Year after")}
          className="icon-button"
          disabled={year >= thisYear}
          onClick={() => setYear(year + 1)}
          type="button"
        >
          <ForwardChevron />
        </button>
      </div>
      <Answer isArabic={isArabic} read={read}>
        {(data) => (
          <div className="space-y-3">
            <p className="text-sm text-slate-500">
              {data.autoCloseMonth
                ? p(
                    `يُغلق كل شهر تلقائياً بعد انتهائه بعدد من الأيام: ${data.closeAfterDays}.`,
                    `Each month closes by itself, this many days after it ends: ${data.closeAfterDays}.`,
                  )
                : p(
                    "الإغلاق اختياري ويبدأ من أقدم شهر. البيع والدفع لا يتوقفان في الحالتين.",
                    "Closing is optional and starts from the oldest month. Sales and payments go on either way.",
                  )}
            </p>
            <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
              <DataTable
                columns={columns}
                empty={
                  <EmptyState
                    icon={<AppIcon name="accounting" variant="tile" />}
                    title={p("لا قيود في هذه السنة", "No entries in this year")}
                  />
                }
                isArabic={isArabic}
                label={p("أشهر السنة", "Months of the year")}
                pageSize={0}
                rowKey={(row) => row.month}
                rows={monthsToShow(data.months)}
              />
            </div>
          </div>
        )}
      </Answer>
    </div>
  );
}
