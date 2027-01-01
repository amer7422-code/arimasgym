import { useEffect, useRef, useState } from "react";
import { formatTime } from "../../shared/formatters";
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
import {
  durationText,
  type PermitKind,
  type PlannedShift,
} from "../hr/hrShared";
import { send, stepKeys } from "../inventory/inventoryShared";
import {
  localeOf,
  PERMIT_KINDS,
  permitTimes,
  reasonMissing,
  requestError,
  say,
  shiftText,
  type MyShiftBranch,
  type Permit,
} from "./shiftRequestsShared";

// SHIFT-SWAP-01: a permit to arrive late, leave early or go out during one shift. One's own waits for a manager; one that
// a manager writes for somebody else (person) is approved at once.
type Props = {
  shift: PlannedShift;
  timeZone: string;
  /** The kinds the page's settings allow. */
  kinds: readonly PermitKind[];
  /** The branch's limits, when the permit is the reader's own. */
  limits?: MyShiftBranch;
  /** Whom it is for, when it is not the reader. */
  person?: string;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (permit: Permit) => void;
};

export default function PermitForm({
  shift,
  timeZone,
  kinds,
  limits,
  person,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [keyFor] = useState(stepKeys);
  const [kind, setKind] = useState<PermitKind>(kinds[0] ?? "LATE");
  const [clocks, setClocks] = useState({ from: "", to: "" });
  const [reason, setReason] = useState("");
  const [refused, setRefused] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (refused > 0)
      form.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
  }, [refused]);

  const times = permitTimes(kind, shift, clocks, timeZone);
  const wrong = "problem" in times;
  const longest = limits?.permitMaxMinutes ?? null;
  const tooLong = !wrong && longest !== null && times.minutes > longest;
  const noReason = reasonMissing(layout, reason);
  const [opens, closes] = [shift.startsAt, shift.endsAt].map((at) =>
    formatTime(at, localeOf(isArabic), timeZone),
  );
  const timeProblem =
    refused === 0
      ? undefined
      : wrong
        ? kind === "OUT"
          ? p(
              `اكتب وقت الخروج ثم وقت العودة، بعد ${opens} وقبل ${closes}.`,
              `Write when they leave and then when they are back, after ${opens} and before ${closes}.`,
            )
          : p(
              `اكتب وقتاً بعد ${opens} وقبل ${closes}.`,
              `Write a time after ${opens} and before ${closes}.`,
            )
        : tooLong
          ? p(
              `أطول إذن في هذا الفرع ${durationText(longest, true)}.`,
              `The longest permit at this branch is ${durationText(longest, false)}.`,
            )
          : undefined;
  const left =
    limits && limits.permitsPerMonth !== null
      ? Math.max(0, limits.permitsPerMonth - limits.permitsThisMonth)
      : null;

  async function save() {
    if (saving) return;
    if (wrong || tooLong || noReason) {
      setRefused((count) => count + 1);
      return;
    }
    setSaving(true);
    setError(null);
    const body = {
      shiftId: shift.id,
      kind,
      fromAt: times.fromAt ?? null,
      toAt: times.toAt ?? null,
      reason: reason.trim() || null,
    };
    try {
      onSaved(
        await send<Permit>("/hr/time-permits", body, keyFor("permit", body)),
      );
    } catch (failed) {
      setError(
        requestError(
          failed,
          isArabic,
          p("تعذر حفظ الإذن.", "Could not save the permit."),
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
      title={
        person
          ? p(`إذن: ${person}`, `Permit: ${person}`)
          : p("طلب إذن", "Ask for a permit")
      }
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        ref={form}
      >
        <p className="rounded-2xl bg-slate-50 p-3 text-sm font-bold">
          {shiftText(shift, timeZone, isArabic)}
        </p>
        {error && <InlineAlert message={error} />}
        <SelectField
          label={p("نوع الإذن", "Kind of permit")}
          name="kind"
          onChange={(e) => {
            setKind(e.target.value as PermitKind);
            setRefused(0);
          }}
          value={kind}
        >
          {kinds.map((one) => (
            <option key={one} value={one}>
              {say(PERMIT_KINDS[one], isArabic)}
            </option>
          ))}
        </SelectField>
        <div className="grid gap-4 sm:grid-cols-2">
          {kind !== "LATE" && (
            <TextField
              error={timeProblem}
              label={p("وقت الخروج", "Leaves at")}
              name="from"
              onChange={(e) =>
                setClocks((c) => ({ ...c, from: e.target.value }))
              }
              required
              type="time"
              value={clocks.from}
            />
          )}
          {kind !== "EARLY" && (
            <TextField
              error={kind === "LATE" ? timeProblem : undefined}
              label={
                kind === "LATE"
                  ? p("وقت الحضور", "Arrives at")
                  : p("وقت العودة", "Back at")
              }
              name="to"
              onChange={(e) => setClocks((c) => ({ ...c, to: e.target.value }))}
              required
              type="time"
              value={clocks.to}
            />
          )}
        </div>
        {!wrong && (
          <p className="text-sm text-slate-600" role="status">
            {p(
              `المدة: ${durationText(times.minutes, true)}`,
              `Length: ${durationText(times.minutes, false)}`,
            )}
          </p>
        )}
        {fieldShown(layout, "reason") && (
          <TextAreaField
            error={
              refused > 0 && noReason
                ? p("اكتب السبب.", "Write the reason.")
                : undefined
            }
            label={p("السبب", "Reason")}
            maxLength={300}
            name="reason"
            onChange={(e) => setReason(e.target.value)}
            required={fieldRequired(layout, "reason")}
            value={reason}
          />
        )}
        <p className="text-sm text-slate-500">
          {person
            ? p(
                "يُعتمد فوراً، ولا يُحسب وقته تأخيراً أو خروجاً مبكراً.",
                "It is approved at once, and its time is not counted as late or early leave.",
              )
            : p(
                "بعد موافقة المدير لا يُحسب وقته تأخيراً أو خروجاً مبكراً.",
                "Once a manager approves it, its time is not counted as late or early leave.",
              )}
          {left !== null &&
            p(` المتبقي لك هذا الشهر: ${left}.`, ` Left this month: ${left}.`)}
        </p>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {person
              ? p("حفظ الإذن", "Save the permit")
              : p("إرسال الطلب", "Send the request")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
