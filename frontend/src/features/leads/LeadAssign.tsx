import { useState } from "react";
import { Button, SelectField } from "../../shared/ui/Controls";
import { assigneeChoices, type LeadStaff } from "./leadsShared";

type FilterProps = {
  isArabic: boolean;
  me: string | undefined;
  staff: LeadStaff;
  value: string;
  onChange: (value: string) => void;
};

/** LEADS-02: whose leads the list, the stages and the calendar show. */
export function AssigneeFilter({
  isArabic,
  me,
  staff,
  value,
  onChange,
}: FilterProps) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const own = staff.staff.find((one) => one.id === me);
  return (
    <SelectField
      label={p("عملاء الموظف", "Leads of")}
      onChange={(event) => onChange(event.target.value)}
      value={value}
    >
      <option value="">{p("كل الموظفين", "All staff")}</option>
      {own && (
        <option value={own.id}>
          {p(`عملائي (${own.open})`, `Mine (${own.open})`)}
        </option>
      )}
      <option value="none">
        {p(`بلا موظف (${staff.unassigned})`, `Nobody (${staff.unassigned})`)}
      </option>
      {staff.staff
        .filter((one) => one.id !== me)
        .map((one) => (
          <option key={one.id} value={one.id}>
            {one.name} ({one.open})
            {one.eligible
              ? ""
              : p(" · لا يعمل على العملاء الآن", " · no longer on leads")}
          </option>
        ))}
    </SelectField>
  );
}

type SelectProps = {
  isArabic: boolean;
  me: string | undefined;
  staff: LeadStaff;
  value: string;
  required?: boolean;
  onChange: (value: string) => void;
};

/** LEADS-02: who will look after a lead: anyone with lead.assign, otherwise oneself. */
export function AssigneeSelect({
  isArabic,
  me,
  staff,
  value,
  required = false,
  onChange,
}: SelectProps) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return (
    <SelectField
      label={p("موظف المتابعة", "Looked after by")}
      onChange={(event) => onChange(event.target.value)}
      required={required}
      value={value}
    >
      <option value="">
        {required
          ? p("اختر الموظف", "Choose a staff member")
          : p("بلا موظف", "Nobody")}
      </option>
      {assigneeChoices(staff, me).map((one) => (
        <option key={one.id} value={one.id}>
          {one.id === me
            ? p(`أنا (${one.name})`, `Me (${one.name})`)
            : one.name}
        </option>
      ))}
    </SelectField>
  );
}

type BarProps = {
  isArabic: boolean;
  me: string | undefined;
  staff: LeadStaff;
  count: number;
  busy: boolean;
  onAssign: (assignedToId: string | null) => void;
  onAll: () => void;
  onClear: () => void;
};

/** LEADS-02: gives the leads ticked in the list to one staff member. */
export function AssignBar({
  isArabic,
  me,
  staff,
  count,
  busy,
  onAssign,
  onAll,
  onClear,
}: BarProps) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [target, setTarget] = useState("");
  return (
    <div
      aria-label={p("إسناد العملاء المختارين", "Give the chosen leads")}
      className="mb-4 flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3"
      role="group"
    >
      <p className="self-center text-sm font-bold tabular-nums">
        {p(`المختار: ${count}`, `Chosen: ${count}`)}
      </p>
      <AssigneeSelect
        isArabic={isArabic}
        me={me}
        onChange={setTarget}
        staff={staff}
        value={target}
      />
      <Button loading={busy} onClick={() => onAssign(target || null)}>
        {target ? p("إسناد", "Give") : p("إزالة الموظف", "Take back")}
      </Button>
      <Button disabled={busy} onClick={onAll} variant="secondary">
        {p("اختيار كل الصفحة", "Choose the whole page")}
      </Button>
      <Button disabled={busy} onClick={onClear} variant="tertiary">
        {p("إلغاء الاختيار", "Clear")}
      </Button>
    </div>
  );
}
