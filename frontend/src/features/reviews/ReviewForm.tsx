import { useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  fieldRequired,
  fieldShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import { Button, TextAreaField, TextField } from "../../shared/ui/Controls";
import { InlineAlert } from "../../shared/ui/Primitives";
import { formatNumber } from "../../shared/formatters";
import { localeOf } from "../targets/targetsShared";
import ReviewFactsList from "./ReviewFactsList";
import {
  averageText,
  itemName,
  reviewError,
  scoreWord,
  TOP_SCORE,
  type ReviewDetail,
} from "./reviewsShared";

// REVIEWS-01: writing one review. A draft may be left half done; sharing asks for every item and for whatever the settings
// make required, and takes the person to the first thing that is missing.
type Props = {
  detail: ReviewDetail;
  layout: ScreenLayout;
  isArabic: boolean;
  onSaved: (shared: boolean) => void;
  onRemove: () => void;
};
type Draft = { score: number | null; note: string };
const SCORES = Array.from({ length: TOP_SCORE }, (_, index) => index + 1);

export default function ReviewForm({
  detail,
  layout,
  isArabic,
  onSaved,
  onRemove,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const form = useRef<HTMLDivElement>(null);
  const { review, criteria, employee } = detail;
  const [scores, setScores] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      criteria.map((item) => {
        const old = review?.scores.find((one) => one.criterionId === item.id);
        return [item.id, { score: old?.score ?? null, note: old?.note ?? "" }];
      }),
    ),
  );
  const [strengths, setStrengths] = useState(review?.strengths ?? "");
  const [improvements, setImprovements] = useState(review?.improvements ?? "");
  const [privateNote, setPrivateNote] = useState(review?.privateNote ?? "");
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState<"draft" | "share" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const write = (id: string, change: Partial<Draft>) =>
    setScores((all) => {
      const old = all[id] ?? { score: null, note: "" };
      return { ...all, [id]: { ...old, ...change } };
    });
  const given = criteria.flatMap((item) => {
    const score = scores[item.id]?.score;
    return score ? [score] : [];
  });
  const average =
    given.length > 0
      ? given.reduce((sum, one) => sum + one, 0) / given.length
      : null;

  const missing = {
    strengths: fieldRequired(layout, "strengths") && !strengths.trim(),
    improvements: fieldRequired(layout, "improvements") && !improvements.trim(),
  };
  const firstMissing = () => {
    const item = criteria.find((one) => !scores[one.id]?.score);
    if (item) return `score-${item.id}`;
    if (missing.strengths) return "strengths";
    return missing.improvements ? "improvements" : null;
  };

  async function save(share: boolean) {
    if (saving) return;
    if (share) {
      setChecked(true);
      const first = firstMissing();
      if (first) {
        form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
        return;
      }
      const sure = await askConfirm({
        title: p("مشاركة التقييم", "Share the review"),
        message: employee.hasAccount
          ? p(
              `يصل التقييم إلى ${employee.fullName} ومعه أرقام الشهر. يمكن إعادته إلى مسودة ما دامت قراءته لم تُؤكد.`,
              `${employee.fullName} gets the review with the month's figures. It can go back to a draft until they confirm that they read it.`,
            )
          : p(
              `ليس لـ${employee.fullName} حساب في التطبيق، فلن يصل التقييم إليه من هنا. تبقى نسخته في الملف.`,
              `${employee.fullName} has no account, so the review does not reach them from here. It stays in their file.`,
            ),
        confirmLabel: p("مشاركة", "Share"),
      });
      if (!sure) return;
    }
    setSaving(share ? "share" : "draft");
    setError(null);
    try {
      await apiRequest<ReviewDetail>("/hr/reviews", {
        method: "PUT",
        body: {
          branchId: detail.branchId,
          month: detail.month,
          employeeProfileId: employee.employeeProfileId,
          scores: criteria.flatMap((item) => {
            const draft = scores[item.id];
            return draft?.score
              ? [
                  {
                    criterionId: item.id,
                    score: draft.score,
                    note: draft.note.trim() || null,
                  },
                ]
              : [];
          }),
          strengths: strengths.trim() || null,
          improvements: improvements.trim() || null,
          privateNote: privateNote.trim() || null,
          share,
        },
      });
      onSaved(share);
    } catch (reason) {
      setError(
        reviewError(
          reason,
          isArabic,
          p("تعذر حفظ التقييم.", "Could not save the review."),
        ),
      );
    } finally {
      setSaving(null);
    }
  }

  return (
    // Not a <form>: the window counts a sent form as saved, and a share that is called off is not.
    <div className="space-y-5" ref={form}>
      {error && <InlineAlert message={error} />}
      {!employee.hasAccount && (
        <p className="text-sm text-slate-500">
          {p(
            "ليس لهذا الموظف حساب في التطبيق، فلن يصل التقييم إليه من هنا.",
            "This employee has no account, so the review does not reach them from here.",
          )}
        </p>
      )}
      {detail.facts && (
        <ReviewFactsList facts={detail.facts} isArabic={isArabic} />
      )}
      <div className="space-y-4">
        {criteria.map((item) => {
          const draft = scores[item.id] ?? { score: null, note: "" };
          const empty = checked && !draft.score;
          const name = itemName(item, isArabic);
          return (
            <fieldset
              aria-describedby={empty ? `missing-${item.id}` : undefined}
              className="space-y-2"
              key={item.id}
            >
              <legend className="flex w-full flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-bold">{name}</span>
                {draft.score && (
                  <span className="text-sm text-slate-500">
                    {scoreWord(draft.score, isArabic)}
                  </span>
                )}
              </legend>
              {item.help && (
                <p className="text-xs text-slate-500">{item.help}</p>
              )}
              <div className="flex gap-2">
                {SCORES.map((score) => (
                  <label
                    className={`relative flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border text-base font-black tabular-nums has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring ${draft.score === score ? "border-brand-primary bg-brand-primary text-brand-on-primary" : "border-border-default text-text-secondary"}`}
                    key={score}
                  >
                    <input
                      aria-label={`${formatNumber(score, localeOf(isArabic))}${p("،", ",")} ${scoreWord(score, isArabic)}`}
                      checked={draft.score === score}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      name={`score-${item.id}`}
                      onChange={() => write(item.id, { score })}
                      type="radio"
                      value={score}
                    />
                    <span aria-hidden="true">
                      {formatNumber(score, localeOf(isArabic))}
                    </span>
                  </label>
                ))}
              </div>
              {empty && (
                <p
                  className="text-xs font-semibold text-rose-700"
                  id={`missing-${item.id}`}
                >
                  {p("اختر درجة من 1 إلى 5.", "Choose from 1 to 5.")}
                </p>
              )}
              {fieldShown(layout, "scoreNote") && draft.score && (
                <TextField
                  label={p(
                    `مثال أو سبب: ${name}`,
                    `An example or a reason: ${name}`,
                  )}
                  maxLength={300}
                  name={`note-${item.id}`}
                  onChange={(event) =>
                    write(item.id, { note: event.target.value })
                  }
                  value={draft.note}
                />
              )}
            </fieldset>
          );
        })}
      </div>
      {fieldShown(layout, "strengths") && (
        <TextAreaField
          error={
            checked && missing.strengths
              ? p("اكتب نقاط القوة.", "Write what they do well.")
              : undefined
          }
          label={p("نقاط القوة", "What they do well")}
          maxLength={1000}
          name="strengths"
          onChange={(event) => setStrengths(event.target.value)}
          required={fieldRequired(layout, "strengths")}
          value={strengths}
        />
      )}
      {fieldShown(layout, "improvements") && (
        <TextAreaField
          error={
            checked && missing.improvements
              ? p("اكتب ما يحتاج تحسيناً.", "Write what to work on.")
              : undefined
          }
          label={p("ما يحتاج تحسيناً", "What to work on")}
          maxLength={1000}
          name="improvements"
          onChange={(event) => setImprovements(event.target.value)}
          required={fieldRequired(layout, "improvements")}
          value={improvements}
        />
      )}
      {fieldShown(layout, "privateNote") && (
        <TextAreaField
          helpText={p(
            "لا تظهر للموظف. يقرؤها من يرى تقييمات الفريق.",
            "The employee never sees it. Whoever reads the team's reviews does.",
          )}
          label={p("ملاحظة للإدارة", "Note for the management")}
          maxLength={1000}
          name="privateNote"
          onChange={(event) => setPrivateNote(event.target.value)}
          value={privateNote}
        />
      )}
      {average !== null && (
        <p className="text-sm font-semibold" role="status">
          {p(
            `المتوسط حتى الآن ${averageText(average, true)}، وقُيّم ${formatNumber(given.length, localeOf(true))} من ${formatNumber(criteria.length, localeOf(true))} بنود.`,
            `Average so far ${averageText(average, false)}, with ${given.length} of ${criteria.length} items scored.`,
          )}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {detail.can.remove && (
          <Button
            className="me-auto"
            disabled={saving !== null}
            onClick={onRemove}
            variant="tertiary"
          >
            {p("حذف المسودة", "Delete the draft")}
          </Button>
        )}
        <Button
          disabled={saving === "share"}
          loading={saving === "draft"}
          onClick={() => void save(false)}
          variant="secondary"
        >
          {p("حفظ كمسودة", "Save as a draft")}
        </Button>
        <Button
          disabled={saving === "draft"}
          loading={saving === "share"}
          onClick={() => void save(true)}
        >
          {p("مشاركة مع الموظف", "Share with the employee")}
        </Button>
      </div>
    </div>
  );
}
