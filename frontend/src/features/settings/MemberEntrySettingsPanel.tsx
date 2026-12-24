import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { AppIcon } from "../../shared/ui/AppIcon";
import { AlertCircle, CheckCircle2, Save } from "../../shared/ui/solidGlyphs";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { errorText, query } from "../hr/hrShared";

// SET-DEBT-06: Settings → Reception and sales → Entry rule for members who owe money (membership.policy.manage,
// branch scope). Each branch decides what the door does with a member whose balance is above the branch's allowance:
// block entry (the old rule and the default), let the member in with a clear warning at reception, or ignore the
// balance. The allowance is an amount in the branch's own currency; 0 means any amount above zero.
//
// Linked to the rest of the app: the reception check-in reads it on every scan, the warning shows the same balance the
// member's profile and invoices show, and the buttons open membership policies and roles.

export type MemberEntrySettingsLink = "policies" | "roles";
export type DebtMode = "BLOCK" | "WARN" | "IGNORE";
export type MemberEntrySettings = {
  branchId: string;
  currency: string;
  debtMode: DebtMode;
  debtAllowance: string;
};

type Props = {
  isArabic: boolean;
  canOpenPolicies?: boolean;
  canOpenRoles?: boolean;
  onOpen?: (link: MemberEntrySettingsLink) => void;
};
type Draft = { debtMode: DebtMode; debtAllowance: string; currency: string };

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

export default function MemberEntrySettingsPanel({
  isArabic,
  canOpenPolicies = false,
  canOpenRoles = false,
  onOpen,
}: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [branchId, setBranchId] = useState<string | null>(
    auth.branchId ?? auth.branches[0]?.id ?? null,
  );
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!branchId) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    setSaved(false);
    setDraft(null);
    apiRequest<MemberEntrySettings>(`/entry-settings${query({ branchId })}`)
      .then((loaded) => {
        if (active) setDraft(toDraft(loaded));
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            errorText(
              reason,
              pick(
                "تعذر تحميل قاعدة الدخول.",
                "Could not load the entry rule.",
              ),
            ),
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [branchId]);

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
    setSaved(false);
  }

  async function save() {
    if (!draft || !branchId) return;
    const allowance =
      draft.debtAllowance.trim() === "" ? "0" : draft.debtAllowance.trim();
    if (!MONEY.test(allowance)) {
      setError(
        pick(
          "اكتب المبلغ بالأرقام، مثل 500 أو 500.50.",
          "Enter the amount in digits, like 500 or 500.50.",
        ),
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body = {
        branchId,
        debtMode: draft.debtMode,
        debtAllowance: allowance,
      };
      setDraft(
        toDraft(
          await apiRequest<MemberEntrySettings>("/entry-settings", {
            method: "PUT",
            body,
          }),
        ),
      );
      setSaved(true);
    } catch (reason) {
      setError(
        errorText(
          reason,
          pick("تعذر حفظ قاعدة الدخول.", "Could not save the entry rule."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const branchName = auth.branches.find((b) => b.id === branchId)?.name ?? "";
  const modes: {
    value: DebtMode;
    ar: [string, string];
    en: [string, string];
  }[] = [
    {
      value: "BLOCK",
      ar: ["منع الدخول", "لا يدخل العضو حتى يسدد. هذه القاعدة الحالية."],
      en: [
        "Block entry",
        "The member cannot enter until they pay. This is the current rule.",
      ],
    },
    {
      value: "WARN",
      ar: [
        "السماح مع تنبيه",
        "يدخل العضو، ويظهر للاستقبال تنبيه واضح بالمبلغ المستحق.",
      ],
      en: [
        "Allow with a warning",
        "The member enters, and reception sees a clear warning with the amount owed.",
      ],
    },
    {
      value: "IGNORE",
      ar: ["تجاهل الرصيد", "يدخل العضو دون أي تنبيه عند الباب."],
      en: [
        "Ignore the balance",
        "The member enters with no warning at the door.",
      ],
    },
  ];

  return (
    <section
      aria-labelledby="member-entry-settings"
      className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon
          className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl"
          iconClassName="h-5 w-5"
          name="wallet"
          variant="badge"
        />
        <div>
          <h2 className="text-lg font-black" id="member-entry-settings">
            {pick(
              "قاعدة دخول المدينين",
              "Entry rule for members who owe money",
            )}
          </h2>
          <p className="text-sm text-slate-500">
            {pick(
              "لكل فرع قاعدته بعملته. تُطبق على كل دخول من الآن.",
              "Each branch has its own, in its own currency. It applies to every check-in from now on.",
            )}
          </p>
        </div>
      </header>

      {auth.branches.length > 1 && (
        <label className="block max-w-xs text-sm">
          <span className="mb-1 block font-bold">
            {pick("الفرع", "Branch")}
          </span>
          <select
            className="form-control w-full"
            name="branchId"
            onChange={(e) => setBranchId(e.target.value)}
            value={branchId ?? ""}
          >
            {auth.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {!branchId && (
        <p className="text-sm text-slate-500">
          {pick("اختر فرعاً أولاً.", "Choose a branch first.")}
        </p>
      )}
      {loading && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          {pick("جارٍ التحميل…", "Loading…")}
        </p>
      )}
      {error && (
        <p
          className="flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800"
          role="alert"
        >
          <AlertCircle className="h-4 w-4" />
          {error}
        </p>
      )}

      {draft && (
        <div className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-bold">
              {pick(
                "ماذا يحدث عند الباب للعضو المدين؟",
                "What happens at the door for a member who owes money?",
              )}
            </legend>
            {modes.map((mode) => (
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3 text-sm ${draft.debtMode === mode.value ? "border-indigo-300 bg-indigo-50" : "border-slate-200"}`}
                key={mode.value}
              >
                <input
                  checked={draft.debtMode === mode.value}
                  className="mt-1"
                  name="debtMode"
                  onChange={() => change("debtMode", mode.value)}
                  type="radio"
                  value={mode.value}
                />
                <span>
                  <span className="block font-bold">
                    {pick(mode.ar[0], mode.en[0])}
                  </span>
                  <span className="block text-xs text-slate-500">
                    {pick(mode.ar[1], mode.en[1])}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          <label className="block max-w-xs text-sm">
            <span className="block font-bold">
              {pick(
                `المبلغ المسموح به (${draft.currency})`,
                `Allowed amount (${draft.currency})`,
              )}
            </span>
            <span className="mb-1 block text-xs text-slate-500">
              {pick(
                "تُطبق القاعدة فقط إذا كان المستحق على العضو أكثر من هذا المبلغ. اترك 0 لتطبيقها على أي مبلغ.",
                "The rule applies only when the member owes more than this. Leave 0 to apply it to any amount.",
              )}
            </span>
            <input
              className="form-control w-full tabular-nums"
              disabled={draft.debtMode === "IGNORE"}
              inputMode="decimal"
              name="debtAllowance"
              onChange={(e) => change("debtAllowance", e.target.value)}
              type="text"
              value={draft.debtAllowance}
            />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button
              className="primary-button"
              disabled={saving}
              onClick={() => void save()}
              type="button"
            >
              {saving ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {pick("حفظ", "Save")}
            </button>
            {saved && (
              <span
                className="flex items-center gap-1 text-sm text-emerald-700"
                role="status"
              >
                <CheckCircle2 className="h-4 w-4" />
                {pick(`حُفظت قاعدة ${branchName}.`, `Saved for ${branchName}.`)}
              </span>
            )}
          </div>
        </div>
      )}

      {onOpen && (canOpenPolicies || canOpenRoles) && (
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          {canOpenPolicies && (
            <button
              className="secondary-button"
              onClick={() => onOpen("policies")}
              type="button"
            >
              <AppIcon
                className="grid h-5 w-5 place-items-center"
                iconClassName="h-4 w-4"
                name="policies"
              />
              {pick("سياسات العضوية", "Membership policies")}
            </button>
          )}
          {canOpenRoles && (
            <button
              className="secondary-button"
              onClick={() => onOpen("roles")}
              type="button"
            >
              <AppIcon
                className="grid h-5 w-5 place-items-center"
                iconClassName="h-4 w-4"
                name="roles"
              />
              {pick("من يغيّر هذه القاعدة", "Who can change this rule")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function toDraft(s: MemberEntrySettings): Draft {
  return {
    debtMode: s.debtMode,
    debtAllowance: s.debtAllowance,
    currency: s.currency,
  };
}
