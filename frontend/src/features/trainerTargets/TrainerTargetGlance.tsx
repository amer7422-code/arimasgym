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
  daysText,
  percentText,
  say,
  statusWords,
} from "../targets/targetsShared";
import {
  TRAINER_TARGETS_HASH,
  sessionsText,
  trainerSentence,
  type TrainerTargets,
} from "./trainerTargetsShared";

// TRN-TARGETS-01: this month's target in the trainer's workspace. It shows nothing until a target is written, and nothing
// when it cannot load: the page itself says what went wrong.
export default function TrainerTargetGlance({
  isArabic,
}: {
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { branchId, hasPermission } = useAuth();
  const layout = useScreenLayout("trainerTargets");
  const allowed =
    hasPermission("trainer.target.own") &&
    isShown(layout, "columns", "workspace");
  const pace = isShown(layout, "columns", "pace");
  const [data, setData] = useState<TrainerTargets | null>(null);

  useEffect(() => {
    setData(null);
    if (!allowed || !branchId) return undefined;
    let active = true;
    apiRequest<TrainerTargets>(`/trainer-targets${query({ branchId })}`)
      .then((answer) => {
        if (active && answer?.can) setData(answer);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [allowed, branchId]);

  const row = data?.mine;
  if (!data || !row?.target || !row.progress) return null;
  const { progress } = row;
  const words = statusWords(progress.status, pace);
  return (
    <a
      className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:bg-slate-50"
      data-testid="trainer-target-glance"
      href={TRAINER_TARGETS_HASH}
    >
      <ProgressRing
        centre={percentText(progress.percent, isArabic)}
        label={trainerSentence(row, isArabic) ?? ""}
        max={100}
        tone={words.ring}
        value={progress.percent}
      />
      <span className="min-w-0 flex-1">
        <strong className="block font-black">
          {p("هدفي هذا الشهر", "My target this month")}
        </strong>
        <span className="mt-1 block text-sm text-slate-600">
          {progress.remaining > 0
            ? [
                p(
                  `المتبقي ${sessionsText(progress.remaining, true)}`,
                  `${sessionsText(progress.remaining, false)} left`,
                ),
                daysText(data.daysLeft, isArabic),
              ].join(" · ")
            : say(words, isArabic)}
        </span>
      </span>
      <ForwardChevron className="h-4 w-4 shrink-0 text-slate-400" />
    </a>
  );
}
