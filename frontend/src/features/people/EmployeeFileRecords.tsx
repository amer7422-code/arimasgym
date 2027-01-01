import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { StatusBadge } from "../../shared/ui/Controls";
import { EmptyState } from "../../shared/ui/Primitives";
import { EmployeeDocuments } from "./DocumentsTab";
import { WarningDetails } from "./WarningsTab";
import {
  LEVELS,
  TRAINING_STATES,
  dayText,
  say,
  type Assignment,
  type DocumentType,
  type StaffDocument,
  type Warning,
} from "./peopleShared";

// HR-PEOPLE-09: the employee file's documents, warnings and training. The file's own request brings the rows; the steps
// are the staff affairs page's.

export function FileDocuments({
  documents,
  employeeProfileId,
  isArabic,
  onChanged,
}: {
  documents: StaffDocument[];
  employeeProfileId: string;
  isArabic: boolean;
  onChanged: () => void;
}) {
  const auth = useAuth();
  const layout = useScreenLayout("people");
  const canManage = auth.hasPermission("hr.documents.manage");
  const [types, setTypes] = useState<DocumentType[]>([]);
  useEffect(() => {
    if (!canManage) return;
    let active = true;
    apiRequest<DocumentType[]>("/hr/document-types")
      .then((answer) => {
        if (active) setTypes(answer);
      })
      // Without the types the button to add stays away; the papers still show.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [canManage]);
  return (
    <EmployeeDocuments
      canAdd={
        canManage &&
        types.some((t) => t.isActive) &&
        isShown(layout, "buttons", "addDocument")
      }
      canManage={canManage}
      documents={documents}
      employeeProfileId={employeeProfileId}
      isArabic={isArabic}
      layout={layout}
      onChanged={onChanged}
      types={types}
    />
  );
}

export function FileWarnings({
  warnings,
  isArabic,
  onChanged,
}: {
  warnings: Warning[];
  isArabic: boolean;
  onChanged: () => void;
}) {
  if (warnings.length === 0)
    return (
      <EmptyState icon={<AppIcon name="people" variant="tile" />}>
        {isArabic ? "لا إنذارات لهذا الموظف." : "No warnings."}
      </EmptyState>
    );
  return (
    <ul className="space-y-3">
      {warnings.map((row) => (
        <li
          className="space-y-2 rounded-xl border border-slate-100 p-3"
          key={row.id}
        >
          <h3 className="text-sm font-extrabold">
            {say(LEVELS[row.level], isArabic)} · {row.branchName}
          </h3>
          <WarningDetails isArabic={isArabic} onChanged={onChanged} row={row} />
        </li>
      ))}
    </ul>
  );
}

export function FileTraining({
  training,
  isArabic,
}: {
  training: Assignment[];
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  if (training.length === 0)
    return (
      <EmptyState icon={<AppIcon name="people" variant="tile" />}>
        {p("لا تدريب مسجلاً لهذا الموظف.", "No training recorded.")}
      </EmptyState>
    );
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {training.map((row) => (
        <li
          className="flex flex-wrap items-center justify-between gap-2 py-2"
          key={row.id}
        >
          <span className="font-semibold">{row.course.name}</span>
          <StatusBadge tone={TRAINING_STATES[row.state].tone}>
            {say(TRAINING_STATES[row.state], isArabic)}
          </StatusBadge>
          <span className="text-xs text-slate-500">
            {row.completedOn
              ? `${p("أُنهي", "Finished")} ${dayText(row.completedOn, isArabic)}`
              : `${p("حتى", "Until")} ${dayText(row.dueOn, isArabic)}`}
            {row.score !== null && ` · ${row.score}%`}
            {row.validUntil &&
              ` · ${p("صالح حتى", "valid until")} ${dayText(row.validUntil, isArabic)}`}
          </span>
        </li>
      ))}
    </ul>
  );
}
