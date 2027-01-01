import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button } from "../../shared/ui/Controls";
import {
  EmptyState,
  InlineAlert,
  PageHeader,
} from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import LibraryTab from "./LibraryTab";
import PlanEditor from "./PlanEditor";
import { PlanAnalytics } from "./PlanFigures";
import PlanView from "./PlanView";
import PlansTab from "./PlansTab";
import TemplatesTab from "./TemplatesTab";
import {
  fitnessError,
  takeFitnessVisit,
  type Exercise,
  type Kind,
  type Meal,
} from "./fitnessShared";

// FIT-PLANS-01: Training → Workouts and nutrition: the members' plans, the club's ready templates and the library they
// are written from. Linked to the rest of the app: the member's file and the trainer workspace open a plan or start one,
// a package gives its templates on a sale, and the health profile speaks up while a plan is written. Settings → Staff and
// permissions → Customise workouts and nutrition hides any part.

type View = "plans" | "templates" | "library" | "analytics";
type Writing = {
  kind: Kind;
  member: { id: string; fullName: string } | null;
};
type Props = { isArabic: boolean; onOpenSettings?: () => void };

const KINDS: Record<Kind, { ar: string; en: string; part: string }> = {
  WORKOUT: { ar: "التمارين", en: "Workouts", part: "workouts" },
  MEAL: { ar: "التغذية", en: "Nutrition", part: "meals" },
};
const KIND_KEYS = Object.keys(KINDS) as Kind[];

export default function FitnessPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("fitness");
  const [visit] = useState(takeFitnessVisit);
  const canManageLibrary = auth.hasPermission("fitness.library.manage");
  const canWrite =
    (auth.hasPermission("fitness.plan.manage") ||
      auth.hasPermission("fitness.plan.own")) &&
    isShown(layout, "buttons", "assign");
  const canSeePlans =
    auth.hasPermission("fitness.plan.read") ||
    auth.hasPermission("fitness.plan.manage") ||
    auth.hasPermission("fitness.plan.own");

  const kinds = KIND_KEYS.filter((k) =>
    isShown(layout, "columns", KINDS[k].part),
  );
  const [chosenKind, setKind] = useState<Kind>(
    visit && "kind" in visit ? visit.kind : "WORKOUT",
  );
  const kind = kinds.includes(chosenKind) ? chosenKind : kinds[0];
  const views = (
    ["plans", "templates", "library", "analytics"] as const
  ).filter(
    (v) =>
      (canSeePlans || (v !== "plans" && v !== "analytics")) &&
      isShown(layout, "columns", v),
  );
  const [chosenView, setView] = useState<View>("plans");
  const view = views.includes(chosenView) ? chosenView : views[0];
  const [openPlan, setOpenPlan] = useState<string | null>(
    visit && "open" in visit ? visit.open : null,
  );
  const [writing, setWriting] = useState<Writing | null>(
    visit && "kind" in visit
      ? { kind: visit.kind, member: visit.member }
      : null,
  );
  const [version, setVersion] = useState(0);

  const [exercises, setExercises] = useState<Exercise[] | null>(null);
  const [meals, setMeals] = useState<Meal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadLibrary = useCallback(async () => {
    try {
      const [allExercises, allMeals] = await Promise.all([
        apiRequest<Exercise[]>("/fitness/exercises"),
        apiRequest<Meal[]>("/fitness/meals"),
      ]);
      setExercises(allExercises);
      setMeals(allMeals);
      setError(null);
    } catch (reason) {
      setError(
        fitnessError(
          reason,
          isArabic,
          p("تعذر تحميل المكتبة.", "Could not load the library."),
        ),
      );
    }
  }, [isArabic]);
  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);
  const libraryOf = (k: Kind) => (k === "WORKOUT" ? exercises : meals) ?? [];

  const words: Record<View, string> = {
    plans: p("خطط الأعضاء", "Members' plans"),
    templates:
      kind === "MEAL"
        ? p("قوالب الوجبات", "Meal templates")
        : p("قوالب التمارين", "Workout templates"),
    library:
      kind === "MEAL"
        ? p("مكتبة الوجبات", "Meal library")
        : p("مكتبة التمارين", "Exercise library"),
    analytics: p("التحليلات", "Analytics"),
  };

  return (
    <div className="space-y-5">
      <PageHeader
        actions={
          onOpenSettings && (
            <Button onClick={onOpenSettings} variant="secondary">
              {p("تخصيص الصفحة", "Customise the page")}
            </Button>
          )
        }
        description={p(
          "خطط تمارين وتغذية لكل عضو، من قوالب ومكتبة جاهزة.",
          "Workout and nutrition plans for each member, from ready templates and a library.",
        )}
        eyebrow={p("التدريب", "Training")}
        icon="fitness"
        title={p("التمارين والتغذية", "Workouts and nutrition")}
      />
      {error && (
        <InlineAlert
          action={
            <Button
              onClick={() => void loadLibrary()}
              size="sm"
              variant="secondary"
            >
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={error}
        />
      )}
      {!branchId ? (
        <EmptyState
          description={p(
            "لكل فرع أعضاؤه وخططهم.",
            "Each branch has its own members and their plans.",
          )}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      ) : openPlan ? (
        <PlanView
          branchId={branchId}
          isArabic={isArabic}
          key={openPlan}
          layout={layout}
          libraryOf={libraryOf}
          onBack={() => setOpenPlan(null)}
          onChanged={() => setVersion((v) => v + 1)}
          planId={openPlan}
        />
      ) : !view || !kind ? (
        <EmptyState
          description={p(
            "أجزاء الصفحة مخفية من الإعدادات أو تحتاج صلاحية.",
            "The parts of this page are hidden in Settings or need a permission.",
          )}
          icon={<AppIcon name="fitness" variant="tile" />}
          title={p("لا شيء متاح هنا", "Nothing is open here")}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div
              aria-label={p("النوع", "Kind")}
              className="view-switch flex w-fit flex-wrap rounded-lg border border-slate-200 p-1"
              role="group"
            >
              {kinds.map((k) => (
                <button
                  aria-pressed={kind === k}
                  className={`rounded-md px-3 py-1 text-xs font-bold ${kind === k ? "bg-slate-900 text-white" : "text-slate-600"}`}
                  key={k}
                  onClick={() => setKind(k)}
                  type="button"
                >
                  {isArabic ? KINDS[k].ar : KINDS[k].en}
                </button>
              ))}
            </div>
            <div
              aria-label={p("العرض", "View")}
              className="view-switch flex w-fit flex-wrap rounded-lg border border-slate-200 p-1"
              role="group"
            >
              {views.map((v) => (
                <button
                  aria-pressed={view === v}
                  className={`rounded-md px-3 py-1 text-xs font-bold ${view === v ? "bg-slate-900 text-white" : "text-slate-600"}`}
                  key={v}
                  onClick={() => setView(v)}
                  type="button"
                >
                  {words[v]}
                </button>
              ))}
            </div>
          </div>
          {view === "plans" && (
            <PlansTab
              branchId={branchId}
              canWrite={canWrite}
              isArabic={isArabic}
              key={`${branchId}:${kind}`}
              kind={kind}
              layout={layout}
              onOpen={setOpenPlan}
              onWrite={(member) => setWriting({ kind, member })}
              version={version}
            />
          )}
          {view === "templates" && (
            <TemplatesTab
              canAdd={
                canManageLibrary && isShown(layout, "buttons", "addTemplate")
              }
              canManage={canManageLibrary}
              isArabic={isArabic}
              key={kind}
              kind={kind}
              layout={layout}
              library={libraryOf(kind)}
            />
          )}
          {view === "analytics" && (
            <PlanAnalytics
              branchId={branchId}
              isArabic={isArabic}
              key={`${branchId}:${kind}`}
              kind={kind}
              version={version}
            />
          )}
          {view === "library" && (
            <LibraryTab
              canAdd={
                canManageLibrary && isShown(layout, "buttons", "addToLibrary")
              }
              canImport={
                canManageLibrary &&
                auth.hasPermission("import.run") &&
                isShown(layout, "buttons", "importLibrary")
              }
              canManage={canManageLibrary}
              isArabic={isArabic}
              key={kind}
              kind={kind}
              library={kind === "WORKOUT" ? exercises : meals}
              onChanged={() => void loadLibrary()}
            />
          )}
        </>
      )}
      {branchId && writing && canWrite && (
        <PlanEditor
          branchId={branchId}
          isArabic={isArabic}
          kind={writing.kind}
          layout={layout}
          library={libraryOf(writing.kind)}
          member={writing.member}
          onClose={() => setWriting(null)}
          onSaved={(plan) => {
            setWriting(null);
            setVersion((v) => v + 1);
            setOpenPlan(plan.id);
            notify(p("حُفظت الخطة.", "Plan saved."), { tone: "success" });
          }}
          plan={null}
        />
      )}
    </div>
  );
}
