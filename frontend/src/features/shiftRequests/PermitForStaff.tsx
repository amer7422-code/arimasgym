import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import type { ScreenLayout } from "../../shared/screenLayout/screenLayouts";
import { Button, SelectField, TextField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import {
  addDaysIso,
  errorText,
  isoDay,
  query,
  type ShiftPlan,
} from "../hr/hrShared";
import PermitForm from "./PermitForm";
import { formatTime } from "../../shared/formatters";
import { localeOf, shiftText, type Permit } from "./shiftRequestsShared";

// SHIFT-SWAP-01: a manager writes a permit for a staff member: the day, then whose shift, then the times. It reads the
// branch's plan, so it shows only to whoever sees the planner.
type Props = {
  branchId: string;
  /** The reader's own account: their own permit is asked for in their own list. */
  userId: string | null;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (permit: Permit) => void;
};

export default function PermitForStaff({
  branchId,
  userId,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const today = isoDay(new Date());
  const [day, setDay] = useState(today);
  const [plan, setPlan] = useState<ShiftPlan | null>(null);
  const [shiftId, setShiftId] = useState("");
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!day) return;
    let active = true;
    setPlan(null);
    setShiftId("");
    setError(null);
    apiRequest<ShiftPlan>(
      `/hr/shifts${query({ branchId, from: day, to: day })}`,
    )
      .then((answer) => {
        if (active) setPlan(answer);
      })
      .catch((failed: unknown) => {
        if (active)
          setError(
            errorText(
              failed,
              isArabic ? "تعذر تحميل الورديات." : "Could not load the shifts.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, day, isArabic]);

  const nameOf = (id: string) =>
    plan?.employees.find((one) => one.employeeProfileId === id);
  const shifts = (plan?.shifts ?? []).filter((shift) => {
    const person = nameOf(shift.employeeProfileId);
    return person && (person.userId === null || person.userId !== userId);
  });
  const shift = shifts.find((one) => one.id === shiftId);

  if (writing && shift && plan)
    return (
      <PermitForm
        isArabic={isArabic}
        kinds={["LATE", "EARLY", "OUT"]}
        layout={layout}
        onClose={onClose}
        onSaved={onSaved}
        person={nameOf(shift.employeeProfileId)?.fullName ?? ""}
        shift={shift}
        timeZone={plan.timeZone}
      />
    );
  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("إذن لموظف", "Permit for a staff member")}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (shift) setWriting(true);
        }}
      >
        {error && <InlineAlert message={error} />}
        <TextField
          label={p("اليوم", "Day")}
          max={addDaysIso(today, 62)}
          min={addDaysIso(today, -7)}
          name="day"
          onChange={(e) => setDay(e.target.value)}
          required
          type="date"
          value={day}
        />
        <SelectField
          disabled={shifts.length === 0}
          helpText={
            plan && shifts.length === 0
              ? p("لا ورديات في هذا اليوم.", "No shifts on this day.")
              : shift && plan
                ? shiftText(shift, plan.timeZone, isArabic)
                : undefined
          }
          label={p("الموظف وورديته", "Staff member and shift")}
          name="shift"
          onChange={(e) => setShiftId(e.target.value)}
          required
          value={shiftId}
        >
          <option value="">{p("اختر…", "Choose…")}</option>
          {shifts.map((one) => (
            <option key={one.id} value={one.id}>
              {`${nameOf(one.employeeProfileId)?.fullName ?? ""}: ${one.name}${isArabic ? "، " : ", "}${formatTime(one.startsAt, localeOf(isArabic), plan?.timeZone)}`}
            </option>
          ))}
        </SelectField>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button disabled={!shift} type="submit">
            {p("التالي", "Next")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
