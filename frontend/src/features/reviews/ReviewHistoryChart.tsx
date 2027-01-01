import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { BarSeries } from "../../shared/ui/Charts";
import { query } from "../hr/hrShared";
import { localeOf, monthText } from "../targets/targetsShared";
import {
  averageText,
  outOfText,
  TOP_SCORE,
  type ReviewHistory,
} from "./reviewsShared";

/** REVIEWS-01: the last six months of one person at one branch. Null while it loads, or when it cannot be read. */
export function useReviewHistory(
  branchId: string | null,
  employeeProfileId: string | null,
): ReviewHistory | null {
  const [data, setData] = useState<ReviewHistory | null>(null);
  useEffect(() => {
    let active = true;
    setData(null);
    if (!branchId || !employeeProfileId) return;
    apiRequest<ReviewHistory>(
      `/hr/reviews/history${query({ branchId, employeeProfileId, months: "6" })}`,
    )
      .then((answer) => {
        if (active) setData(answer);
      })
      // The review itself says what went wrong; the months before it are extra.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [branchId, employeeProfileId]);
  return data;
}

/** The averages month by month. One month alone is no comparison, so it draws nothing. */
export default function ReviewHistoryChart({
  history,
  isArabic,
}: {
  history: ReviewHistory | null;
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const scored =
    history?.months.flatMap((one) =>
      one.average === null ? [] : [one.average],
    ) ?? [];
  if (!history || scored.length < 2) return null;
  const mean = scored.reduce((sum, one) => sum + one, 0) / scored.length;
  return (
    <BarSeries
      bars={history.months.map((one) => ({
        key: one.month,
        label: monthText(one.month, isArabic),
        short: monthText(one.month, isArabic, "short"),
        value: one.average,
      }))}
      hiddenText={p("بلا تقييم", "No review")}
      isArabic={isArabic}
      locale={localeOf(isArabic)}
      name={p("التقييم شهراً بشهر", "Reviews month by month")}
      opensOn="newest"
      outOf={TOP_SCORE}
      summary={p(
        `متوسط آخر ستة أشهر ${averageText(mean, true)}.`,
        `The last six months average ${averageText(mean, false)}.`,
      )}
      valueText={(value) => outOfText(value, isArabic)}
    />
  );
}
