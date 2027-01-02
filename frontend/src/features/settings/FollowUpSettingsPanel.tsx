import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { AppIcon } from "../../shared/ui/AppIcon";
import { Button, SelectField } from "../../shared/ui/Controls";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { Stepper } from "../../shared/ui/Stepper";
import { notify } from "../../shared/ui/Toast";
import {
  CALLS_READERS,
  followUpError,
  goToCalls,
  type FollowUpSettings,
} from "../followUp/followUpShared";
import { query } from "../hr/hrShared";

// FOLLOW-UP-01: Settings → Customers and registration → Calls and follow-up (followup.settings.manage). Per branch: how many
// days after its day a contact still counts as on time, and the share the branch asks for.

type Props = {
  isArabic: boolean;
  canOpenRoles?: boolean;
  onOpen?: (link: "roles") => void;
  /** Opens the page's own customization, where each field, button and tab has a switch. */
  onOpenLayout?: () => void;
};
const USUAL_GOAL = 90;

export default function FollowUpSettingsPanel({
  isArabic,
  canOpenRoles = false,
  onOpen,
  onOpenLayout,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [branchId, setBranchId] = useState<string | null>(
    auth.branchId ?? auth.branches[0]?.id ?? null,
  );
  const [draft, setDraft] = useState<FollowUpSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!branchId) return;
    let active = true;
    setDraft(null);
    setError(null);
    apiRequest<FollowUpSettings>(`/follow-up/settings${query({ branchId })}`)
      .then((loaded) => {
        if (active) setDraft(loaded);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            followUpError(
              reason,
              isArabic,
              isArabic
                ? "تعذر تحميل الإعدادات."
                : "Could not load the settings.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, isArabic]);

  async function save() {
    if (!draft || !branchId) return;
    if (draft.goalPercent !== null && draft.goalPercent < 1) {
      setError(
        p("اكتب نسبة بين 1 و100.", "Write a percentage between 1 and 100."),
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      setDraft(
        await apiRequest<FollowUpSettings>("/follow-up/settings", {
          method: "PUT",
          body: {
            branchId,
            graceDays: draft.graceDays,
            goalPercent: draft.goalPercent,
          },
        }),
      );
      notify(p("حُفظت الإعدادات.", "Settings saved."), { tone: "success" });
    } catch (reason) {
      setError(
        followUpError(
          reason,
          isArabic,
          p("تعذر حفظ الإعدادات.", "Could not save the settings."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const whole = (text: string, most: number) =>
    Math.min(most, Math.max(0, Math.trunc(Number(text) || 0)));

  return (
    <section
      aria-labelledby="follow-up-settings"
      className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon
          className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl"
          iconClassName="h-5 w-5"
          name="calls"
          variant="badge"
        />
        <div>
          <h2 className="text-lg font-black" id="follow-up-settings">
            {p("المكالمات والمتابعة", "Calls and follow-up")}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {p(
              "متى تُحسب المتابعة في موعدها، والنسبة المطلوبة من كل فرع.",
              "When a follow-up counts as on time, and the share asked of each branch.",
            )}
          </p>
        </div>
      </header>

      {auth.branches.length > 1 && (
        <SelectField
          label={p("الفرع", "Branch")}
          onChange={(event) => setBranchId(event.target.value)}
          value={branchId ?? ""}
        >
          {auth.branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </SelectField>
      )}
      {error && <InlineAlert message={error} />}
      {!draft && !error && (
        <LoadingState
          label={p("جارٍ تحميل الإعدادات…", "Loading the settings…")}
        />
      )}
      {draft && (
        <div className="space-y-5">
          <label className="grid max-w-xs gap-1.5 text-sm font-semibold text-slate-800">
            {p("أيام السماح بعد الموعد", "Days allowed after the date")}
            <Stepper>
              <input
                className="form-control"
                inputMode="numeric"
                max={7}
                min={0}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    graceDays: whole(event.target.value, 7),
                  })
                }
                type="number"
                value={draft.graceDays}
              />
            </Stepper>
            <span className="text-xs font-normal text-slate-500">
              {p(
                "صفر يعني أن تتم المتابعة في يومها.",
                "Zero means that the follow-up is made on its day.",
              )}
            </span>
          </label>
          <SettingToggleRow
            checked={draft.goalPercent !== null}
            description={p(
              "تظهر في تقرير الالتزام، ومن كان أقل منها يظهر بلون مختلف. لا تؤثر في الراتب.",
              "It shows in the on-time report, where whoever is below it stands out. It does not touch pay.",
            )}
            isArabic={isArabic}
            label={p("نسبة التزام مطلوبة", "A share to reach")}
            onChange={(on) =>
              setDraft({ ...draft, goalPercent: on ? USUAL_GOAL : null })
            }
          >
            <label className="grid max-w-xs gap-1.5 text-sm font-semibold text-slate-800">
              {p("النسبة (%)", "Share (%)")}
              <Stepper>
                <input
                  className="form-control"
                  inputMode="numeric"
                  max={100}
                  min={1}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      goalPercent: whole(event.target.value, 100),
                    })
                  }
                  type="number"
                  value={draft.goalPercent || ""}
                />
              </Stepper>
            </label>
          </SettingToggleRow>
          <Button loading={saving} onClick={() => void save()}>
            {p("حفظ", "Save")}
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
        {CALLS_READERS.some((code) => auth.hasPermission(code)) && (
          <Button onClick={goToCalls} variant="secondary">
            {p("فتح المكالمات والمتابعة", "Open calls and follow-up")}
          </Button>
        )}
        {onOpenLayout && (
          <Button onClick={onOpenLayout} variant="secondary">
            {p("الخانات والأزرار والنتائج", "Fields, buttons and results")}
          </Button>
        )}
        {canOpenRoles && onOpen && (
          <Button onClick={() => onOpen("roles")} variant="secondary">
            {p("من يكتب النصوص والخطوات", "Who writes the texts and the steps")}
          </Button>
        )}
      </div>
    </section>
  );
}
