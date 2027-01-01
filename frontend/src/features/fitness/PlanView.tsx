import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { BackArrow } from "../../shared/ui/DirectionIcons";
import { InlineAlert, LoadingState, Panel } from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import { Copy, Printer } from "../../shared/ui/solidGlyphs";
import PlanEditor from "./PlanEditor";
import {
  MUSCLES,
  SLOTS,
  STATES,
  datesText,
  fitnessError,
  lineFigures,
  planAsText,
  say,
  totalText,
  type Exercise,
  type Meal,
  type Plan,
} from "./fitnessShared";

// FIT-PLANS-01: one plan, day by day, to read with the member, print or paste into a message.
type Props = {
  planId: string;
  branchId: string;
  libraryOf: (kind: Plan["kind"]) => readonly (Exercise | Meal)[];
  layout: ScreenLayout;
  isArabic: boolean;
  onBack: () => void;
  onChanged: () => void;
};

export default function PlanView({
  planId,
  branchId,
  libraryOf,
  layout,
  isArabic,
  onBack,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setPlan(
        await apiRequest<Plan>(`/fitness/plans/${encodeURIComponent(planId)}`),
      );
    } catch (reason) {
      setError(
        fitnessError(
          reason,
          isArabic,
          p("تعذر فتح الخطة.", "Could not open the plan."),
        ),
      );
    }
  }, [planId, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  async function copy(open: Plan) {
    try {
      await navigator.clipboard.writeText(planAsText(open, isArabic));
      notify(
        p("نُسخت الخطة. الصقها في رسالة.", "Copied. Paste it into a message."),
        { tone: "success" },
      );
    } catch {
      notify(p("تعذر النسخ من هذا المتصفح.", "This browser could not copy."), {
        tone: "error",
      });
    }
  }

  async function end(open: Plan) {
    const yes = await askConfirm({
      title: p("إنهاء هذه الخطة؟", "End this plan?"),
      message: p(
        `تبقى خطة «${open.name}» في سجل ${open.member.fullName}، ولا تُعدّل بعد ذلك.`,
        `"${open.name}" stays in ${open.member.fullName}'s history and can no longer be changed.`,
      ),
      tone: "danger",
      confirmLabel: p("إنهاء الخطة", "End the plan"),
    });
    if (!yes) return;
    setBusy(true);
    try {
      setPlan(
        await apiRequest<Plan>(
          `/fitness/plans/${encodeURIComponent(open.id)}/end`,
          { method: "POST" },
        ),
      );
      onChanged();
    } catch (reason) {
      notify(
        fitnessError(
          reason,
          isArabic,
          p("تعذر إنهاء الخطة.", "Could not end the plan."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button onClick={onBack} variant="secondary">
          <BackArrow />
          {p("كل الخطط", "All plans")}
        </Button>
        {plan && (
          <div className="flex flex-wrap gap-2">
            {isShown(layout, "buttons", "copy") && (
              <Button onClick={() => void copy(plan)} variant="secondary">
                <Copy aria-hidden="true" className="h-4 w-4" />
                {p("نسخ كنص", "Copy as text")}
              </Button>
            )}
            {isShown(layout, "buttons", "print") && (
              <Button onClick={() => window.print()} variant="secondary">
                <Printer aria-hidden="true" className="h-4 w-4" />
                {p("طباعة", "Print")}
              </Button>
            )}
            {plan.canManage && (
              <>
                <Button onClick={() => setEditing(true)} variant="secondary">
                  {p("تعديل", "Edit")}
                </Button>
                <Button
                  loading={busy}
                  onClick={() => void end(plan)}
                  variant="tertiary"
                >
                  {p("إنهاء الخطة", "End the plan")}
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      {error && (
        <InlineAlert
          action={
            <Button onClick={() => void load()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={error}
        />
      )}
      {!plan && !error && (
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
      )}
      {plan && (
        <div dir={isArabic ? "rtl" : "ltr"} id="fitness-print-view">
          <Panel className="space-y-5">
            <header className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-black">{plan.name}</h2>
                <StatusBadge tone={STATES[plan.state].tone}>
                  {say(STATES[plan.state], isArabic)}
                </StatusBadge>
              </div>
              <p className="text-sm">
                <a
                  className="font-bold text-indigo-700 underline"
                  href={`#/members/${encodeURIComponent(plan.member.id)}`}
                >
                  {plan.member.fullName}
                </a>{" "}
                · {datesText(plan, isArabic)}
              </p>
              {plan.goal && (
                <p className="text-sm">
                  {p("الهدف", "Goal")}: {plan.goal}
                </p>
              )}
              <p className="text-xs text-slate-500">
                {plan.fromPackage
                  ? p("جاءت مع الباقة", "Came with the package")
                  : p(
                      `كتبها ${plan.createdBy.name ?? "موظف"}`,
                      `Written by ${plan.createdBy.name ?? "a staff member"}`,
                    )}
              </p>
            </header>
            {Array.from({ length: plan.days }, (_, i) => i + 1).map((day) => {
              const lines = plan.lines.filter((l) => l.dayNo === day);
              const total = plan.totals.find((t) => t.dayNo === day);
              return (
                <section className="space-y-2" key={day}>
                  <h3 className="font-extrabold">
                    {p(`اليوم ${day}`, `Day ${day}`)}
                  </h3>
                  {lines.length === 0 && (
                    <p className="text-sm text-slate-500">
                      {p("راحة", "Rest")}
                    </p>
                  )}
                  <ol className="divide-y divide-slate-100 text-sm">
                    {lines.map((line, at) => {
                      const figures = lineFigures(line, isArabic);
                      const about = line.exercise
                        ? [
                            say(MUSCLES[line.exercise.muscleGroup], isArabic),
                            line.exercise.equipment,
                          ]
                        : [
                            line.slot ? say(SLOTS[line.slot], isArabic) : null,
                            line.meal?.allergens
                              ? `${p("يحتوي على", "Contains")} ${line.meal.allergens}`
                              : null,
                          ];
                      return (
                        <li className="space-y-1 py-2" key={at}>
                          <p className="flex flex-wrap justify-between gap-2">
                            <span className="font-bold">{line.name}</span>
                            <span className="tabular-nums">{figures}</span>
                          </p>
                          <p className="text-xs text-slate-500">
                            {about.filter(Boolean).join(" · ")}
                          </p>
                          {line.exercise?.instructions && (
                            <p className="whitespace-pre-line text-xs">
                              {line.exercise.instructions}
                            </p>
                          )}
                          {line.meal?.ingredients && (
                            <p className="whitespace-pre-line text-xs">
                              {line.meal.ingredients}
                            </p>
                          )}
                          {line.note && <p className="text-xs">{line.note}</p>}
                          {line.exercise?.videoUrl && (
                            <a
                              className="text-xs font-bold text-indigo-700 underline"
                              href={line.exercise.videoUrl}
                              rel="noreferrer noopener"
                              target="_blank"
                            >
                              {p("شاهد طريقة الأداء", "Watch how it is done")}
                            </a>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                  {total && (
                    <p className="text-xs font-bold text-slate-600">
                      {p("مجموع اليوم", "The day's total")}:{" "}
                      {totalText(total, isArabic)}
                    </p>
                  )}
                </section>
              );
            })}
            {plan.note && (
              <p className="whitespace-pre-line rounded-2xl bg-slate-50 p-3 text-sm">
                {plan.note}
              </p>
            )}
          </Panel>
        </div>
      )}
      {plan && editing && (
        <PlanEditor
          branchId={branchId}
          isArabic={isArabic}
          kind={plan.kind}
          layout={layout}
          library={libraryOf(plan.kind)}
          member={null}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            setPlan(saved);
            notify(p("حُفظت الخطة.", "Plan saved."), { tone: "success" });
            onChanged();
          }}
          plan={plan}
        />
      )}
    </div>
  );
}
