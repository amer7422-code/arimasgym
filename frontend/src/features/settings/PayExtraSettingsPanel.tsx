import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { AppIcon } from "../../shared/ui/AppIcon";
import { Button, SelectField, TextField } from "../../shared/ui/Controls";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { Stepper } from "../../shared/ui/Stepper";
import { notify } from "../../shared/ui/Toast";
import { clockToMinute, minuteToClock, query } from "../hr/hrShared";
import Notice from "../payExtras/Notice";
import {
  PAY_EXTRAS_HASH,
  PAY_EXTRA_READERS,
  payExtraError,
  type PayExtraSettings,
} from "../payExtras/payExtrasShared";

// PAY-EXTRAS-01: Settings → Staff → Allowances and overtime (pay.extras.manage). Per branch: each of the two on or off, and
// what an approved extra hour is worth. A decision keeps the percentages of its day, so a change is for later days only.

type Props = {
  isArabic: boolean;
  canOpenRoles?: boolean;
  onOpen?: (link: "roles" | "shiftTemplates") => void;
};
type Percent = "dayPercent" | "nightPercent";

const DECIMAL = /^\d{1,3}(\.\d{1,2})?$/;
const within = (value: string, least: number, most: number) =>
  DECIMAL.test(value) && Number(value) >= least && Number(value) <= most;

export default function PayExtraSettingsPanel({
  isArabic,
  canOpenRoles = false,
  onOpen,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [branchId, setBranchId] = useState<string | null>(
    auth.branchId ?? auth.branches[0]?.id ?? null,
  );
  const [draft, setDraft] = useState<PayExtraSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!branchId) return;
    let active = true;
    setDraft(null);
    setError(null);
    apiRequest<PayExtraSettings>(`/overtime/settings${query({ branchId })}`)
      .then((loaded) => {
        if (active) setDraft(loaded);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            payExtraError(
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

  const change = <K extends keyof PayExtraSettings>(
    key: K,
    value: PayExtraSettings[K],
  ) => setDraft((d) => (d ? { ...d, [key]: value } : d));

  async function save() {
    if (!draft || !branchId) return;
    const dayPercent = draft.dayPercent.trim();
    const nightPercent = draft.nightPercent.trim();
    const hoursPerDay = draft.hoursPerDay.trim();
    if (!within(dayPercent, 0, 300) || !within(nightPercent, 0, 300)) {
      setError(
        p(
          "اكتب كل نسبة بين 0 و300.",
          "Write each percentage between 0 and 300.",
        ),
      );
      return;
    }
    if (!within(hoursPerDay, 1, 24)) {
      setError(
        p(
          "اكتب ساعات يوم العمل بين 1 و24.",
          "Write the hours of a working day between 1 and 24.",
        ),
      );
      return;
    }
    if (draft.minMinutes < 1) {
      setError(
        p(
          "اكتب أقل وقت إضافي بين 1 و240 دقيقة.",
          "Write the shortest overtime between 1 and 240 minutes.",
        ),
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      setDraft(
        await apiRequest<PayExtraSettings>("/overtime/settings", {
          method: "PUT",
          body: {
            branchId,
            overtimeEnabled: draft.overtimeEnabled,
            dayPercent,
            nightPercent,
            nightFromMinute: draft.nightFromMinute,
            nightUntilMinute: draft.nightUntilMinute,
            minMinutes: draft.minMinutes,
            hoursPerDay,
            withAllowances: draft.withAllowances,
            allowancesEnabled: draft.allowancesEnabled,
          },
        }),
      );
      notify(p("حُفظت الإعدادات.", "Settings saved."), { tone: "success" });
    } catch (reason) {
      setError(
        payExtraError(
          reason,
          isArabic,
          p("تعذر حفظ الإعدادات.", "Could not save the settings."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const percents: { key: Percent; label: string }[] = [
    {
      key: "dayPercent",
      label: p("زيادة ساعة النهار (%)", "Added to a day hour (%)"),
    },
    {
      key: "nightPercent",
      label: p("زيادة ساعة الليل (%)", "Added to a night hour (%)"),
    },
  ];
  const clocks: {
    key: "nightFromMinute" | "nightUntilMinute";
    label: string;
  }[] = [
    { key: "nightFromMinute", label: p("يبدأ الليل", "Night starts") },
    { key: "nightUntilMinute", label: p("ينتهي الليل", "Night ends") },
  ];

  return (
    <section
      aria-labelledby="pay-extra-settings"
      className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon
          className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl"
          iconClassName="h-5 w-5"
          name="payExtras"
          variant="badge"
        />
        <div>
          <h2 className="text-lg font-black" id="pay-extra-settings">
            {p("البدلات والإضافي", "Allowances and overtime")}
          </h2>
          <p className="text-sm text-slate-500">
            {p(
              "لكل فرع قواعده. كل منهما سطر في كشف الراتب.",
              "Each branch has its own rules. Each of the two is a line on the payslip.",
            )}
          </p>
        </div>
      </header>

      {auth.branches.length > 1 && (
        <SelectField
          disabled={saving}
          label={p("الفرع", "Branch")}
          name="branchId"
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
      {branchId && !draft && !error && (
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
      )}

      {draft && (
        <div className="space-y-4">
          <SettingToggleRow
            checked={draft.allowancesEnabled}
            description={p(
              "يكتب شخص البدل ويوافق عليه آخر، ثم يدخل كشف الراتب كل شهر. عند الإيقاف لا يدخل أي بدل كشفاً جديداً.",
              "One person writes an allowance and another approves it, then it joins every payslip. When off, none joins a new payslip.",
            )}
            isArabic={isArabic}
            label={p("تشغيل البدلات الثابتة", "Fixed allowances")}
            onChange={(value) => change("allowancesEnabled", value)}
          />
          <SettingToggleRow
            checked={draft.overtimeEnabled}
            description={p(
              "تُحسب الدقائق من الحضور بعد نهاية الوردية، ولا يُصرف إلا ما وافق عليه المدير. عند الإيقاف لا تظهر أيام جديدة، ويُصرف ما تمت الموافقة عليه.",
              "Minutes are counted from the attendance after the end of a shift, and only what a manager approved is paid. When off, no new days show; what was approved is still paid.",
            )}
            isArabic={isArabic}
            label={p("تشغيل العمل الإضافي", "Overtime")}
            onChange={(value) => change("overtimeEnabled", value)}
          />
          {draft.overtimeEnabled && draft.templatesWithOvertime === 0 && (
            <Notice
              action={
                onOpen &&
                auth.hasPermission("hr.shifts.manage") && (
                  <Button
                    onClick={() => onOpen("shiftTemplates")}
                    size="sm"
                    variant="secondary"
                  >
                    {p("فتح قوالب الورديات", "Open the shift templates")}
                  </Button>
                )
              }
              message={p(
                "لا توجد وردية يُحسب لها الإضافي في هذا الفرع. شغّل «يُحسب العمل الإضافي» في قالب الوردية.",
                "No shift of this branch counts overtime. Switch on “Overtime counts” in a shift template.",
              )}
            />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {percents.map((field) => (
              <TextField
                disabled={!draft.overtimeEnabled}
                inputMode="decimal"
                key={field.key}
                label={field.label}
                name={field.key}
                onChange={(event) => change(field.key, event.target.value)}
                value={draft[field.key]}
              />
            ))}
            {clocks.map((field) => (
              <TextField
                disabled={!draft.overtimeEnabled}
                key={field.key}
                label={field.label}
                name={field.key}
                onChange={(event) => {
                  const minute = clockToMinute(event.target.value);
                  if (minute !== null) change(field.key, minute);
                }}
                type="time"
                value={minuteToClock(draft[field.key])}
              />
            ))}
            <TextField
              disabled={!draft.overtimeEnabled}
              helpText={p(
                "أجر الساعة هو راتب الشهر مقسوماً على أيام الشهر في إعدادات الرواتب ثم على هذه الساعات.",
                "The pay of an hour is the month's salary over the days in the payroll settings, then over these hours.",
              )}
              inputMode="decimal"
              label={p("ساعات يوم العمل", "Hours of a working day")}
              name="hoursPerDay"
              onChange={(event) => change("hoursPerDay", event.target.value)}
              value={draft.hoursPerDay}
            />
            <label className="block text-sm">
              <span className="block font-bold">
                {p("أقل مدة تُحسب (دقيقة)", "Shortest time counted (minutes)")}
              </span>
              <span className="mb-1 block text-xs text-slate-500">
                {p(
                  "ما هو أقصر منها لا يظهر للموافقة.",
                  "Anything shorter does not ask for an approval.",
                )}
              </span>
              <Stepper>
                <input
                  className="form-control tabular-nums"
                  disabled={!draft.overtimeEnabled}
                  max={240}
                  min={1}
                  name="minMinutes"
                  onChange={(event) =>
                    change(
                      "minMinutes",
                      Math.min(
                        240,
                        Math.max(
                          0,
                          Math.trunc(Number(event.target.value) || 0),
                        ),
                      ),
                    )
                  }
                  type="number"
                  value={draft.minMinutes || ""}
                />
              </Stepper>
            </label>
          </div>
          <SettingToggleRow
            checked={draft.withAllowances}
            description={p(
              "عند التشغيل تدخل البدلات الثابتة مع الراتب في أجر الساعة.",
              "When on, the fixed allowances count with the salary in the pay of an hour.",
            )}
            disabled={!draft.overtimeEnabled}
            isArabic={isArabic}
            label={p(
              "البدلات ضمن أجر الساعة",
              "Allowances in the pay of an hour",
            )}
            onChange={(value) => change("withAllowances", value)}
          />
          <p className="text-sm text-slate-500">
            {p(
              "يضع قانون العمل حداً أدنى لزيادة ساعة النهار وساعة الليل، وقواعد خاصة بيوم الراحة والعطلات لا تحسبها هذه الصفحة. راجع محاسبك أو محاميك قبل التغيير. القرار القديم يبقى بنسبه.",
              "Labour law sets the least added to a day and a night hour, and has rules of its own for the rest day and holidays that this page does not count. Ask your accountant or lawyer before a change. An earlier decision keeps its percentages.",
            )}
          </p>
          <Button loading={saving} onClick={() => void save()}>
            {p("حفظ", "Save")}
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
        {PAY_EXTRA_READERS.some((code) => auth.hasPermission(code)) && (
          <Button
            onClick={() => {
              window.location.hash = PAY_EXTRAS_HASH;
            }}
            variant="secondary"
          >
            {p("فتح البدلات والإضافي", "Open allowances and overtime")}
          </Button>
        )}
        {canOpenRoles && onOpen && (
          <Button onClick={() => onOpen("roles")} variant="secondary">
            {p("من يكتب ومن يوافق", "Who writes and who approves")}
          </Button>
        )}
      </div>
    </section>
  );
}
