import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { ForwardChevron } from "../../shared/ui/DirectionIcons";
import { ProgressRing } from "../../shared/ui/Shapes";
import { query } from "../hr/hrShared";
import {
  TARGETS_HASH,
  TARGET_READERS,
  daysText,
  money,
  percentText,
  progressSentence,
  say,
  statusWords,
  type TargetRow,
  type Targets,
} from "./targetsShared";

// TARGETS-01: this month's target on the dashboard: the branch's for whoever sees it, and one's own. It shows nothing
// until a target is written, and nothing when it cannot load: the page itself says what went wrong.
export default function TargetGlance({ isArabic }: { isArabic: boolean }) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { branchId, hasPermission } = useAuth();
  const layout = useScreenLayout("targets");
  const allowed =
    TARGET_READERS.some((code) => hasPermission(code)) &&
    isShown(layout, "columns", "dashboardCard");
  const pace = isShown(layout, "columns", "pace");
  const [data, setData] = useState<Targets | null>(null);

  useEffect(() => {
    setData(null);
    if (!allowed || !branchId) return undefined;
    let active = true;
    apiRequest<Targets>(`/targets${query({ branchId })}`)
      .then((answer) => {
        if (active && answer?.can) setData(answer);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [allowed, branchId]);

  const shown = (
    [
      [data?.mine, p("هدفي هذا الشهر", "My target this month")],
      [data?.branch, p("هدف الفرع هذا الشهر", "The branch's target this month")],
    ] as [TargetRow | null | undefined, string][]
  ).filter((one): one is [TargetRow, string] => Boolean(one[0]?.target));
  if (!data || shown.length === 0) return null;

  return (
    <div className="grid gap-3 sm:grid-cols-2" data-testid="target-glance">
      {shown.map(([row, title]) => {
        if (!row.progress) return null;
        const words = statusWords(row.progress.status, pace);
        const left = daysText(data.daysLeft, isArabic);
        return (
          <a
            className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 hover:bg-slate-50"
            href={TARGETS_HASH}
            key={title}
          >
            <ProgressRing
              centre={percentText(row.progress.percent, isArabic)}
              label={progressSentence(row, isArabic) ?? title}
              max={100}
              tone={words.ring}
              value={row.progress.percent}
            />
            <span className="min-w-0 flex-1">
              <strong className="block font-black">{title}</strong>
              <span className="mt-1 block text-sm text-slate-600">
                {row.progress.status === "REACHED" ? (
                  say(words, isArabic)
                ) : (
                  <>
                    {p("المتبقي ", "Still to sell: ")}
                    <bdi className="font-bold tabular-nums">
                      {money(row.progress.remaining, row.currency, isArabic)}
                    </bdi>
                    {` · ${left}`}
                  </>
                )}
              </span>
            </span>
            <ForwardChevron className="h-4 w-4 shrink-0 text-slate-400" />
          </a>
        );
      })}
    </div>
  );
}
