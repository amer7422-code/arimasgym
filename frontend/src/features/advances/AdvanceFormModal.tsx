import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  Button,
  SelectField,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { newIdempotencyKey, query } from "../hr/hrShared";
import { cents, money, monthText, readAmount } from "../targets/targetsShared";
import {
  advanceError,
  problemText,
  type Advance,
  type AdvancePerson,
  type AdvanceProblem,
  type AdvanceSettings,
} from "./advancesShared";

// ADV-01: one form for both ways in: an employee asks for themselves, or a holder of advance.record writes it for somebody.
// It says before sending how much can be taken and what happens next.

type Props = {
  isArabic: boolean;
  rules: Pick<
    AdvanceSettings,
    | "currency"
    | "fromDay"
    | "untilDay"
    | "maxPerMonth"
    | "maxPercent"
    | "reasonRequired"
  >;
  /** YYYY-MM, the month whose salary it is taken from. */
  month: string;
  /** For oneself: what is left. For somebody else: the branch, whose people are listed. */
  target: { own: true; available: string } | { own: false; branchId: string };
  /** What is recorded for somebody else is approved at once. */
  approves?: boolean;
  onClose: () => void;
  onSaved: (advance: Advance) => void;
};

export default function AdvanceFormModal({
  isArabic,
  rules,
  month,
  target,
  approves = false,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const branchId = target.own ? null : target.branchId;
  const [people, setPeople] = useState<AdvancePerson[] | null>(null);
  const [employeeProfileId, setEmployeeProfileId] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The same request sent again after a lost answer keeps its key, so it is written once.
  const sent = useRef<{ body: string; key: string } | null>(null);

  useEffect(() => {
    if (!branchId) return;
    let active = true;
    apiRequest<AdvancePerson[]>(`/advances/people${query({ branchId })}`)
      .then((loaded) => {
        if (active) setPeople(loaded);
      })
      .catch((failure: unknown) => {
        if (active)
          setError(
            advanceError(
              failure,
              isArabic,
              isArabic
                ? "تعذر تحميل الموظفين."
                : "Could not load the employees.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, isArabic]);

  const person = people?.find(
    (one) => one.employeeProfileId === employeeProfileId,
  );
  const problem: AdvanceProblem | null = person?.problem ?? null;
  const available = target.own ? target.available : (person?.available ?? null);
  const read = readAmount(amount);
  const tooMuch =
    read !== null && available !== null && cents(read) > cents(available);
  const missing = {
    person:
      target.own || employeeProfileId
        ? ""
        : p("اختر الموظف.", "Choose the employee."),
    amount:
      read === null
        ? p(
            "اكتب المبلغ بالأرقام، مثل 1,500 أو 1500.50.",
            "Enter the amount in digits, like 1,500 or 1500.50.",
          )
        : tooMuch && available !== null
          ? p(
              `المتاح هذا الشهر ${money(available, rules.currency, true)}.`,
              `This month allows ${money(available, rules.currency, false)}.`,
            )
          : "",
    reason:
      rules.reasonRequired && !reason.trim()
        ? p("اكتب السبب.", "Write the reason.")
        : "",
  };
  const complete = Object.values(missing).every((text) => text === "");
  const shown = (key: keyof typeof missing) =>
    checked && missing[key] ? missing[key] : undefined;

  async function save() {
    setChecked(true);
    if (!complete || problem || saving || read === null) return;
    const body = {
      ...(branchId ? { branchId, employeeProfileId } : {}),
      amount: read,
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    };
    const text = JSON.stringify(body);
    if (sent.current?.body !== text)
      sent.current = { body: text, key: newIdempotencyKey() };
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiRequest<Advance>(branchId ? "/advances" : "/advances/me", {
          method: "POST",
          body,
          headers: { "Idempotency-Key": sent.current.key },
        }),
      );
    } catch (failure) {
      setError(
        advanceError(
          failure,
          isArabic,
          p("تعذر إرسال السلفة.", "Could not send the advance."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const salary = monthText(month, isArabic);
  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={
        target.own
          ? p("طلب سلفة", "Ask for an advance")
          : p("تسجيل سلفة", "Record an advance")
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
        {error && <InlineAlert message={error} />}
        {!target.own && !people && !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
        )}
        {!target.own && people && (
          <SelectField
            error={shown("person")}
            helpText={
              people.length === 0
                ? p(
                    "لا يوجد موظف له راتب شهري معتمد في هذا الفرع.",
                    "Nobody at this branch has an approved monthly salary.",
                  )
                : undefined
            }
            label={p("الموظف", "Employee")}
            name="employeeProfileId"
            onChange={(event) => setEmployeeProfileId(event.target.value)}
            required
            value={employeeProfileId}
          >
            <option value="">{p("اختر الموظف", "Choose the employee")}</option>
            {people.map((one) => (
              <option key={one.employeeProfileId} value={one.employeeProfileId}>
                {one.name}
              </option>
            ))}
          </SelectField>
        )}
        {problem && (
          <InlineAlert message={problemText(problem, rules, isArabic)} />
        )}
        {(target.own || people) && (
          <>
            <TextField
              error={shown("amount")}
              helpText={
                available === null
                  ? p(
                      `حد الشهر ${rules.maxPercent}% من الراتب.`,
                      `The month's limit is ${rules.maxPercent}% of the salary.`,
                    )
                  : p(
                      `المتاح هذا الشهر ${money(available, rules.currency, true)}.`,
                      `This month allows ${money(available, rules.currency, false)}.`,
                    )
              }
              inputMode="decimal"
              label={p(
                `المبلغ (${rules.currency})`,
                `Amount (${rules.currency})`,
              )}
              name="amount"
              onChange={(event) => setAmount(event.target.value)}
              required
              value={amount}
            />
            <TextAreaField
              error={shown("reason")}
              label={p("السبب", "Reason")}
              maxLength={500}
              name="reason"
              onChange={(event) => setReason(event.target.value)}
              required={rules.reasonRequired}
              value={reason}
            />
            <p className="text-sm text-text-secondary" role="status">
              {!target.own && approves
                ? p(
                    `تُعتمد فوراً وتنتظر الصرف، ثم تُخصم كاملة من راتب ${salary}.`,
                    `It is approved now and waits to be paid, then is taken whole from the salary of ${salary}.`,
                  )
                : p(
                    `تنتظر الموافقة ثم الصرف، وتُخصم كاملة من راتب ${salary}.`,
                    `It waits for approval and payment, then is taken whole from the salary of ${salary}.`,
                  )}
            </p>
            <div className="flex justify-end gap-2">
              <Button onClick={onClose} variant="secondary">
                {p("إلغاء", "Cancel")}
              </Button>
              <Button
                disabled={problem !== null}
                loading={saving}
                type="submit"
              >
                {target.own
                  ? p("إرسال الطلب", "Send the request")
                  : p("تسجيل السلفة", "Record the advance")}
              </Button>
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}
