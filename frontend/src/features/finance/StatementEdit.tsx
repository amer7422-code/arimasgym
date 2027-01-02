import { useState } from "react";
import { apiRequest } from "../../api/client";
import {
  fieldRequired,
  fieldShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button, TextAreaField, TextField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { accountingError } from "../accounting/accountingShared";
import { readSigned, type StatementDetail } from "./bankShared";

// FIN-PAGES-01: a balance that was typed wrong. The opening one can change only on an account's first statement.
type Props = {
  statement: StatementDetail;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
};

export default function StatementEdit({
  statement,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [opening, setOpening] = useState(statement.openingBalance);
  const [closing, setClosing] = useState(statement.closingBalance);
  const [note, setNote] = useState(statement.note ?? "");
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const begins = readSigned(opening);
  const ends = readSigned(closing);
  const noted = !fieldRequired(layout, "note") || note.trim() !== "";
  const bad = p(
    "اكتب الرصيد بالأرقام، مثل 1500.50.",
    "Enter the balance in digits, like 1500.50.",
  );

  async function save() {
    setChecked(true);
    if (begins === null || ends === null || !noted || saving) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest<StatementDetail>(
        `/bank/statements/${encodeURIComponent(statement.id)}`,
        {
          method: "PATCH",
          body: {
            ...(statement.actions.editOpening
              ? { openingBalance: begins }
              : {}),
            closingBalance: ends,
            ...(fieldShown(layout, "note") ? { note: note.trim() } : {}),
          },
        },
      );
      onSaved();
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("تعذر حفظ الكشف.", "Could not save the statement."),
        ),
      );
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("تعديل الرصيد", "Change the balances")}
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
        <TextField
          disabled={!statement.actions.editOpening}
          error={checked && begins === null ? bad : undefined}
          helpText={
            statement.actions.editOpening
              ? undefined
              : p(
                  "هو ما انتهى به الكشف السابق.",
                  "It is what the statement before ended with.",
                )
          }
          label={p("رصيد البداية", "Opening balance")}
          name="openingBalance"
          onChange={(event) => setOpening(event.target.value)}
          value={opening}
        />
        <TextField
          error={checked && ends === null ? bad : undefined}
          label={p("رصيد النهاية", "Closing balance")}
          name="closingBalance"
          onChange={(event) => setClosing(event.target.value)}
          required
          value={closing}
        />
        {fieldShown(layout, "note") && (
          <TextAreaField
            error={
              checked && !noted ? p("اكتب ملاحظة.", "Write a note.") : undefined
            }
            label={p("ملاحظة", "Note")}
            maxLength={500}
            name="note"
            onChange={(event) => setNote(event.target.value)}
            required={fieldRequired(layout, "note")}
            value={note}
          />
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ", "Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
