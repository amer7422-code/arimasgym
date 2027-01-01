import { useState } from "react";
import { apiRequest } from "../../api/client";
import { Button, TextAreaField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { Stepper } from "../../shared/ui/Stepper";
import { durationText } from "../hr/hrShared";
import {
  clockText,
  dayNightText,
  payExtraError,
  workDay,
  type Overtime,
} from "./payExtrasShared";

// PAY-EXTRAS-01: approving one day's overtime: all of it, or a shorter part from the end of the shift on. Nobody types more
// than the attendance counted.

type Props = {
  isArabic: boolean;
  day: Overtime;
  onClose: () => void;
  onSaved: (minutes: number) => void;
};

export default function ApproveOvertimeModal({
  isArabic,
  day,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [hours, setHours] = useState(Math.floor(day.minutes / 60));
  const [rest, setRest] = useState(day.minutes % 60);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const minutes = hours * 60 + rest;
  const counted = durationText(day.minutes, isArabic);
  const wrong =
    minutes < 1
      ? p(
          "اختر مدة أكبر من صفر، أو ارفض اليوم.",
          "Choose more than zero, or reject the day.",
        )
      : minutes > day.minutes
        ? p(
            `سجّل الحضور ${counted} فقط.`,
            `The attendance counted ${counted} only.`,
          )
        : null;
  const whole = (value: string, most: number) =>
    Math.min(most, Math.max(0, Math.trunc(Number(value) || 0)));

  async function save() {
    if (wrong || saving || !day.shiftId) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest<Overtime>(
        `/overtime/shifts/${encodeURIComponent(day.shiftId)}/approve`,
        {
          method: "POST",
          body: {
            ...(minutes < day.minutes ? { minutes } : {}),
            ...(note.trim() ? { note: note.trim() } : {}),
          },
        },
      );
      onSaved(minutes);
    } catch (reason) {
      setError(
        payExtraError(
          reason,
          isArabic,
          p("تعذرت الموافقة.", "Could not approve it."),
        ),
      );
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p(
        `إضافي ${day.employee.name}`,
        `Overtime of ${day.employee.name}`,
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
        <div className="space-y-1">
          <p className="font-bold">{workDay(day.workDate, isArabic)}</p>
          <p className="text-sm text-text-secondary">
            {p(
              `سجّل الحضور ${counted} بعد وردية ${day.shiftName}، ${clockText(day, true)}.`,
              `The attendance counted ${counted} after the shift ${day.shiftName}, ${clockText(day, false)}.`,
            )}
          </p>
          <p className="text-sm text-text-secondary">
            {dayNightText(day, isArabic)}
          </p>
        </div>
        <fieldset className="grid grid-cols-2 gap-4">
          <legend className="mb-2 text-sm font-bold">
            {p("المدة التي توافق عليها", "How much you approve")}
          </legend>
          <label className="block text-sm">
            <span className="mb-1 block">{p("ساعات", "Hours")}</span>
            <Stepper>
              <input
                aria-invalid={wrong ? true : undefined}
                className="form-control tabular-nums"
                max={Math.floor(day.minutes / 60)}
                min={0}
                name="hours"
                onChange={(event) => setHours(whole(event.target.value, 24))}
                type="number"
                value={hours}
              />
            </Stepper>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block">{p("دقائق", "Minutes")}</span>
            <Stepper>
              <input
                aria-invalid={wrong ? true : undefined}
                className="form-control tabular-nums"
                max={59}
                min={0}
                name="minutes"
                onChange={(event) => setRest(whole(event.target.value, 59))}
                type="number"
                value={rest}
              />
            </Stepper>
          </label>
        </fieldset>
        {wrong ? (
          <p className="text-sm text-rose-700" role="alert">
            {wrong}
          </p>
        ) : (
          minutes < day.minutes && (
            <p className="text-sm text-text-secondary" role="status">
              {p(
                "تُحسب من نهاية الوردية، ولا يُصرف الباقي.",
                "Counted from the end of the shift. The rest is not paid.",
              )}
            </p>
          )
        )}
        <TextAreaField
          label={p(
            "ملاحظة للموظف (اختيارية)",
            "Note to the employee (optional)",
          )}
          maxLength={500}
          name="note"
          onChange={(event) => setNote(event.target.value)}
          value={note}
        />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button disabled={wrong !== null} loading={saving} type="submit">
            {p(
              `الموافقة على ${durationText(minutes, true)}`,
              `Approve ${durationText(minutes, false)}`,
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
