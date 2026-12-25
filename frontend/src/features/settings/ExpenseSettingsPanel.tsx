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
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { Stepper } from "../../shared/ui/Stepper";
import { notify } from "../../shared/ui/Toast";
import {
  EXPENSE_AMOUNT,
  categoryName,
  expenseError,
  type ExpenseCategory,
  type ExpenseSettings,
} from "../expenses/expensesShared";
import { query } from "../hr/hrShared";

// EXP-01: Settings → Finance → Expenses (expense.settings.manage). Per branch: on or off, the amount above which an
// expense waits for approval, the fields that must be filled and how old a receipt may be. For the whole club: the
// categories, each posting to one expense account.

type Account = { code: string; name: string };
type Editing = {
  id: string | null;
  nameAr: string;
  nameEn: string;
  accountCode: string;
};

type Props = {
  isArabic: boolean;
  canOpenRoles?: boolean;
  onOpen?: (link: "roles") => void;
};

const ACCOUNT_NAMES_AR: Record<string, string> = {
  "5200": "إيجار",
  "5210": "مرافق",
  "5220": "صيانة",
  "5230": "نظافة ومستلزمات",
  "5240": "تسويق",
  "5250": "رسوم حكومية",
  "5260": "نقل",
  "5270": "بضاعة للبيع",
  "5290": "مصروفات أخرى",
};

export default function ExpenseSettingsPanel({
  isArabic,
  canOpenRoles = false,
  onOpen,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [branchId, setBranchId] = useState<string | null>(
    auth.branchId ?? auth.branches[0]?.id ?? null,
  );
  const [draft, setDraft] = useState<ExpenseSettings | null>(null);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!branchId) return;
    let active = true;
    setDraft(null);
    setError(null);
    apiRequest<ExpenseSettings>(`/expenses/settings${query({ branchId })}`)
      .then((loaded) => {
        if (active) setDraft(loaded);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            expenseError(
              reason,
              isArabic,
              p(
                "تعذر تحميل إعدادات المصروفات.",
                "Could not load the expense settings.",
              ),
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, isArabic]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<ExpenseCategory[]>("/expenses/categories"),
      apiRequest<Account[]>("/expenses/accounts"),
    ])
      .then(([list, codes]) => {
        if (!active) return;
        setCategories(list);
        setAccounts(codes);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            expenseError(
              reason,
              isArabic,
              p("تعذر تحميل الفئات.", "Could not load the categories."),
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [isArabic]);

  const change = <K extends keyof ExpenseSettings>(
    key: K,
    value: ExpenseSettings[K],
  ) => setDraft((d) => (d ? { ...d, [key]: value } : d));

  async function save() {
    if (!draft || !branchId) return;
    const approvalLimit = draft.approvalLimit.trim() || "0";
    if (!EXPENSE_AMOUNT.test(approvalLimit)) {
      setError(
        p(
          "اكتب الحد بالأرقام، مثل 500 أو 500.50.",
          "Enter the limit in digits, like 500 or 500.50.",
        ),
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      setDraft(
        await apiRequest<ExpenseSettings>("/expenses/settings", {
          method: "PUT",
          body: {
            branchId,
            enabled: draft.enabled,
            approvalLimit,
            referenceRequired: draft.referenceRequired,
            payeeRequired: draft.payeeRequired,
            noteRequired: draft.noteRequired,
            backdateDays: draft.backdateDays,
          },
        }),
      );
      notify(p("حُفظت إعدادات المصروفات.", "Expense settings saved."), {
        tone: "success",
      });
    } catch (reason) {
      setError(
        expenseError(
          reason,
          isArabic,
          p(
            "تعذر حفظ إعدادات المصروفات.",
            "Could not save the expense settings.",
          ),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  async function saveCategory(
    id: string | null,
    body: Partial<Omit<ExpenseCategory, "id" | "nameEn">> & { nameEn?: string },
  ) {
    setSaving(true);
    setFormError(null);
    try {
      const saved = await apiRequest<ExpenseCategory>(
        id
          ? `/expenses/categories/${encodeURIComponent(id)}`
          : "/expenses/categories",
        { method: id ? "PATCH" : "POST", body },
      );
      setCategories((list) =>
        id
          ? list.map((item) => (item.id === id ? saved : item))
          : [...list, saved],
      );
      setEditing(null);
    } catch (reason) {
      const text = expenseError(
        reason,
        isArabic,
        p("تعذر حفظ الفئة.", "Could not save the category."),
      );
      if (editing) setFormError(text);
      else notify(text, { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  const accountName = (code: string) =>
    (isArabic ? ACCOUNT_NAMES_AR[code] : undefined) ??
    accounts.find((account) => account.code === code)?.name ??
    code;
  const fields: {
    key: "referenceRequired" | "payeeRequired" | "noteRequired";
    label: string;
    description: string;
  }[] = [
    {
      key: "referenceRequired",
      label: p(
        "رقم المرجع إلزامي للتحويل والمحفظة",
        "Reference required for transfers and wallets",
      ),
      description: p(
        "لا يُسجَّل تحويل أو محفظة دون رقم مرجع.",
        "A transfer or wallet expense needs its reference number.",
      ),
    },
    {
      key: "payeeRequired",
      label: p("«لمن دُفع» إلزامي", "“Paid to” is required"),
      description: p(
        "يكتب الموظف اسم المستفيد في كل مصروف.",
        "Staff write who was paid on every expense.",
      ),
    },
    {
      key: "noteRequired",
      label: p("الملاحظة إلزامية", "The note is required"),
      description: p(
        "يكتب الموظف ملاحظة في كل مصروف.",
        "Staff write a note on every expense.",
      ),
    },
  ];
  const editingOk =
    editing !== null &&
    editing.nameAr.trim().length >= 2 &&
    editing.accountCode !== "";

  return (
    <section
      aria-labelledby="expense-settings"
      className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon
          className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl"
          iconClassName="h-5 w-5"
          name="expenses"
          variant="badge"
        />
        <div>
          <h2 className="text-lg font-black" id="expense-settings">
            {p("المصروفات", "Expenses")}
          </h2>
          <p className="text-sm text-slate-500">
            {p(
              "لكل فرع قواعده بعملته. تُطبق على كل مصروف جديد من الآن.",
              "Each branch has its own rules, in its currency. They apply to every new expense from now on.",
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
              "عند الإيقاف لا يُسجَّل مصروف جديد في هذا الفرع، وتبقى المصروفات السابقة.",
              "When off, this branch records no new expense and keeps the earlier ones.",
            )}
            isArabic={isArabic}
            label={p("تسجيل المصروفات", "Record expenses")}
            onChange={(value) => change("enabled", value)}
          />
          <TextField
            disabled={!draft.enabled}
            helpText={p(
              "ما زاد على هذا المبلغ ينتظر الموافقة. اترك 0 لينتظر كل مصروف.",
              "An expense above this waits for approval. Leave 0 and every expense waits.",
            )}
            inputMode="decimal"
            label={p(
              `حد الموافقة (${draft.currency})`,
              `Approval limit (${draft.currency})`,
            )}
            name="approvalLimit"
            onChange={(event) => change("approvalLimit", event.target.value)}
            value={draft.approvalLimit}
          />
          <label className="block text-sm">
            <span className="block font-bold">
              {p("أقصى عمر للإيصال بالأيام", "Oldest receipt, in days")}
            </span>
            <span className="mb-1 block text-xs text-slate-500">
              {p(
                "0 يعني إيصالات اليوم فقط.",
                "0 means receipts of today only.",
              )}
            </span>
            <Stepper>
              <input
                className="form-control tabular-nums"
                disabled={!draft.enabled}
                max={366}
                min={0}
                name="backdateDays"
                onChange={(event) =>
                  change(
                    "backdateDays",
                    Math.min(
                      366,
                      Math.max(0, Math.trunc(Number(event.target.value) || 0)),
                    ),
                  )
                }
                type="number"
                value={draft.backdateDays}
              />
            </Stepper>
          </label>
          <div>
            {fields.map((field) => (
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
          <Button loading={saving && !editing} onClick={() => void save()}>
            {p("حفظ", "Save")}
          </Button>
        </div>
      )}

      <div className="space-y-3 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-extrabold">
              {p("فئات المصروفات", "Expense categories")}
            </h3>
            <p className="text-xs text-slate-500">
              {p(
                "قائمة واحدة لكل الفروع. إيقاف الفئة يخفيها من النموذج ويبقي مصروفاتها السابقة.",
                "One list for every branch. Switching a category off hides it from the form and keeps its past expenses.",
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
                accountCode: "5290",
              });
            }}
            size="sm"
            variant="secondary"
          >
            {p("إضافة فئة", "Add a category")}
          </Button>
        </div>
        <ul className="divide-y divide-slate-100">
          {categories.map((category) => (
            <li
              className="flex flex-wrap items-center justify-between gap-3 py-2"
              key={category.id}
            >
              <div className="min-w-0">
                <p className="text-sm font-bold">
                  {categoryName(category, isArabic)}
                </p>
                <p className="text-xs text-slate-500">
                  {p("حساب: ", "Account: ")}
                  {accountName(category.accountCode)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!category.isActive && (
                  <StatusBadge>{p("متوقفة", "Off")}</StatusBadge>
                )}
                <Button
                  disabled={saving}
                  onClick={() => {
                    setFormError(null);
                    setEditing({
                      id: category.id,
                      nameAr: category.nameAr,
                      nameEn: category.nameEn ?? "",
                      accountCode: category.accountCode,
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
                    `Switch ${categoryName(category, false)}`,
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
              "من يسجّل المصروفات ومن يوافق عليها",
              "Who records and who approves expenses",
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
              ? p("تعديل الفئة", "Edit category")
              : p("فئة جديدة", "New category")
          }
        >
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!editingOk) return;
              void saveCategory(editing.id, {
                nameAr: editing.nameAr.trim(),
                nameEn: editing.nameEn.trim(),
                accountCode: editing.accountCode,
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
            <SelectField
              helpText={p(
                "يظهر المبلغ في هذا الحساب داخل التقارير.",
                "The amount shows in this account in the reports.",
              )}
              label={p("حساب المصروف", "Expense account")}
              name="accountCode"
              onChange={(event) =>
                setEditing({ ...editing, accountCode: event.target.value })
              }
              required
              value={editing.accountCode}
            >
              {accounts.map((account) => (
                <option key={account.code} value={account.code}>
                  {accountName(account.code)}
                </option>
              ))}
            </SelectField>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setEditing(null)} variant="secondary">
                {p("إلغاء", "Cancel")}
              </Button>
              <Button disabled={!editingOk} loading={saving} type="submit">
                {p("حفظ الفئة", "Save category")}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
