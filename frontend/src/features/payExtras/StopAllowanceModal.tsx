import { useState } from "react";
import { apiRequest } from "../../api/client";
import { Button, TextField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { money, monthText, shiftMonth } from "../targets/targetsShared";
import { payExtraError, type Allowance } from "./payExtrasShared";

// PAY-EXTRAS-01: an approved allowance never changes its amount. It stops after a month, and another one is written.

type Props = {
  isArabic: boolean;
  allowance: Allowance;
  /** YYYY-MM, the running month. */
  month: string;
  onClose: () => void;
  onSaved: () => void;
};

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export default function StopAllowanceModal({
  isArabic,
  allowance,
  month,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const earliest = shiftMonth(month, -1);
  const [lastMonth, setLastMonth] = useState(
    allowance.startsMonth > month ? earliest : month,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid =
    MONTH.test(lastMonth) &&
    lastMonth >= earliest &&
    (allowance.endsMonth === null || lastMonth <= allowance.endsMonth);
  const never = valid && lastMonth < allowance.startsMonth;

  async function save() {
    if (!valid || saving) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest<Allowance>(
        `/allowances/${encodeURIComponent(allowance.id)}/stop`,
        { method: "POST", body: { lastMonth } },
      );
      onSaved();
    } catch (reason) {
      setError(
        payExtraError(
          reason,
          isArabic,
          p("تعذر إيقاف البدل.", "Could not stop the allowance."),
        ),
      );
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p(`إيقاف ${allowance.name}`, `Stop ${allowance.name}`)}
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
          {allowance.employee.name} ·{" "}
          {money(allowance.amount, allowance.currency, isArabic)}{" "}
          {p("كل شهر", "each month")}
        </p>
        <TextField
          error={
            valid
              ? undefined
              : p(
                  `اختر شهراً من ${monthText(earliest, true)}${allowance.endsMonth ? ` إلى ${monthText(allowance.endsMonth, true)}` : " فما بعده"}.`,
                  `Choose a month from ${monthText(earliest, false)}${allowance.endsMonth ? ` to ${monthText(allowance.endsMonth, false)}` : " on"}.`,
                )
          }
          label={p("آخر شهر يُصرف فيه", "Last month it is paid")}
          max={allowance.endsMonth ?? undefined}
          min={earliest}
          name="lastMonth"
          onChange={(event) => setLastMonth(event.target.value)}
          required
          type="month"
          value={lastMonth}
        />
        {valid && (
          <p className="text-sm text-text-secondary" role="status">
            {never
              ? p(
                  "لم يبدأ هذا البدل بعد، فلن يُصرف أبداً.",
                  "This allowance did not start yet, so it is never paid.",
                )
              : p(
                  `يُصرف مع راتب ${monthText(lastMonth, true)} ثم يتوقف. لتغيير المبلغ اكتب بدلاً جديداً من الشهر التالي.`,
                  `It is paid with the salary of ${monthText(lastMonth, false)}, then stops. For another amount, write a new one from the month after.`,
                )}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button
            disabled={!valid}
            loading={saving}
            type="submit"
            variant="danger"
          >
            {p("إيقاف البدل", "Stop the allowance")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
