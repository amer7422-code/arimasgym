import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { Button, SelectField } from "../../shared/ui/Controls";
import { InlineAlert, Panel } from "../../shared/ui/Primitives";
import {
  FITNESS_READERS,
  daysText,
  fitnessError,
  type Kind,
  type PackageTemplates,
  type TemplateSummary,
} from "./fitnessShared";

// FIT-PLANS-01: the workout and meal template that come with a package. A sale copies them into the member's own plans
// while "assign package templates" is on in the package policy; a later change here touches new subscriptions only.
export default function PackageTemplatesEditor({
  planId,
  isArabic,
}: {
  planId: string;
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const allowed = FITNESS_READERS.some((code) => auth.hasPermission(code));
  const [current, setCurrent] = useState<PackageTemplates | null>(null);
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [chosen, setChosen] = useState({ workout: "", meal: "" });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function take(answer: PackageTemplates) {
    setCurrent(answer);
    setChosen({
      workout: answer.workout?.id ?? "",
      meal: answer.meal?.id ?? "",
    });
  }

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    Promise.all([
      apiRequest<PackageTemplates>(
        `/plans/${encodeURIComponent(planId)}/fitness-templates`,
      ),
      apiRequest<TemplateSummary[]>("/fitness/templates"),
    ])
      .then(([answer, list]) => {
        if (!active) return;
        take(answer);
        setTemplates(list);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            fitnessError(
              reason,
              isArabic,
              p(
                "تعذر تحميل قوالب الباقة.",
                "Could not load the package's templates.",
              ),
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [allowed, planId, isArabic]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      take(
        await apiRequest<PackageTemplates>(
          `/plans/${encodeURIComponent(planId)}/fitness-templates`,
          {
            method: "PUT",
            body: {
              workoutTemplateId: chosen.workout || null,
              mealTemplateId: chosen.meal || null,
            },
          },
        ),
      );
      setSaved(true);
    } catch (reason) {
      setError(
        fitnessError(
          reason,
          isArabic,
          p(
            "تعذر حفظ قوالب الباقة.",
            "Could not save the package's templates.",
          ),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  if (!allowed) return null;
  const choice = (key: "workout" | "meal", kind: Kind, label: string) => (
    <SelectField
      label={label}
      name={key}
      onChange={(e) => {
        setSaved(false);
        setChosen((c) => ({ ...c, [key]: e.target.value }));
      }}
      value={chosen[key]}
    >
      <option value="">{p("بلا قالب", "No template")}</option>
      {templates
        .filter((t) => t.kind === kind && (t.isActive || t.id === chosen[key]))
        .map((t) => (
          <option key={t.id} value={t.id}>
            {t.name} · {daysText(t.days, isArabic)}
            {!t.isActive && ` · ${p("موقوف", "switched off")}`}
          </option>
        ))}
    </SelectField>
  );

  return (
    <Panel className="space-y-4">
      <div>
        <h2 className="text-base font-extrabold text-slate-950">
          {p("خطط تأتي مع الباقة", "Plans that come with the package")}
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          {p(
            "يحصل العضو على نسخة منها عند الاشتراك، ولا تحل محل خطة جارية. التعديل لا يغيّر الخطط التي أُعطيت.",
            "The member gets a copy on subscribing, and it never replaces a running plan. A change does not alter plans already given.",
          )}
        </p>
      </div>
      {error && <InlineAlert message={error} />}
      {current && (
        <>
          {!current.assignOnSale && (
            <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
              {p(
                "لن تُعطى الآن: «تعيين قوالب الباقة تلقائياً» متوقف في إعدادات الاشتراكات، سياسة الباقات.",
                "Not given yet: Assign package templates automatically is off in the subscription settings, package policy.",
              )}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {choice(
              "workout",
              "WORKOUT",
              p("قالب التمارين", "Workout template"),
            )}
            {choice("meal", "MEAL", p("قالب الوجبات", "Meal template"))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button loading={saving} onClick={() => void save()}>
              {p("حفظ القوالب", "Save the templates")}
            </Button>
            {saved && (
              <span className="text-sm text-emerald-700" role="status">
                {p("حُفظت قوالب الباقة.", "Package templates saved.")}
              </span>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}
