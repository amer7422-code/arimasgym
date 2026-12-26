import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { BarSeries } from "../../shared/ui/Charts";
import { LoadingState } from "../../shared/ui/Primitives";
import { formatNumber } from "../../shared/formatters";
import { query } from "../hr/hrShared";
import {
  fromCents,
  localeOf,
  money,
  monthText,
  targetError,
  type TargetHistory,
} from "./targetsShared";

// TARGETS-01: what was sold in the last six months, beside each month's target, for a branch or for one seller.
type Props = {
  branchId: string;
  sellerId: string | null;
  isArabic: boolean;
  /** Shown when nothing was sold; nothing at all when left out. */
  empty?: string;
};

export default function TargetHistoryChart({
  branchId,
  sellerId,
  isArabic,
  empty,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [data, setData] = useState<TargetHistory | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    apiRequest<TargetHistory>(
      `/targets/history${query({ branchId, sellerId: sellerId ?? undefined, months: "6" })}`,
    )
      .then((answer) => {
        if (active) setData(answer);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            targetError(
              reason,
              isArabic,
              isArabic
                ? "تعذر تحميل الأشهر السابقة."
                : "Could not load the months before.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, sellerId, isArabic]);

  if (error)
    return (
      <p className="text-sm text-rose-700" role="alert">
        {error}
      </p>
    );
  if (!data) return <LoadingState label={p("جارٍ التحميل…", "Loading…")} rows={2} />;

  // Bars of two currencies cannot stand on one scale: the months in the latest currency only.
  const currency = data.months.at(-1)?.currency ?? "";
  const months = data.months.filter((one) => one.currency === currency);
  if (!months.some((one) => Number(one.sold) > 0))
    return empty ? <p className="text-sm text-slate-500">{empty}</p> : null;

  // The month that is not over yet is no answer.
  const over = months.filter(
    (one) => one.status === "REACHED" || one.status === "MISSED",
  );
  const reached = over.filter((one) => one.status === "REACHED").length;
  const count = (value: number) => formatNumber(value, localeOf(isArabic));
  const summary =
    over.length === 0
      ? p("مبيعات آخر ستة أشهر.", "Sales of the last six months.")
      : p(
          `تحقق الهدف في ${count(reached)} من ${count(over.length)} من الأشهر التي لها هدف.`,
          `The target was reached in ${reached} of ${over.length} months that had one.`,
        );

  return (
    <BarSeries
      bars={months.map((one) => ({
        key: one.month,
        label: one.target
          ? p(
              `${monthText(one.month, true)}، الهدف ${money(one.target, currency, true)}`,
              `${monthText(one.month, false)}, target ${money(one.target, currency, false)}`,
            )
          : monthText(one.month, isArabic),
        short: monthText(one.month, isArabic, "short"),
        value: Number(one.sold),
      }))}
      isArabic={isArabic}
      locale={localeOf(isArabic)}
      name={p("المبيعات شهراً بشهر", "Sales month by month")}
      summary={summary}
      valueText={(value) =>
        money(fromCents(Math.round(value * 100)), currency, isArabic)
      }
    />
  );
}
