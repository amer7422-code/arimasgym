import { useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  fieldRequired,
  fieldShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button, TextAreaField, TextField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import {
  accountText,
  accountingError,
  dayText,
  shiftDay,
} from "../accounting/accountingShared";
import { newIdempotencyKey } from "../hr/hrShared";
import { money } from "../targets/targetsShared";
import {
  readSigned,
  type BankAccount,
  type BankOptions,
  type StatementDetail,
} from "./bankShared";

// FIN-PAGES-01: the days and the two balances of one statement. After the first, each begins where the one before ended.
type Props = {
  options: BankOptions;
  account: BankAccount;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (statement: StatementDetail) => void;
};

export default function StatementForm({
  options,
  account,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const before = account.last;
  const firstDay = before ? shiftDay(before.endsOn, 1) : undefined;
  const [draft, setDraft] = useState({
    startsOn: firstDay ?? `${options.today.slice(0, 7)}-01`,
    endsOn: options.today,
    opening: before?.closingBalance ?? "",
    closing: "",
    note: "",
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sent = useRef<{ body: string; key: string } | null>(null);
  const change = (next: Partial<typeof draft>) =>
    setDraft((d) => ({ ...d, ...next }));

  const opening = readSigned(draft.opening);
  const closing = readSigned(draft.closing);
  const badAmount = p(
    "اكتب الرصيد بالأرقام، مثل 1500.50، وبإشارة ناقص إن كان مكشوفاً.",
    "Enter the balance in digits, like 1500.50, with a minus if it is overdrawn.",
  );
  const missing = {
    startsOn:
      draft.startsOn &&
      draft.startsOn <= options.today &&
      (!firstDay || draft.startsOn >= firstDay)
        ? ""
        : p("اختر يوماً من الأيام المتاحة.", "Choose one of the days allowed."),
    endsOn:
      draft.endsOn >= draft.startsOn && draft.endsOn <= options.today
        ? ""
        : p(
            "اختر يوماً بين البداية واليوم.",
            "Choose a day between the start and today.",
          ),
    opening: opening === null ? badAmount : "",
    closing: closing === null ? badAmount : "",
    note:
      fieldRequired(layout, "note") && !draft.note.trim()
        ? p("اكتب ملاحظة.", "Write a note.")
        : "",
  };
  const complete = Object.values(missing).every((text) => text === "");
  const shown = (key: keyof typeof missing) =>
    checked && missing[key] ? missing[key] : undefined;

  async function save() {
    setChecked(true);
    if (!complete || saving) return;
    const body = {
      branchId: options.branchId,
      accountCode: account.code,
      startsOn: draft.startsOn,
      endsOn: draft.endsOn,
      openingBalance: opening,
      closingBalance: closing,
      ...(fieldShown(layout, "note") && draft.note.trim()
        ? { note: draft.note.trim() }
        : {}),
    };
    const text = JSON.stringify(body);
    if (sent.current?.body !== text)
      sent.current = { body: text, key: newIdempotencyKey() };
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiRequest<StatementDetail>("/bank/statements", {
          method: "POST",
          body,
          headers: { "Idempotency-Key": sent.current.key },
        }),
      );
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("تعذر حفظ الكشف.", "Could not save the statement."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p(
        `كشف جديد: ${accountText(account, isArabic)}`,
        `New statement: ${accountText(account, isArabic)}`,
      )}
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
          {before
            ? p(
                `يبدأ بعد الكشف السابق الذي انتهى في ${dayText(before.endsOn, isArabic)} برصيد ${money(before.closingBalance, options.currency, isArabic)}.`,
                `It begins after the last statement, which ended on ${dayText(before.endsOn, isArabic)} with ${money(before.closingBalance, options.currency, isArabic)}.`,
              )
            : p(
                "هذا أول كشف للحساب. ما سبق يوم بدايته من قيود يُعد داخل رصيد البداية.",
                "This is the account's first statement. Entries from before its first day count as part of the opening balance.",
              )}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            error={shown("startsOn")}
            label={p("من تاريخ", "From")}
            max={options.today}
            min={firstDay}
            name="startsOn"
            onChange={(event) => change({ startsOn: event.target.value })}
            required
            type="date"
            value={draft.startsOn}
          />
          <TextField
            error={shown("endsOn")}
            label={p("إلى تاريخ", "To")}
            max={options.today}
            min={draft.startsOn || undefined}
            name="endsOn"
            onChange={(event) => change({ endsOn: event.target.value })}
            required
            type="date"
            value={draft.endsOn}
          />
          <TextField
            disabled={before !== null}
            error={shown("opening")}
            inputMode="text"
            label={p(
              `رصيد البداية (${options.currency})`,
              `Opening balance (${options.currency})`,
            )}
            name="openingBalance"
            onChange={(event) => change({ opening: event.target.value })}
            required
            value={draft.opening}
          />
          <TextField
            error={shown("closing")}
            inputMode="text"
            label={p(
              `رصيد النهاية (${options.currency})`,
              `Closing balance (${options.currency})`,
            )}
            name="closingBalance"
            onChange={(event) => change({ closing: event.target.value })}
            required
            value={draft.closing}
          />
        </div>
        {fieldShown(layout, "note") && (
          <TextAreaField
            error={shown("note")}
            label={p("ملاحظة", "Note")}
            maxLength={500}
            name="note"
            onChange={(event) => change({ note: event.target.value })}
            required={fieldRequired(layout, "note")}
            value={draft.note}
          />
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("فتح الكشف", "Open the statement")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
