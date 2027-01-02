import { useState } from "react";
import { apiRequest } from "../../api/client";
import { Button, SelectField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import { accountingError } from "../accounting/accountingShared";
import { monthText } from "../targets/targetsShared";
import { copyMonths, type Budgets } from "./budgetsShared";

// FIN-PAGES-01: the same budget for the months that follow. What somebody already wrote there stays as it is.
type Props = {
  data: Budgets;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
};

export default function BudgetsCopy({
  data,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const months = copyMonths(data.month);
  const [last, setLast] = useState(months[0] ?? data.month);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest<Budgets>("/budgets/copy", {
        method: "POST",
        body: {
          branchId: data.branchId,
          month: data.month,
          to: months.filter((month) => month <= last),
        },
      });
      notify(p("نُسخت الميزانية.", "Budget copied."), { tone: "success" });
      onSaved();
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("تعذر نسخ الميزانية.", "Could not copy the budget."),
        ),
      );
      setSaving(false);
    }
  }

  return (
    <Modal
      asksBeforeLosing={false}
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("نسخ الميزانية", "Copy the budget")}
    >
      <div className="space-y-4">
        {error && <InlineAlert message={error} />}
        <SelectField
          helpText={p(
            "ما كُتب من قبل في تلك الأشهر يبقى كما هو.",
            "What is already written in those months stays.",
          )}
          label={p(
            `من ${monthText(data.month, isArabic)} إلى الأشهر التالية حتى`,
            `From ${monthText(data.month, isArabic)} to the months after it, up to`,
          )}
          name="last"
          onChange={(event) => setLast(event.target.value)}
          value={last}
        >
          {months.map((month) => (
            <option key={month} value={month}>
              {monthText(month, isArabic)}
            </option>
          ))}
        </SelectField>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} onClick={() => void save()}>
            {p("نسخ", "Copy")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
