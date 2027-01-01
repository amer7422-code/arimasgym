import { useRef, useState } from "react";
import { apiRequest } from "../../api/client";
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
import { money, monthText } from "../targets/targetsShared";
import {
  ADVANCE_METHODS,
  advanceError,
  type Advance,
  type AdvanceMethod,
  type AdvanceOptions,
} from "./advancesShared";

// ADV-01: the two steps that move money: paying an approved advance, and writing that the employee gave it back.

type Props = {
  isArabic: boolean;
  step: "pay" | "return";
  advance: Advance;
  options: Pick<AdvanceOptions, "drawerOpen" | "referenceRequired">;
  onClose: () => void;
  onSaved: () => void;
  onOpenCash?: () => void;
};

export default function AdvanceMoneyModal({
  isArabic,
  step,
  advance,
  options,
  onClose,
  onSaved,
  onOpenCash,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const pays = step === "pay";
  const [method, setMethod] = useState<AdvanceMethod>("CASH");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sent = useRef<{ body: string; key: string } | null>(null);

  const noDrawer = method === "CASH" && !options.drawerOpen;
  const needsReference = pays && options.referenceRequired && method !== "CASH";
  const referenceError =
    needsReference && !reference.trim()
      ? p(
          "اكتب رقم مرجع التحويل أو المحفظة.",
          "Write the transfer or wallet reference.",
        )
      : "";
  const reasonError =
    !pays && reason.trim().length < 3
      ? p(
          "اكتب السبب في ثلاثة أحرف على الأقل.",
          "Write a reason of at least three letters.",
        )
      : "";

  async function save() {
    setChecked(true);
    if (noDrawer || referenceError || reasonError || saving) return;
    const body = pays
      ? {
          method,
          ...(method !== "CASH" && reference.trim()
            ? { reference: reference.trim() }
            : {}),
        }
      : { method, reason: reason.trim() };
    const text = JSON.stringify(body);
    if (sent.current?.body !== text)
      sent.current = { body: text, key: newIdempotencyKey() };
    setSaving(true);
    setError(null);
    try {
      await apiRequest<Advance>(
        `/advances/${encodeURIComponent(advance.id)}/${step}`,
        {
          method: "POST",
          body,
          headers: { "Idempotency-Key": sent.current.key },
        },
      );
      onSaved();
    } catch (failure) {
      setError(
        advanceError(
          failure,
          isArabic,
          p("تعذر حفظ العملية.", "Could not save this."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const month = monthText(advance.month, isArabic);
  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={
        pays
          ? p("صرف السلفة", "Pay the advance")
          : p("الموظف أعاد السلفة", "The employee gave it back")
      }
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div>
          <p className="text-sm text-slate-500">{advance.employee.name}</p>
          <p className="text-2xl font-black tabular-nums">
            {money(advance.amount, advance.currency, isArabic)}
          </p>
        </div>
        {error && <InlineAlert message={error} />}
        <SelectField
          label={pays ? p("تُصرف", "Paid by") : p("أُعيدت", "Given back by")}
          name="method"
          onChange={(event) => setMethod(event.target.value as AdvanceMethod)}
          required
          value={method}
        >
          {ADVANCE_METHODS.map((one) => (
            <option key={one} value={one}>
              {paymentMethod(one, isArabic).name}
            </option>
          ))}
        </SelectField>
        {pays && method !== "CASH" && (
          <TextField
            error={checked && referenceError ? referenceError : undefined}
            label={p("رقم المرجع", "Reference number")}
            maxLength={80}
            name="reference"
            onChange={(event) => setReference(event.target.value)}
            required={needsReference}
            value={reference}
          />
        )}
        {!pays && (
          <TextAreaField
            error={checked && reasonError ? reasonError : undefined}
            label={p("السبب", "Reason")}
            maxLength={500}
            name="reason"
            onChange={(event) => setReason(event.target.value)}
            required
            value={reason}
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
              "النقد يمر من درج الفرع، ولا يوجد درج مفتوح الآن.",
              "Cash goes through the branch's drawer, and no drawer is open now.",
            )}
          />
        ) : (
          <p className="text-sm text-text-secondary" role="status">
            {pays
              ? p(
                  `تُسجَّل مبلغاً على الموظف، وتُخصم من راتب ${month}.`,
                  `It is written as money the employee owes, and taken from the salary of ${month}.`,
                )
              : p(
                  "لا يبقى على الموظف شيء، ولا تُخصم من راتبه.",
                  "The employee owes nothing, and nothing is taken from the salary.",
                )}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button disabled={noDrawer} loading={saving} type="submit">
            {pays
              ? p("صرف السلفة", "Pay the advance")
              : p("تسجيل الإعادة", "Record it")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
