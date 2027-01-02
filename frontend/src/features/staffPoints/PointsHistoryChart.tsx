import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { BarSeries } from "../../shared/ui/Charts";
import { query } from "../hr/hrShared";
import { localeOf, monthText } from "../targets/targetsShared";
import { pointsText, type PointsHistory } from "./staffPointsShared";

/** POINTS-01: the last six months of one person at one branch; of the reader when nobody is named. Null while it loads. */
export function usePointsHistory(
  branchId: string | null,
  employeeProfileId?: string,
): PointsHistory | null {
  const [data, setData] = useState<PointsHistory | null>(null);
  useEffect(() => {
    let active = true;
    setData(null);
    if (!branchId) return;
    apiRequest<PointsHistory>(
      `/hr/points/one${query({ branchId, employeeProfileId, months: "6" })}`,
    )
      .then((answer) => {
        if (active) setData(answer);
      })
      // The screen around it still works; the months before are extra.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [branchId, employeeProfileId]);
  return data;
}

/** The totals month by month. One month alone is no comparison, so it draws nothing. */
export default function PointsHistoryChart({
  history,
  isArabic,
  month,
}: {
  history: PointsHistory | null;
  isArabic: boolean;
  /** The month on the screen around it; without one, or when it is older, the newest is read out first. */
  month?: string;
}) {
  const counted = history?.months.filter((one) => one.active) ?? [];
  if (!history || counted.length < 2) return null;
  const best = counted.reduce((top, one) =>
    one.total > top.total ? one : top,
  );
  return (
    <BarSeries
      bars={history.months.map((one) => ({
        key: one.month,
        label: monthText(one.month, isArabic),
        short: monthText(one.month, isArabic, "short"),
        value: one.active ? one.total : null,
      }))}
      hiddenText={isArabic ? "كانت النقاط متوقفة" : "Points were off"}
      isArabic={isArabic}
      locale={localeOf(isArabic)}
      name={isArabic ? "النقاط شهراً بشهر" : "Points month by month"}
      opensOn="newest"
      opensOnKey={month}
      summary={
        isArabic
          ? `الأعلى في ${monthText(best.month, true)}: ${pointsText(best.total, true)}.`
          : `The most in ${monthText(best.month, false)}: ${pointsText(best.total, false)}.`
      }
      valueText={(value) => pointsText(value, isArabic)}
    />
  );
}
