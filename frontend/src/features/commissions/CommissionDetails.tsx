import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
} from "../../shared/ui/Primitives";
import { query } from "../hr/hrShared";
import { money, say } from "../targets/targetsShared";
import {
  KINDS,
  SOURCES,
  STATES,
  commissionError,
  dayText,
  rateText,
  type CommissionDetail,
  type DetailRow,
} from "./commissionsShared";

// COMM-01: one person's month, payment by payment and session by session, so they can check every figure.
type Props = {
  branchId: string;
  userId: string;
  month: string;
  states: boolean;
  isArabic: boolean;
};

export default function CommissionDetails({
  branchId,
  userId,
  month,
  states,
  isArabic,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [data, setData] = useState<CommissionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);

  const load = useCallback(async () => {
    const mine = ++version.current;
    setData(null);
    setError(null);
    try {
      const answer = await apiRequest<CommissionDetail>(
        `/commissions/detail${query({ branchId, userId, month })}`,
      );
      if (mine === version.current) setData(answer);
    } catch (reason) {
      if (mine === version.current)
        setError(
          commissionError(
            reason,
            isArabic,
            isArabic ? "تعذر تحميل التفاصيل." : "Could not load the details.",
          ),
        );
    }
  }, [branchId, userId, month, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  if (error)
    return (
      <InlineAlert
        action={
          <Button onClick={() => void load()} size="sm" variant="secondary">
            {p("إعادة المحاولة", "Try again")}
          </Button>
        }
        message={error}
      />
    );
  if (!data) return <LoadingState label={p("جارٍ التحميل…", "Loading…")} />;

  const cash = (amount: string, currency: string) => (
    <bdi className="whitespace-nowrap tabular-nums">
      {money(amount, currency, isArabic)}
    </bdi>
  );
  const columns: DataTableColumn<DetailRow>[] = [
    {
      key: "date",
      header: p("اليوم", "Day"),
      cell: (row) => dayText(row.date, isArabic),
      sortValue: (row) => row.date,
    },
    {
      key: "what",
      header: p("عن ماذا", "For"),
      cell: (row) => (
        <span>
          <span className="block font-bold">
            {say(KINDS[row.kind], isArabic)}
          </span>
          <span className="block text-xs text-slate-500">
            {row.kind === "SESSION" ? (
              row.title
            ) : (
              <>
                <bdi>{row.title}</bdi>
                {row.member && ` · ${row.member}`}
              </>
            )}
            {(row.source === "RELEASE" || row.source === "SESSION_BACK") &&
              ` · ${say(SOURCES[row.source], isArabic)}`}
          </span>
        </span>
      ),
    },
    {
      key: "base",
      header: p("المُحصّل", "Collected"),
      cell: (row) => (row.base ? cash(row.base, row.currency) : "—"),
      sortValue: (row) => (row.base ? Number(row.base) : null),
    },
    {
      key: "rate",
      header: p("النسبة", "Rate"),
      cell: (row) =>
        row.rate ? (
          <bdi className="tabular-nums">{rateText(row.rate)}</bdi>
        ) : (
          "—"
        ),
    },
    {
      key: "amount",
      header: p("العمولة", "Commission"),
      cell: (row) => (
        <span className="font-bold">{cash(row.amount, row.currency)}</span>
      ),
      sortValue: (row) => Number(row.amount),
    },
    {
      key: "state",
      header: p("الحالة", "State"),
      hidden: !states,
      cell: (row) => (
        <StatusBadge
          className="whitespace-nowrap"
          status={STATES[row.state].key}
          tone={STATES[row.state].tone}
        >
          {say(STATES[row.state], isArabic)}
        </StatusBadge>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <DataTable
        columns={columns}
        empty={
          <EmptyState
            description={p(
              "يظهر هنا كل مبلغ حُصّل وكل جلسة تمت ولها عمولة.",
              "Every payment collected and every session done that earns a commission shows here.",
            )}
            icon={<AppIcon name="commissions" variant="tile" />}
            title={p("لا عمولات في هذا الشهر", "No commissions this month")}
          />
        }
        isArabic={isArabic}
        label={p("تفاصيل العمولة", "What the commission is made of")}
        pageSize={25}
        rowKey={(row) => `${row.source}:${row.sourceId}`}
        rows={data.rows}
      />
      {data.truncated && (
        <p className="text-xs text-slate-500">
          {p(
            `يظهر أحدث ${data.rows.length} من ${data.count}.`,
            `The newest ${data.rows.length} of ${data.count} are shown.`,
          )}
        </p>
      )}
    </div>
  );
}
