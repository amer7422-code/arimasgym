import { useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "../../api/client";
import { Button } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { Stepper } from "../../shared/ui/Stepper";
import { monthText, say } from "../targets/targetsShared";
import {
  MOST,
  pointsError,
  RULE_WORDS,
  SOURCES,
  type PointRules,
  type PointSource,
} from "./staffPointsShared";

// POINTS-01: what each thing is worth, one list for the club. A change counts from the first day of this month; the months
// that are over keep what they were counted with.
type Props = { isArabic: boolean; onClose: () => void; onSaved: () => void };
type Draft = { isActive: boolean } & Record<PointSource, string>;

export default function PointRulesForm({ isArabic, onClose, onSaved }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [rules, setRules] = useState<PointRules | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [unloaded, setUnloaded] = useState<{ reason: unknown } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<PointRules>("/hr/points/rules")
      .then((answer) => {
        if (!active) return;
        setRules(answer);
        setDraft({
          // Whoever opens this for the first time came to start the points.
          isActive: answer.from === null ? true : answer.isActive,
          onTimeDay: String(answer.values.onTimeDay),
          task: String(answer.values.task),
          target: String(answer.values.target),
          review: String(answer.values.review),
        });
      })
      .catch((reason: unknown) => {
        if (active) setUnloaded({ reason });
      });
    return () => {
      active = false;
    };
  }, []);
  const error = unloaded
    ? pointsError(
        unloaded.reason,
        isArabic,
        p("تعذر تحميل قواعد النقاط.", "Could not load the point rules."),
      )
    : saveError;

  const wrong = (source: PointSource): boolean => {
    const text = draft?.[source].trim() ?? "";
    const value = Number(text);
    return (
      text === "" ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > MOST[source]
    );
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving || SOURCES.some(wrong)) return;
    setSaving(true);
    setSaveError(null);
    try {
      await apiRequest<PointRules>("/hr/points/rules", {
        method: "PUT",
        body: {
          isActive: draft.isActive,
          onTimeDay: Number(draft.onTimeDay),
          task: Number(draft.task),
          target: Number(draft.target),
          review: Number(draft.review),
        },
      });
      onSaved();
    } catch (reason) {
      setSaveError(
        pointsError(
          reason,
          isArabic,
          p("تعذر حفظ قواعد النقاط.", "Could not save the point rules."),
        ),
      );
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("قواعد النقاط", "Point rules")}
    >
      <form className="space-y-4" noValidate onSubmit={(e) => void save(e)}>
        {error && <InlineAlert message={error} />}
        {!draft || !rules ? (
          !error && (
            <LoadingState label={p("جارٍ التحميل…", "Loading…")} rows={4} />
          )
        ) : (
          <>
            <SettingToggleRow
              checked={draft.isActive}
              description={p(
                `يسري على كل الفروع من أول ${monthText(rules.thisMonth, true)}. الشهور المنتهية لا تتغير، والنقاط لا تغيّر الراتب.`,
                `Applies to every branch from the first of ${monthText(rules.thisMonth, false)}. Months that are over do not change, and points change no pay.`,
              )}
              isArabic={isArabic}
              label={p("نقاط الموظفين تعمل", "Points for the staff are on")}
              onChange={(isActive) => setDraft({ ...draft, isActive })}
            />
            {SOURCES.map((source) => (
              <label
                className="grid gap-1.5 text-sm font-semibold"
                key={source}
              >
                {say(RULE_WORDS[source].label, isArabic)}
                <Stepper>
                  <input
                    aria-invalid={wrong(source) || undefined}
                    className="form-control"
                    disabled={!draft.isActive}
                    inputMode="numeric"
                    max={MOST[source]}
                    min={0}
                    name={source}
                    onChange={(event) =>
                      setDraft({ ...draft, [source]: event.target.value })
                    }
                    step={1}
                    type="number"
                    value={draft[source]}
                  />
                </Stepper>
                <span className="text-xs font-normal text-slate-500">
                  {say(RULE_WORDS[source].help, isArabic)}
                </span>
                {wrong(source) && (
                  <span
                    className="text-xs font-medium text-danger"
                    role="alert"
                  >
                    {p(
                      `اكتب عدداً من 0 إلى ${MOST[source]}.`,
                      `Write a number from 0 to ${MOST[source]}.`,
                    )}
                  </span>
                )}
              </label>
            ))}
            <p className="text-xs text-slate-500">
              {p("الصفر يوقف البند وحده.", "Zero switches off that line alone.")}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button onClick={onClose} variant="secondary">
                {p("إلغاء", "Cancel")}
              </Button>
              <Button loading={saving} type="submit">
                {p("حفظ القواعد", "Save the rules")}
              </Button>
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}
