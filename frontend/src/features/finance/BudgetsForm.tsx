import { useState } from "react";
import { apiRequest } from "../../api/client";
import { Button, TextField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import { accountingError, isZero } from "../accounting/accountingShared";
import { categoryName } from "../expenses/expensesShared";
import { cents, fromCents, money, monthText } from "../targets/targetsShared";
import { readMoney } from "./bankShared";
import type { Budgets } from "./budgetsShared";

// FIN-PAGES-01: one month's budget, a line for each category. An empty line is a category without a budget. Only what changed is sent,
// so two people who write different lines at once both keep theirs.
type Props = {
  data: Budgets;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
};

export default function BudgetsForm({
  data,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      data.rows.map((row) => [row.category.id, row.budget ?? ""]),
    ),
  );
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rows = data.rows.map((row) => {
    const text = (draft[row.category.id] ?? "").trim();
    const amount = text === "" ? "0" : readMoney(text);
    return {
      row,
      text: draft[row.category.id] ?? "",
      amount,
      changed: amount !== null && cents(amount) !== cents(row.budget ?? "0"),
    };
  });
  const bad = rows.some((one) => one.amount === null);
  const total = rows.reduce((sum, one) => sum + cents(one.amount ?? "0"), 0);

  async function save() {
    setChecked(true);
    if (bad || saving) return;
    const items = rows
      .filter((one) => one.changed)
      .map((one) => ({
        categoryId: one.row.category.id,
        amount: one.amount === null || isZero(one.amount) ? null : one.amount,
      }));
    if (items.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiRequest<Budgets>("/budgets", {
        method: "PUT",
        body: { branchId: data.branchId, month: data.month, items },
      });
      notify(p("حُفظت الميزانية.", "Budget saved."), { tone: "success" });
      onSaved();
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("تعذر حفظ الميزانية.", "Could not save the budget."),
        ),
      );
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p(
        `ميزانية ${monthText(data.month, isArabic)}`,
        `Budget of ${monthText(data.month, isArabic)}`,
      )}
      wide
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && <InlineAlert message={error} />}
        <p className="text-sm text-text-secondary">
          {p(
            `المبالغ بعملة ${data.currency}. اترك الفئة فارغة لتبقى بلا ميزانية.`,
            `Amounts are in ${data.currency}. Leave a category empty to keep it without a budget.`,
          )}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {rows.map(({ row, text, amount }) => (
            <TextField
              error={
                checked && amount === null
                  ? p(
                      "اكتب المبلغ بالأرقام، مثل 1500.",
                      "Enter the amount in digits, like 1500.",
                    )
                  : undefined
              }
              helpText={
                isZero(row.previousSpent)
                  ? undefined
                  : p(
                      `صُرف الشهر السابق ${money(row.previousSpent, data.currency, isArabic)}`,
                      `${money(row.previousSpent, data.currency, isArabic)} spent the month before`,
                    )
              }
              inputMode="decimal"
              key={row.category.id}
              label={categoryName(row.category, isArabic)}
              name={`budget-${row.category.id}`}
              onChange={(event) =>
                setDraft((before) => ({
                  ...before,
                  [row.category.id]: event.target.value,
                }))
              }
              value={text}
            />
          ))}
        </div>
        <p className="text-sm font-bold" role="status">
          {p("مجموع الميزانية", "The budget in total")}:{" "}
          {money(fromCents(total), data.currency, isArabic)}
        </p>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ الميزانية", "Save the budget")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
