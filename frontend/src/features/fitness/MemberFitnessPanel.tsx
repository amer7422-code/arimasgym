import { useEffect, useState } from "react";
import { ApiError, apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import {
  FITNESS_READERS,
  STATES,
  datesText,
  fitnessError,
  goToFitness,
  say,
  type Kind,
  type MemberPlans,
  type PlanSummary,
} from "./fitnessShared";

// FIT-PLANS-01: the member's workout and meal plans in their file, with a button for the kind they have none of. A
// trainer sees it for their own members; for anybody else's the card stays away.
type Props = {
  memberId: string;
  memberName: string;
  isArabic: boolean;
  /** Changes when the member's subscriptions do: a package can hand out plans, so the card reads again. */
  version?: string;
};

export default function MemberFitnessPanel({
  memberId,
  memberName,
  isArabic,
  version = "",
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const layout = useScreenLayout("fitness");
  const allowed = FITNESS_READERS.some(
    (code) => code !== "fitness.library.manage" && auth.hasPermission(code),
  );
  const [mine, setMine] = useState<MemberPlans | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    apiRequest<MemberPlans>(
      `/members/${encodeURIComponent(memberId)}/fitness-plans`,
    )
      .then((answer) => {
        if (active) setMine(answer);
      })
      .catch((reason: unknown) => {
        // Somebody else's member: not an error, just not this trainer's.
        if (!active || (reason instanceof ApiError && reason.status === 403))
          return;
        setError(
          fitnessError(
            reason,
            isArabic,
            p("تعذر تحميل خطط العضو.", "Could not load the member's plans."),
          ),
        );
      });
    return () => {
      active = false;
    };
  }, [allowed, memberId, isArabic, version]);

  if (error)
    return (
      <p className="text-sm text-rose-700" role="alert">
        {error}
      </p>
    );
  if (!mine) return null;
  const kinds: [Kind, string, string][] = [
    ["WORKOUT", p("التمارين", "Workout"), "workouts"],
    ["MEAL", p("التغذية", "Nutrition"), "meals"],
  ];
  const shown = kinds.filter(([, , part]) => isShown(layout, "columns", part));
  if (shown.length === 0) return null;
  const ended = mine.plans.filter((x) => x.state === "ENDED");
  const canWrite = mine.canManage && isShown(layout, "buttons", "assign");

  const row = (plan: PlanSummary) => (
    <button
      className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl p-2 text-start text-sm hover:bg-slate-50"
      onClick={() => goToFitness({ open: plan.id })}
      type="button"
    >
      <span>
        <span className="block font-bold text-indigo-700">{plan.name}</span>
        <span className="block text-xs text-slate-500">
          {datesText(plan, isArabic)}
        </span>
      </span>
      <StatusBadge tone={STATES[plan.state].tone}>
        {say(STATES[plan.state], isArabic)}
      </StatusBadge>
    </button>
  );

  return (
    <section
      aria-label={p("خطط التمارين والتغذية", "Workout and nutrition plans")}
      className="space-y-3 border-t border-slate-100 pt-4"
    >
      <p className="text-sm font-bold text-slate-800">
        {p("خطط التمارين والتغذية", "Workout and nutrition plans")}
      </p>
      {shown.map(([kind, label]) => {
        const running = mine.plans.find(
          (x) => x.kind === kind && x.state !== "ENDED",
        );
        return (
          <div key={kind}>
            <p className="text-xs font-semibold text-slate-500">{label}</p>
            {running ? (
              row(running)
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2 text-sm text-slate-500">
                {p("لا خطة جارية", "No running plan")}
                {canWrite && (
                  <Button
                    onClick={() =>
                      goToFitness({
                        kind,
                        member: { id: memberId, fullName: memberName },
                      })
                    }
                    size="sm"
                    variant="secondary"
                  >
                    {p("كتابة خطة", "Write a plan")}
                  </Button>
                )}
              </div>
            )}
          </div>
        );
      })}
      {ended.length > 0 && (
        <Button
          aria-expanded={history}
          onClick={() => setHistory((open) => !open)}
          size="sm"
          variant="tertiary"
        >
          {history
            ? p("إخفاء الخطط السابقة", "Hide earlier plans")
            : p(
                `الخطط السابقة (${ended.length})`,
                `Earlier plans (${ended.length})`,
              )}
        </Button>
      )}
      {history && (
        <ul>
          {ended.map((plan) => (
            <li key={plan.id}>{row(plan)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
