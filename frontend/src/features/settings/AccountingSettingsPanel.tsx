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
  accountingError,
  type AccountingSettings,
} from "../accounting/accountingShared";
import { query } from "../hr/hrShared";

// ACC-02: Settings → Finance → Accounting (accounting.settings.manage). Per branch: whether people write journals and record
// other income, who has to agree, how far back a date may go, and whether a finished month closes by itself. Nothing here
// stops a sale: the accounts always take those.

type Props = {
  isArabic: boolean;
  canOpenRoles?: boolean;
  onOpen?: (link: "roles") => void;
};
type Toggle =
  | "journalsEnabled"
  | "secondPersonRequired"
  | "incomeEnabled"
  | "incomeReferenceRequired"
  | "autoCloseMonth";

const inside = (text: string, least: number, most: number) =>
  Math.min(most, Math.max(least, Math.trunc(Number(text) || 0)));

export default function AccountingSettingsPanel({
  isArabic,
  canOpenRoles = false,
  onOpen,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [branchId, setBranchId] = useState<string | null>(
    auth.branchId ?? auth.branches[0]?.id ?? null,
  );
  const [draft, setDraft] = useState<AccountingSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!branchId) return;
    let active = true;
    setDraft(null);
    setError(null);
    apiRequest<AccountingSettings>(`/accounting/settings${query({ branchId })}`)
      .then((loaded) => {
        if (active) setDraft(loaded);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            accountingError(
              reason,
              isArabic,
              isArabic
                ? "تعذر تحميل إعدادات المحاسبة."
                : "Could not load the accounting settings.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, isArabic]);

  const change = (next: Partial<AccountingSettings>) =>
    setDraft((d) => (d ? { ...d, ...next } : d));

  async function save() {
    if (!draft || !branchId) return;
    setSaving(true);
    setError(null);
    try {
      setDraft(
        await apiRequest<AccountingSettings>("/accounting/settings", {
          method: "PUT",
          body: {
            branchId,
            journalsEnabled: draft.journalsEnabled,
            secondPersonRequired: draft.secondPersonRequired,
            backdateDays: draft.backdateDays,
            incomeEnabled: draft.incomeEnabled,
            incomeReferenceRequired: draft.incomeReferenceRequired,
            autoCloseMonth: draft.autoCloseMonth,
            closeAfterDays: draft.closeAfterDays,
          },
        }),
      );
      notify(p("حُفظت إعدادات المحاسبة.", "Accounting settings saved."), {
        tone: "success",
      });
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p(
            "تعذر حفظ إعدادات المحاسبة.",
            "Could not save the accounting settings.",
          ),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const toggle = (
    key: Toggle,
    label: string,
    description: string,
    disabled = false,
  ) =>
    draft && (
      <SettingToggleRow
        checked={draft[key]}
        description={description}
        disabled={disabled}
        isArabic={isArabic}
        label={label}
        onChange={(value) => change({ [key]: value })}
      />
    );

  return (
    <section
      aria-labelledby="accounting-settings"
      className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon
          className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl"
          iconClassName="h-5 w-5"
          name="accounting"
          variant="badge"
        />
        <div>
          <h2 className="text-lg font-black" id="accounting-settings">
            {p("المحاسبة", "Accounting")}
          </h2>
          <p className="text-sm text-slate-500">
            {p(
              "لكل فرع قواعده. البيع والدفع والمصروفات والرواتب تُسجَّل في الحسابات دائماً، مهما كانت هذه الإعدادات.",
              "Each branch has its own rules. Sales, payments, expenses and salaries always enter the accounts, whatever is set here.",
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
        <div className="space-y-5">
          <div>
            <h3 className="font-extrabold">
              {p("القيود اليدوية", "Manual journals")}
            </h3>
            {toggle(
              "journalsEnabled",
              p("كتابة القيود اليدوية", "Write manual journals"),
              p(
                "عند الإيقاف لا يُكتب قيد جديد في هذا الفرع، وتبقى القيود السابقة.",
                "When off, this branch writes no new journal and keeps the earlier ones.",
              ),
            )}
            {toggle(
              "secondPersonRequired",
              p("موافقة شخص ثانٍ دائماً", "Always a second person"),
              p(
                "حتى من يملك صلاحية الموافقة ينتظر غيره في القيود التي يكتبها.",
                "Even somebody who may approve waits for another person on journals they write.",
              ),
              !draft.journalsEnabled,
            )}
          </div>
          <div>
            <h3 className="font-extrabold">
              {p("الإيرادات الأخرى", "Other income")}
            </h3>
            {toggle(
              "incomeEnabled",
              p("تسجيل الإيرادات الأخرى", "Record other income"),
              p(
                "ما يدخل النادي من غير الاشتراكات والمتجر والخدمات.",
                "What comes in besides subscriptions, the shop and services.",
              ),
            )}
            {toggle(
              "incomeReferenceRequired",
              p(
                "رقم المرجع إلزامي لغير النقد",
                "Reference required when it is not cash",
              ),
              p(
                "لا تُسجَّل بطاقة أو تحويل أو محفظة دون رقم مرجع.",
                "A card, transfer or wallet income needs its reference number.",
              ),
              !draft.incomeEnabled,
            )}
          </div>
          <label className="block text-sm">
            <span className="block font-bold">
              {p("أقدم تاريخ مسموح، بالأيام", "Oldest date allowed, in days")}
            </span>
            <span className="mb-1 block text-xs text-slate-500">
              {p(
                "للقيود والإيرادات. 0 يعني اليوم فقط.",
                "For journals and other income. 0 means today only.",
              )}
            </span>
            <Stepper>
              <input
                className="form-control tabular-nums"
                max={366}
                min={0}
                name="backdateDays"
                onChange={(event) =>
                  change({ backdateDays: inside(event.target.value, 0, 366) })
                }
                type="number"
                value={draft.backdateDays}
              />
            </Stepper>
          </label>
          <div>
            <h3 className="font-extrabold">
              {p("إغلاق الأشهر", "Closing months")}
            </h3>
            {toggle(
              "autoCloseMonth",
              p("إغلاق الشهر تلقائياً", "Close a month by itself"),
              p(
                "عند الإيقاف يُغلق الشهر بيد من يملك الصلاحية، أو يبقى مفتوحاً. لا يُغلق شهر فيه قيد ينتظر.",
                "When off, somebody with the permission closes it, or it stays open. A month with a waiting journal is never closed.",
              ),
            )}
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-bold">
                {p(
                  "بعد انتهاء الشهر بعدد من الأيام",
                  "This many days after the month ends",
                )}
              </span>
              <Stepper>
                <input
                  className="form-control tabular-nums"
                  disabled={!draft.autoCloseMonth}
                  max={28}
                  min={1}
                  name="closeAfterDays"
                  onChange={(event) =>
                    change({
                      closeAfterDays: inside(event.target.value, 1, 28),
                    })
                  }
                  type="number"
                  value={draft.closeAfterDays}
                />
              </Stepper>
            </label>
          </div>
          <Button loading={saving} onClick={() => void save()}>
            {p("حفظ", "Save")}
          </Button>
        </div>
      )}

      {canOpenRoles && onOpen && (
        <div className="border-t border-slate-100 pt-4">
          <Button onClick={() => onOpen("roles")} variant="secondary">
            {p(
              "من يرى الحسابات ومن يكتب فيها",
              "Who sees the accounts and who writes in them",
            )}
          </Button>
        </div>
      )}
    </section>
  );
}
