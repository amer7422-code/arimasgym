import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import AppIcon from "../../shared/ui/AppIcon";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import {
  Button,
  CheckboxField,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import Modal from "../../shared/ui/Modal";
import { EmptyState, InlineAlert, Panel } from "../../shared/ui/Primitives";
import { FilterBar } from "../../shared/ui/SearchField";
import { Monogram } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { isoDay, query, type PlanEmployee } from "../hr/hrShared";
import { send, stepKeys } from "../inventory/inventoryShared";
import {
  TRAINING_STATES,
  dayText,
  peopleError,
  say,
  useBranchStaff,
  type Assignment,
  type Course,
  type EmployeeName,
  type Page,
} from "./peopleShared";

// HR-PEOPLE-09: the club's courses, and who at the branch has to take them.
const PAGE_SIZE = 20;
type Props = {
  branchId: string;
  isArabic: boolean;
  canManage: boolean;
  canAssign: boolean;
};

export default function TrainingTab({
  branchId,
  isArabic,
  canManage,
  canAssign,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const employees = useBranchStaff("/hr/training/staff", branchId, canAssign);
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [data, setData] = useState<Page<Assignment> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [courseId, setCourseId] = useState("");
  const [show, setShow] = useState("OPEN");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Course | "new" | null>(null);
  const [assigning, setAssigning] = useState<Course | null>(null);
  const [closing, setClosing] = useState<Assignment | null>(null);
  const version = useRef(0);

  const load = useCallback(async () => {
    const mine = (version.current += 1);
    setLoading(true);
    try {
      const [list, answer] = await Promise.all([
        apiRequest<Course[]>("/hr/courses"),
        apiRequest<Page<Assignment>>(
          `/hr/training${query({ branchId, courseId, show, page: String(page), pageSize: String(PAGE_SIZE) })}`,
        ),
      ]);
      if (mine !== version.current) return;
      setCourses(list);
      setData(answer);
      setError(null);
    } catch (reason) {
      if (mine === version.current)
        setError(
          peopleError(
            reason,
            isArabic,
            p("تعذر تحميل التدريب.", "Could not load the training."),
          ),
        );
    } finally {
      if (mine === version.current) setLoading(false);
    }
  }, [branchId, courseId, show, page, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  async function cancel(row: Assignment) {
    const yes = await askConfirm({
      title: p("إلغاء هذا التكليف؟", "Cancel this training?"),
      message: p(
        `لن يُطلب من ${row.employee.fullName} إنهاء «${row.course.name}».`,
        `${row.employee.fullName} no longer has to finish "${row.course.name}".`,
      ),
      tone: "danger",
      confirmLabel: p("إلغاء التكليف", "Cancel the training"),
    });
    if (!yes) return;
    try {
      await apiRequest(`/hr/training/${encodeURIComponent(row.id)}/cancel`, {
        method: "POST",
      });
      await load();
    } catch (reason) {
      notify(
        peopleError(
          reason,
          isArabic,
          p("تعذر الإلغاء.", "Could not cancel it."),
        ),
        { tone: "error" },
      );
    }
  }

  const columns: DataTableColumn<Assignment>[] = [
    {
      key: "employee",
      header: p("الموظف", "Employee"),
      cell: (row) => (
        <span className="flex items-center gap-3 font-bold">
          <Monogram name={row.employee.fullName} size="sm" />
          {row.employee.fullName}
        </span>
      ),
    },
    {
      key: "course",
      header: p("الدورة", "Course"),
      cell: (row) => row.course.name,
    },
    {
      key: "due",
      header: p("الموعد", "Dates"),
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {row.completedOn
            ? `${p("أُنهي", "Finished")} ${dayText(row.completedOn, isArabic)}`
            : row.dueOn
              ? `${p("حتى", "Until")} ${dayText(row.dueOn, isArabic)}`
              : p("بلا موعد", "No date")}
          {row.validUntil && (
            <span className="block">
              {p("صالح حتى", "Valid until")} {dayText(row.validUntil, isArabic)}
            </span>
          )}
        </span>
      ),
    },
    {
      key: "state",
      header: p("الحالة", "Status"),
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={TRAINING_STATES[row.state].tone}>
            {say(TRAINING_STATES[row.state], isArabic)}
          </StatusBadge>
          {row.score !== null && (
            <span className="tabular-nums">{row.score}%</span>
          )}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) =>
        row.canDecide && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              onClick={() => setClosing(row)}
              size="sm"
              variant="secondary"
            >
              {p("تأكيد الإنهاء", "Confirm it is finished")}
            </Button>
            <Button
              onClick={() => void cancel(row)}
              size="sm"
              variant="tertiary"
            >
              {p("إلغاء", "Cancel")}
            </Button>
          </div>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      {error && (
        <InlineAlert
          action={
            <Button onClick={() => void load()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={error}
        />
      )}
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-extrabold">{p("الدورات", "Courses")}</h2>
          {canManage && (
            <Button onClick={() => setEditing("new")} variant="secondary">
              {p("دورة جديدة", "New course")}
            </Button>
          )}
        </div>
        {courses?.length === 0 && (
          <p className="text-sm text-slate-500">
            {p(
              "لا دورات بعد. أضف دورة ثم كلّف بها الموظفين.",
              "No courses yet. Add one, then give it to the staff.",
            )}
          </p>
        )}
        <ul className="divide-y divide-slate-100 text-sm">
          {(courses ?? []).map((course) => (
            <li
              className="flex flex-wrap items-center justify-between gap-3 py-2"
              key={course.id}
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-bold">
                  {course.name}
                  {!course.isActive && (
                    <StatusBadge>{p("موقوفة", "Switched off")}</StatusBadge>
                  )}
                </p>
                <p className="text-xs text-slate-500">
                  {course.validMonths
                    ? p(
                        `شهادتها صالحة ${course.validMonths} شهراً`,
                        `Its certificate lasts ${course.validMonths} months`,
                      )
                    : p("لا تنتهي صلاحيتها", "Its certificate does not end")}
                  {course.description && ` · ${course.description}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {canAssign && course.isActive && (
                  <Button
                    onClick={() => setAssigning(course)}
                    size="sm"
                    variant="secondary"
                  >
                    {p("تكليف موظفين", "Give it to staff")}
                  </Button>
                )}
                {canManage && (
                  <Button
                    onClick={() => setEditing(course)}
                    size="sm"
                    variant="tertiary"
                  >
                    {p("تعديل", "Edit")}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Panel>
      <FilterBar label={p("تصفية التدريب", "Filter training")}>
        <SelectField
          label={p("المعروض", "Show")}
          onChange={(event) => {
            setShow(event.target.value);
            setPage(1);
          }}
          value={show}
        >
          <option value="OPEN">{p("لم يُنهَ بعد", "Still to finish")}</option>
          <option value="REPORTED">{p("ينتظر التأكيد", "To confirm")}</option>
          <option value="COMPLETED">{p("أُنهي", "Finished")}</option>
          <option value="">{p("الكل", "Everything")}</option>
        </SelectField>
        <SelectField
          label={p("الدورة", "Course")}
          onChange={(event) => {
            setCourseId(event.target.value);
            setPage(1);
          }}
          value={courseId}
        >
          <option value="">{p("كل الدورات", "Every course")}</option>
          {(courses ?? []).map((course) => (
            <option key={course.id} value={course.id}>
              {course.name}
            </option>
          ))}
        </SelectField>
      </FilterBar>
      <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
        <DataTable
          columns={columns}
          empty={
            <EmptyState
              description={p(
                "غيّر المعروض، أو كلّف موظفاً بدورة.",
                "Change the filter, or give somebody a course.",
              )}
              icon={<AppIcon name="people" variant="tile" />}
              title={p("لا تدريب هنا", "No training here")}
            />
          }
          isArabic={isArabic}
          label={p("تدريب الموظفين", "Staff training")}
          loading={loading}
          pagination={{
            page,
            pages: Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE)),
            total: data?.total ?? 0,
            onPage: setPage,
          }}
          rowKey={(row) => row.id}
          rows={data?.items ?? []}
        />
      </div>
      {editing && (
        <CourseModal
          course={editing === "new" ? null : editing}
          isArabic={isArabic}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            notify(p("حُفظت الدورة.", "Course saved."), { tone: "success" });
            void load();
          }}
        />
      )}
      {assigning && (
        <AssignModal
          branchId={branchId}
          course={assigning}
          employees={employees}
          isArabic={isArabic}
          onClose={() => setAssigning(null)}
          onSaved={(assigned, skipped) => {
            setAssigning(null);
            notify(
              skipped.length === 0
                ? p(`كُلّف ${assigned} بالدورة.`, `Given to ${assigned} people.`)
                : p(
                    `كُلّف ${assigned}. مكلّف بها من قبل: ${skipped.map((s) => s.fullName).join("، ")}.`,
                    `Given to ${assigned}. Already taking it: ${skipped.map((s) => s.fullName).join(", ")}.`,
                  ),
              { tone: assigned > 0 ? "success" : "info" },
            );
            void load();
          }}
        />
      )}
      {closing && (
        <CompleteModal
          isArabic={isArabic}
          onClose={() => setClosing(null)}
          onSaved={() => {
            setClosing(null);
            notify(p("سُجّل إنهاء الدورة.", "Marked as finished."), {
              tone: "success",
            });
            void load();
          }}
          row={closing}
        />
      )}
    </div>
  );
}

function CourseModal({
  course,
  isArabic,
  onClose,
  onSaved,
}: {
  course: Course | null;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [draft, setDraft] = useState({
    name: course?.name ?? "",
    description: course?.description ?? "",
    link: course?.link ?? "",
    validMonths: course?.validMonths ? String(course.validMonths) : "",
    isActive: course?.isActive ?? true,
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameOk = draft.name.trim().length >= 2;
  const linkOk =
    !draft.link.trim() || /^https:\/\/\S+$/.test(draft.link.trim());
  const months = draft.validMonths.trim() ? Number(draft.validMonths) : null;
  const monthsOk =
    months === null ||
    (Number.isInteger(months) && months >= 1 && months <= 120);

  async function save() {
    setChecked(true);
    if (!nameOk || !linkOk || !monthsOk || saving) return;
    setSaving(true);
    setError(null);
    const body = {
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      link: draft.link.trim() || null,
      validMonths: months,
    };
    try {
      await apiRequest(
        course ? `/hr/courses/${encodeURIComponent(course.id)}` : "/hr/courses",
        {
          method: course ? "PATCH" : "POST",
          body: course ? { ...body, isActive: draft.isActive } : body,
        },
      );
      onSaved();
    } catch (reason) {
      setError(
        peopleError(
          reason,
          isArabic,
          p("تعذر حفظ الدورة.", "Could not save the course."),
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
        course
          ? p("تعديل الدورة", "Edit the course")
          : p("دورة جديدة", "New course")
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
        <TextField
          error={
            checked && !nameOk
              ? p("اكتب اسم الدورة.", "Write the course's name.")
              : undefined
          }
          label={p("اسم الدورة", "Course name")}
          maxLength={120}
          name="name"
          onChange={(event) =>
            setDraft((d) => ({ ...d, name: event.target.value }))
          }
          required
          value={draft.name}
        />
        <TextAreaField
          label={p("الوصف", "Description")}
          maxLength={1000}
          name="description"
          onChange={(event) =>
            setDraft((d) => ({ ...d, description: event.target.value }))
          }
          value={draft.description}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            dir="ltr"
            error={
              checked && !linkOk
                ? p("يبدأ الرابط بـ https://", "The link starts with https://")
                : undefined
            }
            label={p("رابط المادة", "Link to the material")}
            maxLength={500}
            name="link"
            onChange={(event) =>
              setDraft((d) => ({ ...d, link: event.target.value }))
            }
            value={draft.link}
          />
          <TextField
            error={
              checked && !monthsOk
                ? p("اكتب عدداً من 1 إلى 120.", "Write a number from 1 to 120.")
                : undefined
            }
            helpText={p(
              "اتركه فارغاً إن كانت لا تنتهي.",
              "Leave it empty when it does not end.",
            )}
            inputMode="numeric"
            label={p("صلاحية الشهادة بالأشهر", "Certificate lasts (months)")}
            name="validMonths"
            onChange={(event) =>
              setDraft((d) => ({ ...d, validMonths: event.target.value }))
            }
            value={draft.validMonths}
          />
        </div>
        {course && (
          <CheckboxField
            checked={draft.isActive}
            label={p("متاحة للتكليف", "Can be given to staff")}
            onChange={(event) =>
              setDraft((d) => ({ ...d, isActive: event.target.checked }))
            }
          />
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ", "Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function AssignModal({
  branchId,
  course,
  employees,
  isArabic,
  onClose,
  onSaved,
}: {
  branchId: string;
  course: Course;
  employees: PlanEmployee[] | null;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (assigned: number, skipped: EmployeeName[]) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [keyFor] = useState(stepKeys);
  const [chosen, setChosen] = useState<string[]>([]);
  const [dueOn, setDueOn] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const everybody = (employees ?? [])
    .map((e) => e.employeeProfileId)
    .slice(0, 100);

  async function save() {
    if (chosen.length === 0 || saving) return;
    setSaving(true);
    setError(null);
    const body = {
      branchId,
      courseId: course.id,
      employeeProfileIds: chosen,
      dueOn: dueOn || null,
    };
    try {
      const answer = await send<{ assigned: number; skipped: EmployeeName[] }>(
        "/hr/training",
        body,
        keyFor("assign", body),
      );
      onSaved(answer.assigned, answer.skipped);
    } catch (reason) {
      setError(
        peopleError(
          reason,
          isArabic,
          p("تعذر التكليف.", "Could not give the course."),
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
      title={p(`تكليف بدورة «${course.name}»`, `Give "${course.name}"`)}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && <InlineAlert message={error} />}
        <TextField
          label={p("آخر موعد للإنهاء", "Finish by")}
          name="dueOn"
          onChange={(event) => setDueOn(event.target.value)}
          type="date"
          value={dueOn}
        />
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">
            {p("الموظفون", "Staff")}
          </legend>
          {employees?.length === 0 && (
            <p className="text-sm text-slate-500">
              {p("لا موظفين في هذا الفرع.", "Nobody works at this branch.")}
            </p>
          )}
          <CheckboxField
            checked={everybody.length > 0 && chosen.length === everybody.length}
            label={p("الجميع", "Everybody")}
            onChange={(event) =>
              setChosen(event.target.checked ? everybody : [])
            }
          />
          {(employees ?? []).map((e) => (
            <CheckboxField
              checked={chosen.includes(e.employeeProfileId)}
              key={e.employeeProfileId}
              label={e.fullName}
              onChange={(event) =>
                setChosen((ids) =>
                  event.target.checked
                    ? [...ids, e.employeeProfileId]
                    : ids.filter((id) => id !== e.employeeProfileId),
                )
              }
            />
          ))}
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button disabled={chosen.length === 0} loading={saving} type="submit">
            {p("تكليف", "Give the course")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function CompleteModal({
  row,
  isArabic,
  onClose,
  onSaved,
}: {
  row: Assignment;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [completedOn, setCompletedOn] = useState(
    row.reportedAt ? isoDay(new Date(row.reportedAt)) : isoDay(new Date()),
  );
  const [score, setScore] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const points = score.trim() ? Number(score) : null;
  const scoreOk =
    points === null ||
    (Number.isInteger(points) && points >= 0 && points <= 100);

  async function save() {
    if (!completedOn || !scoreOk || saving) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/hr/training/${encodeURIComponent(row.id)}/complete`, {
        method: "POST",
        body: { completedOn, score: points, note: note.trim() || null },
      });
      onSaved();
    } catch (reason) {
      setError(
        peopleError(reason, isArabic, p("تعذر الحفظ.", "Could not save.")),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p(
        `${row.employee.fullName} أنهى «${row.course.name}»`,
        `${row.employee.fullName} finished "${row.course.name}"`,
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
          <TextField
            label={p("تاريخ الإنهاء", "Finished on")}
            name="completedOn"
            onChange={(event) => setCompletedOn(event.target.value)}
            required
            type="date"
            value={completedOn}
          />
          <TextField
            error={
              scoreOk
                ? undefined
                : p("اكتب عدداً من 0 إلى 100.", "Write a number from 0 to 100.")
            }
            inputMode="numeric"
            label={p("النتيجة من 100", "Score out of 100")}
            name="score"
            onChange={(event) => setScore(event.target.value)}
            value={score}
          />
        </div>
        <TextField
          label={p("ملاحظة", "Note")}
          maxLength={500}
          name="note"
          onChange={(event) => setNote(event.target.value)}
          value={note}
        />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("تأكيد الإنهاء", "Confirm it is finished")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
