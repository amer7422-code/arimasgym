import { useState, type FormEvent } from "react";
import { apiRequest } from "../../api/client";
import {
  Button,
  SelectField,
  TextAreaField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { Stepper } from "../../shared/ui/Stepper";
import { say } from "../targets/targetsShared";
import {
  BADGES,
  badgeName,
  GIVEN_BADGES,
  MOST_GIVEN,
  pointsError,
  type GivenBadge,
  type PointsRow,
  type StaffPoints,
} from "./staffPointsShared";

// POINTS-01: a badge from a manager, with a few points and the reason, which the employee reads.
type Props = {
  branchId: string;
  people: readonly PointsRow[];
  isArabic: boolean;
  onClose: () => void;
  onGiven: (answer: StaffPoints) => void;
};

export default function GiveBadgeForm({
  branchId,
  people,
  isArabic,
  onClose,
  onGiven,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [person, setPerson] = useState("");
  const [badge, setBadge] = useState<GivenBadge>("TEAMWORK");
  const [points, setPoints] = useState("5");
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amount = Number(points);
  const wrong = {
    person: person ? undefined : p("اختر الموظف.", "Choose the employee."),
    points:
      points.trim() !== "" &&
      Number.isInteger(amount) &&
      amount >= 0 &&
      amount <= MOST_GIVEN
        ? undefined
        : p(
            `اكتب عدداً من 0 إلى ${MOST_GIVEN}.`,
            `Write a number from 0 to ${MOST_GIVEN}.`,
          ),
    reason:
      reason.trim().length >= 3
        ? undefined
        : p("اكتب السبب.", "Write the reason."),
  };

  async function give(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setChecked(true);
    if (wrong.person || wrong.points || wrong.reason) return;
    setSaving(true);
    setError(null);
    try {
      onGiven(
        await apiRequest<StaffPoints>("/hr/points/awards", {
          method: "POST",
          body: {
            branchId,
            employeeProfileId: person,
            badge,
            points: amount,
            reason: reason.trim(),
          },
        }),
      );
    } catch (failure) {
      setError(
        pointsError(
          failure,
          isArabic,
          p("تعذر منح الشارة.", "Could not give the badge."),
        ),
      );
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("منح شارة", "Give a badge")}
    >
      <form className="space-y-4" noValidate onSubmit={(e) => void give(e)}>
        {error && <InlineAlert message={error} />}
        <SelectField
          error={checked ? wrong.person : undefined}
          label={p("الموظف", "Employee")}
          onChange={(event) => setPerson(event.target.value)}
          required
          value={person}
        >
          <option value="">{p("اختر…", "Choose…")}</option>
          {people
            .filter((row) => !row.own)
            .map(({ employee }) => (
              <option
                key={employee.employeeProfileId}
                value={employee.employeeProfileId}
              >
                {employee.fullName}
              </option>
            ))}
        </SelectField>
        <SelectField
          helpText={say(BADGES[badge].how, isArabic)}
          label={p("الشارة", "Badge")}
          onChange={(event) => setBadge(event.target.value as GivenBadge)}
          value={badge}
        >
          {GIVEN_BADGES.map((one) => (
            <option key={one} value={one}>
              {badgeName(one, isArabic)}
            </option>
          ))}
        </SelectField>
        <label className="grid gap-1.5 text-sm font-semibold">
          {p("النقاط", "Points")}
          <Stepper>
            <input
              aria-invalid={checked && wrong.points ? true : undefined}
              className="form-control"
              inputMode="numeric"
              max={MOST_GIVEN}
              min={0}
              onChange={(event) => setPoints(event.target.value)}
              step={1}
              type="number"
              value={points}
            />
          </Stepper>
          {checked && wrong.points && (
            <span className="text-xs font-medium text-danger" role="alert">
              {wrong.points}
            </span>
          )}
        </label>
        <TextAreaField
          error={checked ? wrong.reason : undefined}
          helpText={p("يقرؤه الموظف.", "The employee reads it.")}
          label={p("السبب", "Reason")}
          maxLength={300}
          onChange={(event) => setReason(event.target.value)}
          required
          value={reason}
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("منح الشارة", "Give the badge")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
