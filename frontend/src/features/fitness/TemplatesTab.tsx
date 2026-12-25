import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import type { ScreenLayout } from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  Panel,
} from "../../shared/ui/Primitives";
import { SearchField } from "../../shared/ui/SearchField";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import TemplateEditor from "./TemplateEditor";
import {
  daysText,
  fitnessError,
  weeksText,
  type Exercise,
  type Kind,
  type Meal,
  type Template,
  type TemplateSummary,
} from "./fitnessShared";

// FIT-PLANS-01: the club's ready plans of one kind. A package can give one to whoever buys it (Packages → edit).
type Props = {
  kind: Kind;
  library: readonly (Exercise | Meal)[];
  canManage: boolean;
  canAdd: boolean;
  layout: ScreenLayout;
  isArabic: boolean;
};

export default function TemplatesTab({
  kind,
  library,
  canManage,
  canAdd,
  layout,
  isArabic,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [list, setList] = useState<TemplateSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<{
    template: Template | null;
    copy: boolean;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      setList(
        await apiRequest<TemplateSummary[]>(
          `/fitness/templates${query({ kind })}`,
        ),
      );
      setError(null);
    } catch (reason) {
      setError(
        fitnessError(
          reason,
          isArabic,
          p("تعذر تحميل القوالب.", "Could not load the templates."),
        ),
      );
    }
  }, [kind, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  async function open(id: string, copy: boolean) {
    try {
      const template = await apiRequest<Template>(
        `/fitness/templates/${encodeURIComponent(id)}`,
      );
      setEditing({ template, copy });
    } catch (reason) {
      notify(
        fitnessError(
          reason,
          isArabic,
          p("تعذر فتح القالب.", "Could not open the template."),
        ),
        { tone: "error" },
      );
    }
  }

  const words = search.trim().toLowerCase();
  const shown = (list ?? []).filter(
    (t) =>
      !words ||
      t.name.toLowerCase().includes(words) ||
      (t.goal ?? "").toLowerCase().includes(words),
  );

  return (
    <div className="space-y-4">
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
      <Panel className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <SearchField
            className="min-w-60 flex-1"
            clearLabel={p("مسح البحث", "Clear the search")}
            label={p("ابحث عن قالب", "Search the templates")}
            onChange={setSearch}
            showLabel
            value={search}
          />
          {canAdd && (
            <Button onClick={() => setEditing({ template: null, copy: false })}>
              {p("قالب جديد", "New template")}
            </Button>
          )}
        </div>
        {list === null && !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
        )}
        {list !== null && shown.length === 0 && (
          <EmptyState
            description={
              words
                ? p("جرّب اسماً آخر.", "Try another name.")
                : p(
                    "القالب خطة جاهزة تملأ بها خطة أي عضو في ثوانٍ.",
                    "A template is a ready plan that fills in any member's plan in seconds.",
                  )
            }
            icon={<AppIcon name="fitness" variant="tile" />}
            title={p("لا قوالب هنا", "No templates here")}
          />
        )}
        <ul className="divide-y divide-slate-100 text-sm">
          {shown.map((t) => (
            <li
              className="flex flex-wrap items-center justify-between gap-3 py-3"
              key={t.id}
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-bold">
                  {t.name}
                  {!t.isActive && (
                    <StatusBadge>{p("موقوف", "Switched off")}</StatusBadge>
                  )}
                  {t.packageCount > 0 && (
                    <StatusBadge tone="info">
                      {p(
                        `مع ${t.packageCount} من الباقات`,
                        `With ${t.packageCount} package${t.packageCount === 1 ? "" : "s"}`,
                      )}
                    </StatusBadge>
                  )}
                </p>
                <p className="text-xs text-slate-500">
                  {[
                    daysText(t.days, isArabic),
                    weeksText(t.weeks, isArabic),
                    kind === "WORKOUT"
                      ? p(
                          `عدد التمارين ${t.lineCount}`,
                          `${t.lineCount} exercises`,
                        )
                      : p(`عدد الوجبات ${t.lineCount}`, `${t.lineCount} meals`),
                    t.dailyCalories !== null &&
                      p(
                        `${t.dailyCalories} سعرة في اليوم`,
                        `${t.dailyCalories} kcal a day`,
                      ),
                    t.goal,
                    t.createdBy.name &&
                      p(`كتبه ${t.createdBy.name}`, `By ${t.createdBy.name}`),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              {canManage && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={() => void open(t.id, false)}
                    size="sm"
                    variant="secondary"
                  >
                    {p("تعديل", "Edit")}
                  </Button>
                  {canAdd && (
                    <Button
                      onClick={() => void open(t.id, true)}
                      size="sm"
                      variant="tertiary"
                    >
                      {p("نسخ إلى قالب جديد", "Copy to a new one")}
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </Panel>
      {editing && (
        <TemplateEditor
          copy={editing.copy}
          isArabic={isArabic}
          kind={kind}
          layout={layout}
          library={library}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            notify(p("حُفظ القالب.", "Template saved."), { tone: "success" });
            void load();
          }}
          template={editing.template}
        />
      )}
    </div>
  );
}
