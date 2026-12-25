import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatCurrency, formatDate } from "../../shared/formatters";
import { askText } from "../../shared/ui/ConfirmDialog";
import {
  Button,
  SelectField,
  StatusBadge,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { PaymentMethodMark } from "../../shared/ui/Shapes";
import { paymentMethod } from "../../shared/ui/statusSymbols";
import { notify } from "../../shared/ui/Toast";
import {
  EXPENSE_METHODS,
  STATUS_WORDS,
  waitsForApproval,
  type ExpenseMethod,
  type ExpenseOptions,
} from "../expenses/expensesShared";
import { query } from "../hr/hrShared";
import {
  MONEY,
  inventoryError,
  purchaseState,
  send,
  stepKeys,
  unitText,
  type Purchase,
} from "./inventoryShared";

// INV-01: one purchase: what came in, what is paid and what is left. A payment is an expense of the branch, so it says
// beforehand whether it waits for approval and whether the cash drawer is open, as the expense form does.

type Props = {
  isArabic: boolean;
  id: string;
  /** Settings may hide paying from here; the expenses page still records other expenses. */
  canPay: boolean;
  onClose: () => void;
  onChanged: () => void;
};

export default function PurchaseModal({
  isArabic,
  id,
  canPay,
  onClose,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [options, setOptions] = useState<ExpenseOptions | null>(null);
  const [paying, setPaying] = useState(false);
  const [draft, setDraft] = useState({
    amount: "",
    method: "CASH" as ExpenseMethod,
    spentOn: "",
    reference: "",
  });
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyFor = useRef(stepKeys());

  const load = useCallback(async () => {
    try {
      setPurchase(
        await apiRequest<Purchase>(`/purchases/${encodeURIComponent(id)}`),
      );
      setError(null);
    } catch (reason) {
      setError(
        inventoryError(
          reason,
          isArabic,
          p("تعذر تحميل الشراء.", "Could not load the purchase."),
        ),
      );
    }
  }, [id, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  const money = (value: string) =>
    formatCurrency(value, purchase?.currency ?? "", locale);
  const day = (value: string) =>
    formatDate(`${value}T00:00:00Z`, locale, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    });

  async function startPaying(row: Purchase) {
    setBusy(true);
    try {
      const loaded = await apiRequest<ExpenseOptions>(
        `/expenses/options${query({ branchId: row.branchId })}`,
      );
      setOptions(loaded);
      setDraft({
        amount: row.owed,
        method: "CASH",
        spentOn: loaded.today,
        reference: "",
      });
      setPaying(true);
    } catch (reason) {
      notify(
        inventoryError(
          reason,
          isArabic,
          p("تعذر فتح الدفع.", "Could not open the payment."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusy(false);
    }
  }

  const amountOk =
    MONEY.test(draft.amount.trim()) &&
    Number(draft.amount) > 0 &&
    Number(draft.amount) <= Number(purchase?.owed ?? 0);
  const needsReference =
    draft.method !== "CASH" && Boolean(options?.referenceRequired);
  const referenceOk = !needsReference || draft.reference.trim() !== "";
  const waits =
    options !== null &&
    amountOk &&
    waitsForApproval(draft.amount.trim(), options);
  const noDrawer =
    options !== null &&
    draft.method === "CASH" &&
    !options.drawerOpen &&
    !waits;

  async function step(path: "payments" | "cancel", body: object, done: string) {
    setBusy(true);
    try {
      setPurchase(
        await send<Purchase>(
          `/purchases/${encodeURIComponent(id)}/${path}`,
          body,
          keyFor.current(path, body),
        ),
      );
      // The next payment of the same amount is another payment, not this one again.
      keyFor.current = stepKeys();
      setPaying(false);
      setChecked(false);
      notify(done, { tone: "success" });
      onChanged();
    } catch (reason) {
      notify(
        inventoryError(
          reason,
          isArabic,
          p("تعذر تنفيذ العملية.", "Could not do that."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    setChecked(true);
    if (!amountOk || !referenceOk || !draft.spentOn || noDrawer || busy) return;
    await step(
      "payments",
      {
        amount: draft.amount.trim(),
        method: draft.method,
        spentOn: draft.spentOn,
        ...(draft.reference.trim()
          ? { reference: draft.reference.trim() }
          : {}),
      },
      waits
        ? p(
            "أُرسل الدفع للموافقة، ويظهر في المصروفات.",
            "The payment was sent for approval and shows in the expenses.",
          )
        : p(
            "سُجّل الدفع، ويظهر في المصروفات.",
            "Payment recorded. It shows in the expenses.",
          ),
    );
  }

  async function cancel() {
    const reason = await askText({
      title: p(
        `إلغاء الشراء ${purchase?.purchaseNo ?? ""}؟`,
        `Cancel purchase ${purchase?.purchaseNo ?? ""}?`,
      ),
      message: p(
        "تخرج بضاعته من المخزون، ويبقى الشراء في القائمة ملغى.",
        "Its goods leave the stock. The purchase stays on the list as cancelled.",
      ),
      label: p("السبب", "Reason"),
      required: true,
      maxLength: 500,
      tone: "danger",
      confirmLabel: p("إلغاء الشراء", "Cancel the purchase"),
    });
    if (reason === null) return;
    if (reason.trim().length < 3) {
      notify(
        p(
          "اكتب السبب في ثلاثة أحرف على الأقل.",
          "Write a reason of at least three letters.",
        ),
        { tone: "error" },
      );
      return;
    }
    await step(
      "cancel",
      { reason: reason.trim() },
      p("أُلغي الشراء.", "Purchase cancelled."),
    );
  }

  const state = purchase && purchaseState(purchase);

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={
        purchase
          ? p(
              `الشراء ${purchase.purchaseNo}`,
              `Purchase ${purchase.purchaseNo}`,
            )
          : p("الشراء", "Purchase")
      }
      wide
    >
      <div className="space-y-5">
        {error && <InlineAlert message={error} />}
        {!purchase && !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
        )}
        {purchase && state && (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-0.5 text-sm">
                <p className="text-base font-bold text-slate-900">
                  {purchase.supplier?.name ?? p("بلا مورد", "No supplier")}
                </p>
                <p className="text-slate-500">
                  {day(purchase.purchasedOn)}
                  {purchase.supplierInvoiceNo &&
                    p(
                      ` · فاتورة ${purchase.supplierInvoiceNo}`,
                      ` · invoice ${purchase.supplierInvoiceNo}`,
                    )}
                </p>
                <p className="text-slate-500">
                  {p("سجّله ", "Recorded by ")}
                  {purchase.recordedBy.name ?? p("غير معروف", "unknown")}
                </p>
                {purchase.note && <p>{purchase.note}</p>}
                {purchase.cancelReason && (
                  <p className="text-rose-700">{purchase.cancelReason}</p>
                )}
              </div>
              <StatusBadge tone={state.tone}>
                {isArabic ? state.ar : state.en}
              </StatusBadge>
            </div>

            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {purchase.lines.map((line) => (
                <li
                  className="flex flex-wrap justify-between gap-2 px-3 py-2 text-sm"
                  key={line.productId}
                >
                  <span>
                    <b>{line.productName}</b>
                    <span className="block text-xs text-slate-500">
                      {line.quantity} {unitText(line.unit, isArabic)} ×{" "}
                      {money(line.unitCost)}
                    </span>
                  </span>
                  <span className="font-bold tabular-nums">
                    {money(line.lineTotal)}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              {(
                [
                  [p("المجموع", "Total"), purchase.total],
                  [p("المدفوع", "Paid"), purchase.paid],
                  [p("ينتظر الموافقة", "Waiting"), purchase.waiting],
                  [
                    p("الباقي", "Left to pay"),
                    purchase.status === "CANCELLED" ? "0" : purchase.owed,
                  ],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-slate-500">{label}</dt>
                  <dd className="font-bold tabular-nums">{money(value)}</dd>
                </div>
              ))}
            </dl>

            {purchase.payments.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-extrabold">
                  {p("الدفعات", "Payments")}
                </h3>
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {purchase.payments.map((payment) => (
                    <li
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                      key={payment.id}
                    >
                      <span>
                        <b className="tabular-nums">{money(payment.amount)}</b>
                        <span className="block text-xs text-slate-500">
                          {day(payment.spentOn)} ·{" "}
                          <PaymentMethodMark
                            isArabic={isArabic}
                            method={payment.method}
                          />{" "}
                          <span dir="ltr">{payment.expenseNo}</span>
                        </span>
                      </span>
                      <StatusBadge
                        status={payment.status}
                        tone={STATUS_WORDS[payment.status].tone}
                      >
                        {isArabic
                          ? STATUS_WORDS[payment.status].ar
                          : STATUS_WORDS[payment.status].en}
                      </StatusBadge>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {paying && options ? (
              <form
                className="space-y-4 rounded-xl border border-slate-200 p-4"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  void pay();
                }}
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    error={
                      checked && !amountOk
                        ? p(
                            `اكتب مبلغاً لا يزيد على ${money(purchase.owed)}.`,
                            `Enter an amount up to ${money(purchase.owed)}.`,
                          )
                        : undefined
                    }
                    inputMode="decimal"
                    label={p(
                      `المبلغ (${purchase.currency})`,
                      `Amount (${purchase.currency})`,
                    )}
                    name="amount"
                    onChange={(event) =>
                      setDraft((d) => ({ ...d, amount: event.target.value }))
                    }
                    required
                    value={draft.amount}
                  />
                  <TextField
                    label={p("تاريخ الدفع", "Payment date")}
                    max={options.today}
                    name="spentOn"
                    onChange={(event) =>
                      setDraft((d) => ({ ...d, spentOn: event.target.value }))
                    }
                    required
                    type="date"
                    value={draft.spentOn}
                  />
                  <SelectField
                    label={p("طريقة الدفع", "Paid by")}
                    name="method"
                    onChange={(event) =>
                      setDraft((d) => ({
                        ...d,
                        method: event.target.value as ExpenseMethod,
                      }))
                    }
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
                      error={
                        checked && !referenceOk
                          ? p(
                              "اكتب رقم مرجع التحويل أو المحفظة.",
                              "Write the transfer or wallet reference.",
                            )
                          : undefined
                      }
                      label={p("رقم المرجع", "Reference number")}
                      maxLength={80}
                      name="reference"
                      onChange={(event) =>
                        setDraft((d) => ({
                          ...d,
                          reference: event.target.value,
                        }))
                      }
                      required={needsReference}
                      value={draft.reference}
                    />
                  )}
                </div>
                {noDrawer ? (
                  <InlineAlert
                    message={p(
                      "الدفع النقدي يخرج من درج الفرع، ولا يوجد درج مفتوح الآن.",
                      "Cash leaves the branch's drawer, and no drawer is open now.",
                    )}
                  />
                ) : (
                  <p className="text-sm text-slate-600" role="status">
                    {waits
                      ? p(
                          "سينتظر الموافقة لأنه يزيد على حد مصروفات الفرع.",
                          "It waits for approval because it is above the branch's expense limit.",
                        )
                      : p(
                          "يُسجَّل مصروفاً في الحسابات فوراً.",
                          "It is posted as an expense now.",
                        )}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <Button onClick={() => setPaying(false)} variant="secondary">
                    {p("رجوع", "Back")}
                  </Button>
                  <Button disabled={noDrawer} loading={busy} type="submit">
                    {waits
                      ? p("إرسال للموافقة", "Send for approval")
                      : p("تسجيل الدفع", "Record the payment")}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap justify-end gap-2">
                {purchase.actions.cancel && (
                  <Button
                    disabled={busy}
                    onClick={() => void cancel()}
                    variant="tertiary"
                  >
                    {p("إلغاء الشراء", "Cancel the purchase")}
                  </Button>
                )}
                {canPay && purchase.actions.pay && (
                  <Button
                    loading={busy}
                    onClick={() => void startPaying(purchase)}
                  >
                    {p("دفع للمورد", "Pay the supplier")}
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
