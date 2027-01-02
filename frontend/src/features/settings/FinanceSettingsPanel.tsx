import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { AppIcon } from "../../shared/ui/AppIcon";
import {
  Button,
  SelectField,
  StatusBadge,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { Stepper } from "../../shared/ui/Stepper";
import { notify } from "../../shared/ui/Toast";
import { accountingError } from "../accounting/accountingShared";
import { lifeText, named } from "../finance/assetsShared";
import { readMoney } from "../finance/bankShared";
import { query } from "../hr/hrShared";

// FIN-PAGES-01: Settings → Finance → Assets and budgets (finance.settings.manage). Per branch: the least an expense has to be for it to
// be offered as an asset, and how much of a budget is spent before the bell says so. For the whole club: the kinds of assets, each
// with the years it is used, which are the club's and its accountant's to choose.

type Settings = {
  branchId: string;
  currency: string;
  assetMinCost: string;
  budgetWarnPercent: number;
};
type Category = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  lifeMonths: number | null;
  isActive: boolean;
};
type Editing = {
  id: string | null;
  nameAr: string;
  nameEn: string;
  years: string;
  months: string;
};
type Props = {
  isArabic: boolean;
  canOpenRoles?: boolean;
  onOpen?: (link: "roles") => void;
};
const LONGEST = 600;
const whole = (text: string) =>
  text.trim() === "" ? 0 : /^\d{1,3}$/.test(text.trim()) ? Number(text) : null;

export default function FinanceSettingsPanel({
  isArabic,
  canOpenRoles = false,
  onOpen,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [branchId, setBranchId] = useState<string | null>(
    auth.branchId ?? auth.branches[0]?.id ?? null,
  );
  const [draft, setDraft] = useState<Settings | null>(null);
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!branchId) return;
    let active = true;
    setDraft(null);
    setError(null);
    apiRequest<Settings>(`/finance-settings${query({ branchId })}`)
      .then((loaded) => {
        if (active) setDraft(loaded);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            accountingError(
              reason,
              isArabic,
              p("تعذر تحميل الإعدادات.", "Could not load the settings."),
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, isArabic]);

  useEffect(() => {
    let active = true;
    apiRequest<Category[]>("/finance-settings/asset-categories")
      .then((list) => {
        if (active) setCategories(list);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            accountingError(
              reason,
              isArabic,
              p("تعذر تحميل أنواع الأصول.", "Could not load the asset kinds."),
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [isArabic]);

  async function save() {
    if (!draft || !branchId || saving) return;
    const assetMinCost =
      draft.assetMinCost.trim() === "" ? "0.00" : readMoney(draft.assetMinCost);
    if (!assetMinCost) {
      setError(
        p(
          "اكتب المبلغ بالأرقام، مثل 50000.",
          "Enter the amount in digits, like 50000.",
        ),
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      setDraft(
        await apiRequest<Settings>("/finance-settings", {
          method: "PUT",
          body: {
            branchId,
            assetMinCost,
            budgetWarnPercent: draft.budgetWarnPercent,
          },
        }),
      );
      notify(p("حُفظت الإعدادات.", "Settings saved."), { tone: "success" });
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("تعذر حفظ الإعدادات.", "Could not save the settings."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  async function saveCategory(
    id: string | null,
    body: {
      nameAr?: string;
      nameEn?: string;
      lifeMonths?: number | null;
      isActive?: boolean;
    },
  ) {
    setSaving(true);
    setFormError(null);
    try {
      const saved = await apiRequest<Category>(
        `/finance-settings/asset-categories${id ? `/${encodeURIComponent(id)}` : ""}`,
        { method: id ? "PATCH" : "POST", body },
      );
      setCategories((list) =>
        id
          ? (list ?? []).map((item) => (item.id === id ? saved : item))
          : [...(list ?? []), saved],
      );
      setEditing(null);
    } catch (reason) {
      const text = accountingError(
        reason,
        isArabic,
        p("تعذر حفظ النوع.", "Could not save the kind."),
      );
      if (editing) setFormError(text);
      else notify(text, { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  const years = editing ? whole(editing.years) : null;
  const months = editing ? whole(editing.months) : null;
  const life = years === null || months === null ? null : years * 12 + months;
  const lifeOk = life !== null && life <= LONGEST;
  const editingOk =
    editing !== null && editing.nameAr.trim().length >= 2 && lifeOk;

  return (
    <section
      aria-labelledby="finance-settings"
      className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon
          className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl"
          iconClassName="h-5 w-5"
          name="assets"
          variant="badge"
        />
        <div>
          <h2 className="text-lg font-black" id="finance-settings">
            {p("الأصول والميزانيات", "Assets and budgets")}
          </h2>
          <p className="text-sm text-slate-500">
            {p(
              "لكل فرع قواعده بعملته، وأنواع الأصول واحدة لكل الفروع.",
              "Each branch has its own rules, in its currency. The kinds of assets are one list for every branch.",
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
          <TextField
            helpText={p(
              "ما يقل عن هذا يبقى مصروفاً ولا يُعرض كأصل. اترك 0 لعرض كل مصروف. اسأل محاسبك عن الحد المناسب.",
              "Anything less stays an expense and is not offered as an asset. Leave 0 to offer every expense. Ask your accountant which limit suits you.",
            )}
            inputMode="decimal"
            label={p(
              `أقل تكلفة للأصل (${draft.currency})`,
              `Least cost of an asset (${draft.currency})`,
            )}
            name="assetMinCost"
            onChange={(event) =>
              setDraft({ ...draft, assetMinCost: event.target.value })
            }
            value={draft.assetMinCost}
          />
          <label className="block text-sm">
            <span className="block font-bold">
              {p(
                "نبّهني حين يُصرف من الميزانية (%)",
                "Warn me once this much of a budget is spent (%)",
              )}
            </span>
            <span className="mb-1 block text-xs text-slate-500">
              {p(
                "يظهر التنبيه في الجرس، ولا يمنع مصروفاً.",
                "The bell says so. It stops no expense.",
              )}
            </span>
            <Stepper>
              <input
                className="form-control tabular-nums"
                max={100}
                min={1}
                name="budgetWarnPercent"
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    budgetWarnPercent: Math.min(
                      100,
                      Math.max(1, Math.trunc(Number(event.target.value) || 1)),
                    ),
                  })
                }
                type="number"
                value={draft.budgetWarnPercent}
              />
            </Stepper>
          </label>
          <Button loading={saving && !editing} onClick={() => void save()}>
            {p("حفظ", "Save")}
          </Button>
        </div>
      )}

      <div className="space-y-3 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-extrabold">
              {p("أنواع الأصول", "Kinds of assets")}
            </h3>
            <p className="text-xs text-slate-500">
              {p(
                "مدة الاستخدام تُقترح عند إضافة أصل من النوع، ويمكن تغييرها لكل أصل. لا تتغير الأصول المضافة من قبل.",
                "The length of use is suggested when an asset of the kind is added, and each asset can have its own. Assets added before do not change.",
              )}
            </p>
          </div>
          <Button
            onClick={() => {
              setFormError(null);
              setEditing({
                id: null,
                nameAr: "",
                nameEn: "",
                years: "",
                months: "",
              });
            }}
            size="sm"
            variant="secondary"
          >
            {p("إضافة نوع", "Add a kind")}
          </Button>
        </div>
        <ul className="divide-y divide-slate-100">
          {(categories ?? []).map((category) => (
            <li
              className="flex flex-wrap items-center justify-between gap-3 py-2"
              key={category.id}
            >
              <div className="min-w-0">
                <p className="text-sm font-bold">{named(category, isArabic)}</p>
                <p className="text-xs text-slate-500">
                  {category.lifeMonths
                    ? lifeText(category.lifeMonths, isArabic)
                    : p("بلا مدة مقترحة", "No suggested length")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!category.isActive && (
                  <StatusBadge>{p("متوقف", "Off")}</StatusBadge>
                )}
                <Button
                  disabled={saving}
                  onClick={() => {
                    setFormError(null);
                    setEditing({
                      id: category.id,
                      nameAr: category.nameAr,
                      nameEn: category.nameEn ?? "",
                      years: category.lifeMonths
                        ? String(Math.floor(category.lifeMonths / 12))
                        : "",
                      months:
                        category.lifeMonths && category.lifeMonths % 12
                          ? String(category.lifeMonths % 12)
                          : "",
                    });
                  }}
                  size="sm"
                  variant="tertiary"
                >
                  {p("تعديل", "Edit")}
                </Button>
                <input
                  aria-label={p(
                    `تشغيل ${category.nameAr}`,
                    `Switch ${named(category, false)}`,
                  )}
                  checked={category.isActive}
                  className="kit-switch"
                  disabled={saving}
                  onChange={(event) =>
                    void saveCategory(category.id, {
                      isActive: event.target.checked,
                    })
                  }
                  role="switch"
                  type="checkbox"
                />
              </div>
            </li>
          ))}
        </ul>
      </div>

      {canOpenRoles && onOpen && (
        <div className="border-t border-slate-100 pt-4">
          <Button onClick={() => onOpen("roles")} variant="secondary">
            {p(
              "من يدير الأصول والميزانيات ومطابقة البنك",
              "Who manages assets, budgets and bank matching",
            )}
          </Button>
        </div>
      )}

      {editing && (
        <Modal
          closeLabel={p("إغلاق", "Close")}
          onClose={() => setEditing(null)}
          title={
            editing.id
              ? p("تعديل النوع", "Edit the kind")
              : p("نوع جديد", "New kind")
          }
        >
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!editingOk || saving) return;
              void saveCategory(editing.id, {
                nameAr: editing.nameAr.trim(),
                nameEn: editing.nameEn.trim(),
                lifeMonths: life || null,
              });
            }}
          >
            {formError && <InlineAlert message={formError} />}
            <TextField
              label={p("الاسم بالعربية", "Arabic name")}
              maxLength={80}
              name="nameAr"
              onChange={(event) =>
                setEditing({ ...editing, nameAr: event.target.value })
              }
              required
              value={editing.nameAr}
            />
            <TextField
              label={p("الاسم بالإنجليزية", "English name")}
              maxLength={80}
              name="nameEn"
              onChange={(event) =>
                setEditing({ ...editing, nameEn: event.target.value })
              }
              value={editing.nameEn}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                error={
                  lifeOk
                    ? undefined
                    : p(
                        "اكتب مدة بالأرقام حتى 50 سنة.",
                        "Write a length in digits, up to 50 years.",
                      )
                }
                inputMode="numeric"
                label={p("سنوات الاستخدام", "Years of use")}
                name="years"
                onChange={(event) =>
                  setEditing({ ...editing, years: event.target.value })
                }
                value={editing.years}
              />
              <TextField
                inputMode="numeric"
                label={p("وأشهر", "And months")}
                name="months"
                onChange={(event) =>
                  setEditing({ ...editing, months: event.target.value })
                }
                value={editing.months}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setEditing(null)} variant="secondary">
                {p("إلغاء", "Cancel")}
              </Button>
              <Button disabled={!editingOk} loading={saving} type="submit">
                {p("حفظ النوع", "Save the kind")}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
