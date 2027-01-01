import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { BarSeries } from "../../shared/ui/Charts";
import { LoadingState } from "../../shared/ui/Primitives";
import { query } from "../hr/hrShared";
import { localeOf, monthText } from "../targets/targetsShared";
import {
  countText,
  goalText,
  sessionsText,
  trainerTargetError,
  type TrainerTargetHistory,
} from "./trainerTargetsShared";

// TRN-TARGETS-01: one trainer's sessions in the last six months, each beside the target of its month.
type Props = { branchId: string; trainerId: string; isArabic: boolean };

export default function TrainerTargetChart({
  branchId,
  trainerId,
  isArabic,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [data, setData] = useState<TrainerTargetHistory | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    apiRequest<TrainerTargetHistory>(
      `/trainer-targets/history${query({ branchId, trainerId, months: "6" })}`,
    )
      .then((answer) => {
        if (active) setData(answer);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            trainerTargetError(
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
  }, [branchId, trainerId, isArabic]);

  if (error)
    return (
      <p className="text-sm text-rose-700" role="alert">
        {error}
      </p>
    );
  if (!data)
    return <LoadingState label={p("جارٍ التحميل…", "Loading…")} rows={2} />;
  if (!data.months.some((one) => one.sessions > 0))
    return (
      <p className="text-sm text-slate-500">
        {p(
          "لا جلسات في آخر ستة أشهر.",
          "No sessions in the last six months.",
        )}
      </p>
    );

  // The month that is not over yet is no answer.
  const over = data.months.filter(
    (one) => one.status === "REACHED" || one.status === "MISSED",
  );
  const reached = over.filter((one) => one.status === "REACHED").length;
  return (
    <BarSeries
      bars={data.months.map((one) => ({
        key: one.month,
        label:
          one.target === null
            ? monthText(one.month, isArabic)
            : p(
                `${monthText(one.month, true)}، الهدف ${goalText({ sessions: one.target, renewalPercent: one.renewalPercent }, true)}`,
                `${monthText(one.month, false)}, target ${goalText({ sessions: one.target, renewalPercent: one.renewalPercent }, false)}`,
              ),
        short: monthText(one.month, isArabic, "short"),
        value: one.sessions,
      }))}
      isArabic={isArabic}
      locale={localeOf(isArabic)}
      name={p("الجلسات شهراً بشهر", "Sessions month by month")}
      summary={
        over.length === 0
          ? p("جلسات آخر ستة أشهر.", "Sessions of the last six months.")
          : p(
              `تحقق الهدف في ${countText(reached, true)} من ${countText(over.length, true)} من الأشهر التي لها هدف.`,
              `The target was reached in ${reached} of ${over.length} months that had one.`,
            )
      }
      valueText={(value) => sessionsText(value, isArabic)}
    />
  );
}
