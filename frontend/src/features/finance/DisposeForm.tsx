import { useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  Button,
  SelectField,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { paymentMethod } from "../../shared/ui/statusSymbols";
import { notify } from "../../shared/ui/Toast";
import {
  INCOME_METHODS,
  accountingError,
  type IncomeMethod,
} from "../accounting/accountingShared";
import { newIdempotencyKey } from "../hr/hrShared";
import { cents, fromCents, money, readAmount } from "../targets/targetsShared";
import type { Asset, AssetOptions, DisposalKind } from "./assetsShared";

// FIN-PAGES-01: an asset leaves: sold for some money, or written off for none. The form says before it is sent what the club gains or
// loses by it.
type Props = {
  asset: Asset;
  options: AssetOptions;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
};

export default function DisposeForm({
  asset,
  options,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [draft, setDraft] = useState({
    kind: "SOLD" as DisposalKind,
    disposedOn: options.today,
    amount: "",
    method: "CASH" as IncomeMethod,
    payer: "",
    reference: "",
    reason: "",
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sent = useRef<{ body: string; key: string } | null>(null);
  const change = (next: Partial<typeof draft>) =>
    setDraft((d) => ({ ...d, ...next }));

  const sold = draft.kind === "SOLD";
  const amount = readAmount(draft.amount);
  const needsReference =
    sold && options.referenceRequired && draft.method !== "CASH";
  const noDrawer = sold && draft.method === "CASH" && !options.drawerOpen;
  const gain = cents(sold ? (amount ?? "0") : "0") - cents(asset.bookValue);
  const missing = {
    disposedOn:
      draft.disposedOn >= asset.acquiredOn && draft.disposedOn <= options.today
        ? ""
        : p(
            "اختر يوماً بين الشراء واليوم.",
            "Choose a day between buying it and today.",
          ),
    amount:
      !sold || amount
        ? ""
        : p(
            "اكتب المبلغ بالأرقام، مثل 1500 أو 1500.50.",
            "Enter the amount in digits, like 1500 or 1500.50.",
          ),
    reference:
      needsReference && !draft.reference.trim()
        ? p("اكتب رقم المرجع.", "Write the reference number.")
        : "",
    reason:
      draft.reason.trim().length >= 3
        ? ""
        : p("اكتب السبب.", "Write the reason."),
  };
  const complete = Object.values(missing).every((text) => text === "");
  const shown = (key: keyof typeof missing) =>
    checked && missing[key] ? missing[key] : undefined;

  async function save() {
    setChecked(true);
    if (!complete || noDrawer || saving) return;
    const body = {
      kind: draft.kind,
      disposedOn: draft.disposedOn,
      reason: draft.reason.trim(),
      ...(sold
        ? {
            amount,
            method: draft.method,
            ...(draft.payer.trim() ? { payer: draft.payer.trim() } : {}),
            ...(draft.method !== "CASH" && draft.reference.trim()
              ? { reference: draft.reference.trim() }
              : {}),
          }
        : {}),
    };
    const text = JSON.stringify(body);
    if (sent.current?.body !== text)
      sent.current = { body: text, key: newIdempotencyKey() };
    setSaving(true);
    setError(null);
    try {
      await apiRequest<Asset>(
        `/assets/${encodeURIComponent(asset.id)}/dispose`,
        {
          method: "POST",
          body,
          headers: { "Idempotency-Key": sent.current.key },
        },
      );
      notify(
        sold
          ? p("سُجّل بيع الأصل.", "Sale recorded.")
          : p("سُجّل استبعاد الأصل.", "Write-off recorded."),
        { tone: "success" },
      );
      onSaved();
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("لم تتم الخطوة.", "The step was not done."),
        ),
      );
      setSaving(false);
    }
  }

  const apart = money(fromCents(Math.abs(gain)), asset.currency, isArabic);
  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p(
        `بيع أو استبعاد: ${asset.name}`,
        `Sell or write off: ${asset.name}`,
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
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label={p("ما حدث له", "What happened to it")}
            name="kind"
            onChange={(event) =>
              change({ kind: event.target.value as DisposalKind })
            }
            value={draft.kind}
          >
            <option value="SOLD">{p("بِيع", "Sold")}</option>
            <option value="SCRAPPED">
              {p("استُبعد بلا ثمن (تلف أو فُقد)", "Written off (broken or lost)")}
            </option>
          </SelectField>
          <TextField
            error={shown("disposedOn")}
            label={p("التاريخ", "Date")}
            max={options.today}
            min={asset.acquiredOn}
            name="disposedOn"
            onChange={(event) => change({ disposedOn: event.target.value })}
            required
            type="date"
            value={draft.disposedOn}
          />
          {sold && (
            <>
              <TextField
                error={shown("amount")}
                inputMode="decimal"
                label={p(
                  `ثمن البيع (${asset.currency})`,
                  `Sold for (${asset.currency})`,
                )}
                name="amount"
                onChange={(event) => change({ amount: event.target.value })}
                required
                value={draft.amount}
              />
              <SelectField
                label={p("طريقة الدفع", "Paid by")}
                name="method"
                onChange={(event) =>
                  change({ method: event.target.value as IncomeMethod })
                }
                value={draft.method}
              >
                {INCOME_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {paymentMethod(method, isArabic).name}
                  </option>
                ))}
              </SelectField>
              <TextField
                label={p("المشتري", "Buyer")}
                maxLength={120}
                name="payer"
                onChange={(event) => change({ payer: event.target.value })}
                value={draft.payer}
              />
              {draft.method !== "CASH" && (
                <TextField
                  error={shown("reference")}
                  label={p("رقم المرجع", "Reference number")}
                  maxLength={80}
                  name="reference"
                  onChange={(event) =>
                    change({ reference: event.target.value })
                  }
                  required={needsReference}
                  value={draft.reference}
                />
              )}
            </>
          )}
        </div>
        <TextAreaField
          error={shown("reason")}
          label={p("السبب", "Reason")}
          maxLength={500}
          name="reason"
          onChange={(event) => change({ reason: event.target.value })}
          required
          value={draft.reason}
        />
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
          (!sold || amount) && (
            <p className="text-sm text-text-secondary" role="status">
              {p(
                `قيمته الآن في الدفاتر ${money(asset.bookValue, asset.currency, isArabic)}.`,
                `It stands in the books at ${money(asset.bookValue, asset.currency, isArabic)}.`,
              )}{" "}
              {gain === 0
                ? p("لا ربح ولا خسارة.", "No profit and no loss.")
                : gain > 0
                  ? p(`يُسجَّل ربح ${apart}.`, `A profit of ${apart} is recorded.`)
                  : p(
                      `تُسجَّل خسارة ${apart}.`,
                      `A loss of ${apart} is recorded.`,
                    )}
            </p>
          )
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button disabled={noDrawer} loading={saving} type="submit">
            {sold
              ? p("تسجيل البيع", "Record the sale")
              : p("تسجيل الاستبعاد", "Record the write-off")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
