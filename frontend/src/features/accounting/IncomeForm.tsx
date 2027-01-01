import { useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  fieldRequired,
  fieldShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import {
  Button,
  SelectField,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { paymentMethod } from "../../shared/ui/statusSymbols";
import { newIdempotencyKey } from "../hr/hrShared";
import { readAmount } from "../targets/targetsShared";
import {
  INCOME_METHODS,
  accountText,
  accountingError,
  shiftDay,
  type AccountingOptions,
  type Income,
  type IncomeMethod,
} from "./accountingShared";

// ACC-02: money that is neither a subscription, a shop sale nor a booking: rent of a corner, a sponsor, old equipment sold.
// Cash goes into the drawer that is open now.
type Props = {
  options: AccountingOptions;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (income: Income) => void;
};

export default function IncomeForm({
  options,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [draft, setDraft] = useState({
    accountCode: "",
    amount: "",
    method: "CASH" as IncomeMethod,
    receivedOn: options.today,
    payer: "",
    reference: "",
    note: "",
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The same income sent again after a lost answer keeps its key, so it is recorded once.
  const sent = useRef<{ body: string; key: string } | null>(null);
  const change = (next: Partial<typeof draft>) =>
    setDraft((d) => ({ ...d, ...next }));

  const amount = readAmount(draft.amount);
  const needsReference =
    options.incomeReferenceRequired && draft.method !== "CASH";
  const firstDay = shiftDay(options.today, -options.backdateDays);
  const noDrawer = draft.method === "CASH" && !options.drawerOpen;
  const missing = {
    accountCode: draft.accountCode
      ? ""
      : p("اختر نوع الإيراد.", "Choose the kind of income."),
    amount: amount
      ? ""
      : p(
          "اكتب المبلغ بالأرقام، مثل 1500 أو 1500.50.",
          "Enter the amount in digits, like 1500 or 1500.50.",
        ),
    receivedOn:
      draft.receivedOn >= firstDay && draft.receivedOn <= options.today
        ? ""
        : p("اختر يوماً من الأيام المتاحة.", "Choose one of the days allowed."),
    payer:
      fieldRequired(layout, "payer") && !draft.payer.trim()
        ? p("اكتب ممن استُلم المبلغ.", "Write who paid.")
        : "",
    reference:
      needsReference && !draft.reference.trim()
        ? p("اكتب رقم المرجع.", "Write the reference number.")
        : "",
    note:
      fieldRequired(layout, "incomeNote") && !draft.note.trim()
        ? p("اكتب ملاحظة.", "Write a note.")
        : "",
  };
  const complete = Object.values(missing).every((text) => text === "");
  const shown = (key: keyof typeof missing) =>
    checked && missing[key] ? missing[key] : undefined;

  async function save() {
    setChecked(true);
    if (!complete || !amount || noDrawer || saving) return;
    const body = {
      branchId: options.branchId,
      accountCode: draft.accountCode,
      amount,
      method: draft.method,
      receivedOn: draft.receivedOn,
      ...(fieldShown(layout, "payer") && draft.payer.trim()
        ? { payer: draft.payer.trim() }
        : {}),
      ...(draft.method !== "CASH" && draft.reference.trim()
        ? { reference: draft.reference.trim() }
        : {}),
      ...(fieldShown(layout, "incomeNote") && draft.note.trim()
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
        await apiRequest<Income>("/accounting/income", {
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
          p("تعذر تسجيل الإيراد.", "Could not record the income."),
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
      title={p("إيراد جديد", "New income")}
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
        <SelectField
          error={shown("accountCode")}
          label={p("نوع الإيراد", "Kind of income")}
          name="accountCode"
          onChange={(event) => change({ accountCode: event.target.value })}
          required
          value={draft.accountCode}
        >
          <option value="">{p("اختر النوع", "Choose a kind")}</option>
          {options.incomeAccounts.map((account) => (
            <option key={account.code} value={account.code}>
              {accountText(account, isArabic)}
            </option>
          ))}
        </SelectField>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            error={shown("amount")}
            inputMode="decimal"
            label={p(
              `المبلغ (${options.currency})`,
              `Amount (${options.currency})`,
            )}
            name="amount"
            onChange={(event) => change({ amount: event.target.value })}
            required
            value={draft.amount}
          />
          <TextField
            error={shown("receivedOn")}
            label={p("تاريخ الاستلام", "Received on")}
            max={options.today}
            min={firstDay}
            name="receivedOn"
            onChange={(event) => change({ receivedOn: event.target.value })}
            required
            type="date"
            value={draft.receivedOn}
          />
        </div>
        <SelectField
          label={p("طريقة الدفع", "Paid by")}
          name="method"
          onChange={(event) =>
            change({ method: event.target.value as IncomeMethod })
          }
          required
          value={draft.method}
        >
          {INCOME_METHODS.map((method) => (
            <option key={method} value={method}>
              {paymentMethod(method, isArabic).name}
            </option>
          ))}
        </SelectField>
        {draft.method !== "CASH" && (
          <TextField
            error={shown("reference")}
            label={p("رقم المرجع", "Reference number")}
            maxLength={80}
            name="reference"
            onChange={(event) => change({ reference: event.target.value })}
            required={needsReference}
            value={draft.reference}
          />
        )}
        {fieldShown(layout, "payer") && (
          <TextField
            error={shown("payer")}
            label={p("ممن استُلم", "Received from")}
            maxLength={120}
            name="payer"
            onChange={(event) => change({ payer: event.target.value })}
            required={fieldRequired(layout, "payer")}
            value={draft.payer}
          />
        )}
        {fieldShown(layout, "incomeNote") && (
          <TextAreaField
            error={shown("note")}
            label={p("ملاحظة", "Note")}
            maxLength={500}
            name="note"
            onChange={(event) => change({ note: event.target.value })}
            required={fieldRequired(layout, "incomeNote")}
            value={draft.note}
          />
        )}
        {noDrawer ? (
          <InlineAlert
            action={
              auth.hasPermission("cash.session") && (
                <Button
                  onClick={() => {
                    window.location.hash = "#/finance/cash";
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {p("فتح الصندوق", "Open the drawer")}
                </Button>
              )
            }
            message={p(
              "النقد يدخل درج الفرع، ولا يوجد درج مفتوح الآن.",
              "Cash goes into the branch's drawer, and no drawer is open now.",
            )}
          />
        ) : (
          <p className="text-sm text-text-secondary" role="status">
            {draft.method === "CASH"
              ? p(
                  "يُسجَّل فوراً، ويدخل المبلغ في الدرج المفتوح.",
                  "It is recorded now, and the cash goes into the open drawer.",
                )
              : p(
                  "يُسجَّل فوراً في الحسابات.",
                  "It is recorded in the accounts now.",
                )}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button disabled={noDrawer} loading={saving} type="submit">
            {p("تسجيل الإيراد", "Record income")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
