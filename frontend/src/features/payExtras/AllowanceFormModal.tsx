import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { Button, SelectField, TextField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { newIdempotencyKey, query } from "../hr/hrShared";
import { readAmount } from "../targets/targetsShared";
import {
  monthsText,
  payExtraError,
  type Allowance,
  type AllowancePerson,
} from "./payExtrasShared";

// PAY-EXTRAS-01: writing a fixed monthly allowance for somebody. It says before sending from when it is paid, and that
// somebody else approves it.

type Props = {
  isArabic: boolean;
  branchId: string;
  currency: string;
  /** YYYY-MM, the running month: the earliest one. */
  month: string;
  onClose: () => void;
  onSaved: () => void;
};

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export default function AllowanceFormModal({
  isArabic,
  branchId,
  currency,
  month,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [people, setPeople] = useState<AllowancePerson[] | null>(null);
  const [employeeProfileId, setEmployeeProfileId] = useState("");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [startsMonth, setStartsMonth] = useState(month);
  const [endsMonth, setEndsMonth] = useState("");
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The same allowance sent again after a lost answer keeps its key, so it is written once.
  const sent = useRef<{ body: string; key: string } | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<AllowancePerson[]>(`/allowances/people${query({ branchId })}`)
      .then((loaded) => {
        if (active) setPeople(loaded);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            payExtraError(
              reason,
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

  const read = readAmount(amount);
  const missing = {
    person: employeeProfileId ? "" : p("اختر الموظف.", "Choose the employee."),
    name:
      name.trim().length < 2 ? p("اكتب اسم البدل.", "Name the allowance.") : "",
    amount:
      read === null
        ? p(
            "اكتب المبلغ بالأرقام، مثل 1,500 أو 1500.50.",
            "Enter the amount in digits, like 1,500 or 1500.50.",
          )
        : "",
    starts:
      !MONTH.test(startsMonth) || startsMonth < month
        ? p(
            "يبدأ البدل من هذا الشهر أو بعده.",
            "An allowance starts this month or later.",
          )
        : "",
    ends:
      endsMonth && (!MONTH.test(endsMonth) || endsMonth < startsMonth)
        ? p(
            "آخر شهر يأتي بعد شهر البداية أو يكون هو نفسه.",
            "The last month comes after the first, or is the same.",
          )
        : "",
  };
  const complete = Object.values(missing).every((text) => text === "");
  const shown = (key: keyof typeof missing) =>
    checked && missing[key] ? missing[key] : undefined;

  async function save() {
    setChecked(true);
    if (!complete || saving || read === null) return;
    const body = {
      branchId,
      employeeProfileId,
      name: name.trim(),
      amount: read,
      startsMonth,
      ...(endsMonth ? { endsMonth } : {}),
    };
    const text = JSON.stringify(body);
    if (sent.current?.body !== text)
      sent.current = { body: text, key: newIdempotencyKey() };
    setSaving(true);
    setError(null);
    try {
      await apiRequest<Allowance>("/allowances", {
        method: "POST",
        body,
        headers: { "Idempotency-Key": sent.current.key },
      });
      onSaved();
    } catch (reason) {
      setError(
        payExtraError(
          reason,
          isArabic,
          p("تعذر إرسال البدل.", "Could not send the allowance."),
        ),
      );
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("بدل ثابت جديد", "New fixed allowance")}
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
        {!people && !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
        )}
        {people && (
          <>
            <SelectField
              error={shown("person")}
              helpText={
                people.length === 0
                  ? p(
                      "لا يوجد موظف غيرك له راتب شهري معتمد في هذا الفرع.",
                      "Nobody else at this branch has an approved monthly salary.",
                    )
                  : undefined
              }
              label={p("الموظف", "Employee")}
              name="employeeProfileId"
              onChange={(event) => setEmployeeProfileId(event.target.value)}
              required
              value={employeeProfileId}
            >
              <option value="">
                {p("اختر الموظف", "Choose the employee")}
              </option>
              {people.map((one) => (
                <option
                  key={one.employeeProfileId}
                  value={one.employeeProfileId}
                >
                  {one.name}
                </option>
              ))}
            </SelectField>
            <TextField
              error={shown("name")}
              helpText={p(
                "يظهر بهذا الاسم في كشف الراتب.",
                "It shows under this name on the payslip.",
              )}
              label={p("اسم البدل", "Name")}
              maxLength={80}
              name="name"
              onChange={(event) => setName(event.target.value)}
              placeholder={p("بدل مواصلات", "Transport allowance")}
              required
              value={name}
            />
            <TextField
              error={shown("amount")}
              inputMode="decimal"
              label={p(
                `المبلغ كل شهر (${currency})`,
                `Amount each month (${currency})`,
              )}
              name="amount"
              onChange={(event) => setAmount(event.target.value)}
              required
              value={amount}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                error={shown("starts")}
                label={p("أول شهر", "First month")}
                min={month}
                name="startsMonth"
                onChange={(event) => setStartsMonth(event.target.value)}
                required
                type="month"
                value={startsMonth}
              />
              <TextField
                error={shown("ends")}
                helpText={p(
                  "اتركه فارغاً ليستمر حتى توقفه.",
                  "Leave it empty to go on until you stop it.",
                )}
                label={p("آخر شهر (اختياري)", "Last month (optional)")}
                min={startsMonth}
                name="endsMonth"
                onChange={(event) => setEndsMonth(event.target.value)}
                type="month"
                value={endsMonth}
              />
            </div>
            <p className="text-sm text-text-secondary" role="status">
              {missing.starts === "" && missing.ends === ""
                ? p(
                    `يدخل كشف الراتب ${monthsText({ startsMonth, endsMonth: endsMonth || null }, true)} بعد أن يوافق عليه شخص غيرك.`,
                    `${monthsText({ startsMonth, endsMonth: endsMonth || null }, false)} it is on the payslip, once somebody other than you approves it.`,
                  )
                : p(
                    "يوافق عليه شخص غيرك قبل أن يُصرف.",
                    "Somebody other than you approves it before it is paid.",
                  )}
            </p>
            <div className="flex justify-end gap-2">
              <Button onClick={onClose} variant="secondary">
                {p("إلغاء", "Cancel")}
              </Button>
              <Button loading={saving} type="submit">
                {p("إرسال للموافقة", "Send for approval")}
              </Button>
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}
