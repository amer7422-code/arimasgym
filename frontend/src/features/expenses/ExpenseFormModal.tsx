import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatCurrency } from "../../shared/formatters";
import {
  Button,
  SelectField,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { paymentMethod } from "../../shared/ui/statusSymbols";
import BudgetHint from "../finance/BudgetHint";
import { newIdempotencyKey, query } from "../hr/hrShared";
import {
  EXPENSE_AMOUNT,
  EXPENSE_METHODS,
  categoryName,
  cents,
  expenseError,
  waitsForApproval,
  type Expense,
  type ExpenseMethod,
  type ExpenseOptions,
} from "./expensesShared";

// EXP-01: record one expense of the branch in view. The form says before sending whether it will be posted at once or
// wait for approval, and whether a cash expense has an open drawer to leave.

type Props = {
  isArabic: boolean;
  branchId: string;
  onClose: () => void;
  onSaved: (expense: Expense) => void;
  onOpenCash?: () => void;
};

type Draft = {
  categoryId: string;
  amount: string;
  method: ExpenseMethod;
  spentOn: string;
  payee: string;
  reference: string;
  note: string;
};

const day = (value: string, change: number) =>
  new Date(Date.parse(`${value}T00:00:00Z`) + change * 86_400_000)
    .toISOString()
    .slice(0, 10);

export default function ExpenseFormModal({
  isArabic,
  branchId,
  onClose,
  onSaved,
  onOpenCash,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [options, setOptions] = useState<ExpenseOptions | null>(null);
  const [draft, setDraft] = useState<Draft>({
    categoryId: "",
    amount: "",
    method: "CASH",
    spentOn: "",
    payee: "",
    reference: "",
    note: "",
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The same expense sent again after a lost answer keeps its key, so it is recorded once.
  const sent = useRef<{ body: string; key: string } | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<ExpenseOptions>(`/expenses/options${query({ branchId })}`)
      .then((loaded) => {
        if (!active) return;
        setOptions(loaded);
        setDraft((d) => ({ ...d, spentOn: d.spentOn || loaded.today }));
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            expenseError(
              reason,
              isArabic,
              p(
                "تعذر تحميل نموذج المصروف.",
                "Could not load the expense form.",
              ),
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, isArabic]);

  const change = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const amountOk =
    EXPENSE_AMOUNT.test(draft.amount.trim()) && cents(draft.amount) > 0;
  const needsReference =
    Boolean(options?.referenceRequired) && draft.method !== "CASH";
  const missing = {
    categoryId: draft.categoryId ? "" : p("اختر الفئة.", "Choose a category."),
    amount: amountOk
      ? ""
      : p(
          "اكتب المبلغ بالأرقام، مثل 1500 أو 1500.50.",
          "Enter the amount in digits, like 1500 or 1500.50.",
        ),
    spentOn: draft.spentOn ? "" : p("اختر التاريخ.", "Choose the date."),
    payee:
      options?.payeeRequired && !draft.payee.trim()
        ? p("اكتب لمن دُفع المبلغ.", "Write who was paid.")
        : "",
    reference:
      needsReference && !draft.reference.trim()
        ? p(
            "اكتب رقم مرجع التحويل أو المحفظة.",
            "Write the transfer or wallet reference.",
          )
        : "",
    note:
      options?.noteRequired && !draft.note.trim()
        ? p("اكتب ملاحظة.", "Write a note.")
        : "",
  };
  const waits =
    options !== null &&
    amountOk &&
    waitsForApproval(draft.amount.trim(), options);
  const noDrawer =
    options !== null &&
    draft.method === "CASH" &&
    !options.drawerOpen &&
    !waits;
  const complete = Object.values(missing).every((text) => text === "");

  async function save() {
    setChecked(true);
    if (!complete || noDrawer || saving) return;
    const body = {
      branchId,
      categoryId: draft.categoryId,
      amount: draft.amount.trim(),
      method: draft.method,
      spentOn: draft.spentOn,
      ...(draft.payee.trim() ? { payee: draft.payee.trim() } : {}),
      ...(draft.reference.trim() ? { reference: draft.reference.trim() } : {}),
      ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    };
    const text = JSON.stringify(body);
    if (sent.current?.body !== text)
      sent.current = { body: text, key: newIdempotencyKey() };
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiRequest<Expense>("/expenses", {
          method: "POST",
          body,
          headers: { "Idempotency-Key": sent.current.key },
        }),
      );
    } catch (reason) {
      setError(
        expenseError(
          reason,
          isArabic,
          p("تعذر تسجيل المصروف.", "Could not record the expense."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const money = (value: string) =>
    formatCurrency(
      value,
      options?.currency ?? "",
      isArabic ? "ar-EG" : "en-GB",
    );
  const shown = (key: keyof typeof missing) =>
    checked && missing[key] ? missing[key] : undefined;

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("مصروف جديد", "New expense")}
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
        {!options && !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
        )}
        {options && (
          <>
            <SelectField
              error={shown("categoryId")}
              label={p("الفئة", "Category")}
              name="categoryId"
              onChange={(event) => change("categoryId", event.target.value)}
              required
              value={draft.categoryId}
            >
              <option value="">{p("اختر الفئة", "Choose a category")}</option>
              {options.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {categoryName(category, isArabic)}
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
                onChange={(event) => change("amount", event.target.value)}
                required
                value={draft.amount}
              />
              <TextField
                error={shown("spentOn")}
                label={p("تاريخ الإيصال", "Receipt date")}
                max={options.today}
                min={day(options.today, -options.backdateDays)}
                name="spentOn"
                onChange={(event) => change("spentOn", event.target.value)}
                required
                type="date"
                value={draft.spentOn}
              />
            </div>
            <SelectField
              label={p("طريقة الدفع", "Paid by")}
              name="method"
              onChange={(event) =>
                change("method", event.target.value as ExpenseMethod)
              }
              required
              value={draft.method}
            >
              {EXPENSE_METHODS.map((method) => (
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
                onChange={(event) => change("reference", event.target.value)}
                required={needsReference}
                value={draft.reference}
              />
            )}
            <TextField
              error={shown("payee")}
              label={p("لمن دُفع", "Paid to")}
              maxLength={120}
              name="payee"
              onChange={(event) => change("payee", event.target.value)}
              required={options.payeeRequired}
              value={draft.payee}
            />
            <TextAreaField
              error={shown("note")}
              label={p("ملاحظة", "Note")}
              maxLength={500}
              name="note"
              onChange={(event) => change("note", event.target.value)}
              required={options.noteRequired}
              value={draft.note}
            />

            {draft.categoryId && (
              <BudgetHint
                amount={amountOk ? draft.amount.trim() : null}
                branchId={branchId}
                categoryId={draft.categoryId}
                isArabic={isArabic}
                spentOn={draft.spentOn}
              />
            )}
            {noDrawer ? (
              <InlineAlert
                action={
                  onOpenCash && (
                    <Button onClick={onOpenCash} size="sm" variant="secondary">
                      {p("فتح الصندوق", "Open the drawer")}
                    </Button>
                  )
                }
                message={p(
                  "المصروف النقدي يخرج من درج الفرع، ولا يوجد درج مفتوح الآن.",
                  "Cash leaves the branch's drawer, and no drawer is open now.",
                )}
              />
            ) : (
              amountOk && (
                <p className="text-sm text-text-secondary" role="status">
                  {waits
                    ? p(
                        `سينتظر الموافقة لأنه يزيد على حد الفرع (${money(options.approvalLimit)}).`,
                        `It will wait for approval because it is above the branch's limit (${money(options.approvalLimit)}).`,
                      )
                    : draft.method === "CASH"
                      ? p(
                          "سيُسجَّل فوراً ويخرج المبلغ من الدرج المفتوح.",
                          "It is posted now, and the cash leaves the open drawer.",
                        )
                      : p(
                          "سيُسجَّل فوراً في الحسابات.",
                          "It is posted to the accounts now.",
                        )}
                </p>
              )
            )}
            <div className="flex justify-end gap-2">
              <Button onClick={onClose} variant="secondary">
                {p("إلغاء", "Cancel")}
              </Button>
              <Button disabled={noDrawer} loading={saving} type="submit">
                {waits
                  ? p("إرسال للموافقة", "Send for approval")
                  : p("تسجيل المصروف", "Record expense")}
              </Button>
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}
