import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { AppIcon } from "../../shared/ui/AppIcon";
import { Button, SelectField, TextField } from "../../shared/ui/Controls";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { Stepper } from "../../shared/ui/Stepper";
import { notify } from "../../shared/ui/Toast";
import {
  ADVANCES_HASH,
  advanceError,
  type AdvanceSettings,
} from "../advances/advancesShared";
import { query } from "../hr/hrShared";

// ADV-01: Settings → Staff → Salary advances (advance.settings.manage). Per branch: on or off, how much of the month's
// salary and how many times, on which days, and what has to be written.

type Props = {
  isArabic: boolean;
  canOpenRoles?: boolean;
  onOpen?: (link: "roles") => void;
};
type Numbers = "maxPerMonth" | "fromDay" | "untilDay";

const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;

export default function AdvanceSettingsPanel({
  isArabic,
  canOpenRoles = false,
  onOpen,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [branchId, setBranchId] = useState<string | null>(
    auth.branchId ?? auth.branches[0]?.id ?? null,
  );
  const [draft, setDraft] = useState<AdvanceSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!branchId) return;
    let active = true;
    setDraft(null);
    setError(null);
    apiRequest<AdvanceSettings>(`/advances/settings${query({ branchId })}`)
      .then((loaded) => {
        if (active) setDraft(loaded);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            advanceError(
              reason,
              isArabic,
              isArabic
                ? "تعذر تحميل إعدادات السلف."
                : "Could not load the advance settings.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, isArabic]);

  const change = <K extends keyof AdvanceSettings>(
    key: K,
    value: AdvanceSettings[K],
  ) => setDraft((d) => (d ? { ...d, [key]: value } : d));

  async function save() {
    if (!draft || !branchId) return;
    const maxPercent = draft.maxPercent.trim();
    if (
      !PERCENT.test(maxPercent) ||
      Number(maxPercent) <= 0 ||
      Number(maxPercent) > 100
    ) {
      setError(
        p(
          "اكتب نسبة أكبر من 0 ولا تزيد على 100.",
          "Write a percentage above 0 and up to 100.",
        ),
      );
      return;
    }
    if (draft.fromDay > draft.untilDay) {
      setError(
        p(
          "أول يوم يسبق آخر يوم أو يساويه.",
          "The first day comes before the last day, or is the same.",
        ),
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      setDraft(
        await apiRequest<AdvanceSettings>("/advances/settings", {
          method: "PUT",
          body: {
            branchId,
            enabled: draft.enabled,
            maxPercent,
            maxPerMonth: draft.maxPerMonth,
            fromDay: draft.fromDay,
            untilDay: draft.untilDay,
            staffMayAsk: draft.staffMayAsk,
            reasonRequired: draft.reasonRequired,
            referenceRequired: draft.referenceRequired,
          },
        }),
      );
      notify(p("حُفظت إعدادات السلف.", "Advance settings saved."), {
        tone: "success",
      });
    } catch (reason) {
      setError(
        advanceError(
          reason,
          isArabic,
          p("تعذر حفظ إعدادات السلف.", "Could not save the advance settings."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const numbers: { key: Numbers; label: string; help: string }[] = [
    {
      key: "maxPerMonth",
      label: p(
        "عدد السلف لكل موظف في الشهر",
        "Advances for each employee in a month",
      ),
      help: p(
        "مجموعها لا يزيد على نسبة الشهر.",
        "Together they stay inside the month's percentage.",
      ),
    },
    {
      key: "fromDay",
      label: p("أول يوم للطلب", "First day to ask"),
      help: p("من أيام الشهر.", "Of the month."),
    },
    {
      key: "untilDay",
      label: p("آخر يوم للطلب", "Last day to ask"),
      help: p(
        "31 يعني حتى نهاية الشهر.",
        "31 means until the end of the month.",
      ),
    },
  ];
  const switches: {
    key: "staffMayAsk" | "reasonRequired" | "referenceRequired";
    label: string;
    description: string;
  }[] = [
    {
      key: "staffMayAsk",
      label: p("يطلب الموظف بنفسه", "Employees ask for themselves"),
      description: p(
        "عند الإيقاف تسجّل الإدارة السلف ويتابعها الموظف فقط.",
        "When off, the management records them and employees only follow theirs.",
      ),
    },
    {
      key: "reasonRequired",
      label: p("السبب إلزامي", "The reason is required"),
      description: p(
        "لا يُرسل طلب دون سبب مكتوب.",
        "No request is sent without a written reason.",
      ),
    },
    {
      key: "referenceRequired",
      label: p(
        "رقم المرجع إلزامي للتحويل والمحفظة",
        "Reference required for transfers and wallets",
      ),
      description: p(
        "لا تُصرف سلفة بتحويل أو محفظة دون رقم مرجع.",
        "An advance paid by transfer or wallet needs its reference number.",
      ),
    },
  ];

  return (
    <section
      aria-labelledby="advance-settings"
      className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon
          className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl"
          iconClassName="h-5 w-5"
          name="advances"
          variant="badge"
        />
        <div>
          <h2 className="text-lg font-black" id="advance-settings">
            {p("السلف", "Salary advances")}
          </h2>
          <p className="text-sm text-slate-500">
            {p(
              "لكل فرع قواعده. تُخصم السلفة كاملة من راتب الشهر نفسه.",
              "Each branch has its own rules. An advance is taken whole from the same month's salary.",
            )}
          </p>
        </div>
      </header>

      {auth.branches.length > 1 && (
        <SelectField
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
            checked={draft.enabled}
            description={p(
              "عند الإيقاف لا تُطلب سلفة جديدة، وتبقى السلف المصروفة وتُخصم من الراتب.",
              "When off, no new advance is asked for. Paid ones stay and are taken from the salary.",
            )}
            isArabic={isArabic}
            label={p("تشغيل السلف", "Salary advances")}
            onChange={(value) => change("enabled", value)}
          />
          <TextField
            disabled={!draft.enabled}
            helpText={p(
              "من راتب الشهر قبل أي إضافة أو خصم. راجع محاسبك أو محاميك قبل رفعها، فلقانون العمل حد لما يُخصم من الأجر.",
              "Of the month's salary before any addition or deduction. Ask your accountant or lawyer before raising it: labour law limits what is taken from a wage.",
            )}
            inputMode="decimal"
            label={p("أقصى نسبة من الراتب (%)", "Most of the salary (%)")}
            name="maxPercent"
            onChange={(event) => change("maxPercent", event.target.value)}
            value={draft.maxPercent}
          />
          <div className="grid gap-4 sm:grid-cols-3">
            {numbers.map((field) => (
              <label className="flex flex-col text-sm" key={field.key}>
                <span className="block font-bold">{field.label}</span>
                <span className="mb-1 block text-xs text-slate-500 sm:mb-auto sm:pb-1">
                  {field.help}
                </span>
                <Stepper>
                  <input
                    className="form-control tabular-nums"
                    disabled={!draft.enabled}
                    max={31}
                    min={1}
                    name={field.key}
                    onChange={(event) =>
                      change(
                        field.key,
                        Math.min(
                          31,
                          Math.max(
                            1,
                            Math.trunc(Number(event.target.value) || 1),
                          ),
                        ),
                      )
                    }
                    type="number"
                    value={draft[field.key]}
                  />
                </Stepper>
              </label>
            ))}
          </div>
          <div>
            {switches.map((field) => (
              <SettingToggleRow
                checked={draft[field.key]}
                description={field.description}
                disabled={!draft.enabled}
                isArabic={isArabic}
                key={field.key}
                label={field.label}
                onChange={(value) => change(field.key, value)}
              />
            ))}
          </div>
          <Button loading={saving} onClick={() => void save()}>
            {p("حفظ", "Save")}
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
        {auth.hasPermission("advance.read") && (
          <Button
            onClick={() => {
              window.location.hash = ADVANCES_HASH;
            }}
            variant="secondary"
          >
            {p("فتح السلف", "Open the advances")}
          </Button>
        )}
        {canOpenRoles && onOpen && (
          <Button onClick={() => onOpen("roles")} variant="secondary">
            {p("من يوافق على السلف ومن يصرفها", "Who approves and who pays")}
          </Button>
        )}
      </div>
    </section>
  );
}
