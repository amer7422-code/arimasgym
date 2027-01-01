import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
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
import { Monogram } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { isoDay } from "../hr/hrShared";
import { send, stepKeys } from "../inventory/inventoryShared";
import MemberSearch, { type MemberName } from "../members/MemberSearch";
import {
  REPEATS,
  REPEAT_KEYS,
  say,
  taskError,
  type Priority,
  type Repeat,
  type StaffChoice,
  type Task,
  type TaskAbout,
} from "./tasksShared";

// TASKS-01: writes a task or changes one: what to do, who does it, by which day, whether it comes back, and its steps.
const MAX_STEPS = 30;
type StepDraft = { key: number; id: string | null; title: string };
type Props = {
  branchId: string;
  /** The task to change; without it a new one is written. */
  task?: Task;
  about?: TaskAbout;
  staff: readonly StaffChoice[];
  /** task.manage: may give the task to anybody. */
  canManage: boolean;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (task: Task) => void;
};

export default function TaskForm({
  branchId,
  task,
  about,
  staff,
  canManage,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const me = useAuth().user?.id ?? "";
  const [keyFor] = useState(stepKeys);
  const [draft, setDraft] = useState({
    title: task?.title ?? "",
    details: task?.details ?? "",
    priority: (task?.priority ?? "NORMAL") as Priority,
    // Whoever cannot give tasks writes their own; the manager chooses.
    assignedToId: task ? (task.assignedTo?.id ?? "") : canManage ? "" : me,
    dueOn: task?.dueOn ?? "",
    repeat: (task?.repeat ?? "NONE") as Repeat,
  });
  const [steps, setSteps] = useState<StepDraft[]>(() =>
    (task?.stepList ?? []).map((step, key) => ({
      key,
      id: step.id,
      title: step.title,
    })),
  );
  const [member, setMember] = useState<MemberName | null>(
    about?.member ?? null,
  );
  const [choosing, setChoosing] = useState(false);
  // How many times a save was refused for a missing field: above zero the reasons show under their fields.
  const [refused, setRefused] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const write = (next: Partial<typeof draft>) =>
    setDraft((d) => ({ ...d, ...next }));
  const today = isoDay(new Date());

  // On a phone the save button is a screen below the first field, so the refusal takes the person to it.
  useEffect(() => {
    if (refused > 0)
      form.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
  }, [refused]);

  const missing = {
    title: draft.title.trim().length < 3,
    details: !task && fieldRequired(layout, "details") && !draft.details.trim(),
    assignedToId:
      !task &&
      canManage &&
      fieldRequired(layout, "assignee") &&
      !draft.assignedToId,
    dueOn: draft.dueOn
      ? draft.dueOn < today && draft.dueOn !== task?.dueOn
      : draft.repeat !== "NONE" || (!task && fieldRequired(layout, "dueOn")),
  };
  const problem = (key: keyof typeof missing, ar: string, en: string) =>
    refused > 0 && missing[key] ? p(ar, en) : undefined;

  const addStep = () =>
    setSteps((list) =>
      list.length >= MAX_STEPS
        ? list
        : [
            ...list,
            {
              key: Math.max(-1, ...list.map((step) => step.key)) + 1,
              id: null,
              title: "",
            },
          ],
    );
  const writeStep = (key: number, title: string) =>
    setSteps((list) =>
      list.map((step) => (step.key === key ? { ...step, title } : step)),
    );

  // A step with no words is not a step.
  const written = steps
    .map((step) => ({ id: step.id, title: step.title.trim() }))
    .filter((step) => step.title !== "");
  const fields = {
    title: draft.title.trim(),
    details: draft.details.trim() || null,
    priority: draft.priority,
    dueOn: draft.dueOn || null,
    repeat: draft.repeat,
  };

  function create(): Promise<Task> {
    const body = {
      branchId,
      ...fields,
      assignedToId: draft.assignedToId || null,
      steps: written.map((step) => step.title),
      memberId: member?.id ?? null,
      feedbackId: about?.feedback?.id ?? null,
    };
    return send<Task>("/tasks", body, keyFor("create", body));
  }

  async function change(before: Task): Promise<Task> {
    const path = `/tasks/${encodeURIComponent(before.id)}`;
    const next = draft.assignedToId || null;
    let latest = await apiRequest<Task>(path, {
      method: "PATCH",
      body: {
        ...fields,
        steps: written.map(({ id, title }) => (id ? { id, title } : { title })),
      },
    });
    if (before.can.assign && next !== (before.assignedTo?.id ?? null))
      try {
        latest = await apiRequest<Task>(`${path}/assign`, {
          method: "POST",
          body: { assignedToId: next },
        });
      } catch (reason) {
        // The words were saved and the window closes on them, so the refusal of the second step shows outside it.
        notify(
          taskError(
            reason,
            isArabic,
            p("تعذر إسناد المهمة.", "Could not give the task."),
          ),
          { tone: "error" },
        );
      }
    return latest;
  }

  async function save() {
    if (saving) return;
    if (Object.values(missing).some(Boolean)) {
      setRefused((times) => times + 1);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onSaved(await (task ? change(task) : create()));
    } catch (reason) {
      setError(
        taskError(
          reason,
          isArabic,
          p("تعذر حفظ المهمة.", "Could not save the task."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  // Oneself is always there, also before the list of staff arrives.
  const people = canManage ? staff : [{ id: me, name: p("أنا", "Me") }];
  // Someone who left the branch or lost the section stays readable as the present choice.
  const current = task?.assignedTo;
  const choices =
    current && !people.some((one) => one.id === current.id)
      ? [{ id: current.id, name: current.name ?? "—" }, ...people]
      : people;
  const mayChoose = task ? task.can.assign : true;

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={
        task
          ? p("تعديل المهمة", "Change the task")
          : p("مهمة جديدة", "New task")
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
        {error && <InlineAlert message={error} />}
        {about?.feedback && (
          <p className="rounded-2xl bg-slate-50 p-3 text-sm font-bold">
            {p(
              `عن الملاحظة رقم ${about.feedback.feedbackNo}`,
              `About case ${about.feedback.feedbackNo}`,
            )}
          </p>
        )}
        <TextField
          error={problem(
            "title",
            "اكتب المطلوب في ثلاثة أحرف على الأقل.",
            "Write what to do, three letters at least.",
          )}
          label={p("المطلوب", "What to do")}
          maxLength={160}
          name="title"
          onChange={(e) => write({ title: e.target.value })}
          required
          value={draft.title}
        />
        {fieldShown(layout, "details") && (
          <TextAreaField
            error={problem("details", "اكتب التفاصيل.", "Write the details.")}
            label={p("التفاصيل", "Details")}
            maxLength={2000}
            name="details"
            onChange={(e) => write({ details: e.target.value })}
            required={!task && fieldRequired(layout, "details")}
            value={draft.details}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {fieldShown(layout, "assignee") && mayChoose && (
            <SelectField
              error={problem(
                "assignedToId",
                "اختر من ينفذها.",
                "Choose who does it.",
              )}
              helpText={
                draft.assignedToId
                  ? undefined
                  : p(
                      "تظهر لكل الفريق، ومن يبدأها يأخذها.",
                      "The whole team sees it, and whoever starts it takes it.",
                    )
              }
              label={p("من ينفذها", "Who does it")}
              name="assignee"
              onChange={(e) => write({ assignedToId: e.target.value })}
              required={!task && canManage && fieldRequired(layout, "assignee")}
              value={draft.assignedToId}
            >
              <option value="">
                {p("من يأخذها من الفريق", "Whoever takes it")}
              </option>
              {choices.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.id === me ? p("أنا", "Me") : one.name}
                </option>
              ))}
            </SelectField>
          )}
          <SelectField
            label={p("الأولوية", "Priority")}
            name="priority"
            onChange={(e) => write({ priority: e.target.value as Priority })}
            value={draft.priority}
          >
            <option value="NORMAL">{p("عادية", "Normal")}</option>
            <option value="URGENT">{p("عاجلة", "Urgent")}</option>
          </SelectField>
          {fieldShown(layout, "dueOn") && (
            <TextField
              error={problem(
                "dueOn",
                "اختر يوماً لم يمضِ.",
                "Choose a day that has not passed.",
              )}
              label={p("الموعد", "Due on")}
              min={today}
              name="dueOn"
              onChange={(e) => write({ dueOn: e.target.value })}
              required={
                draft.repeat !== "NONE" ||
                (!task && fieldRequired(layout, "dueOn"))
              }
              type="date"
              value={draft.dueOn}
            />
          )}
          {/* A task comes back from its own day, so without the day there is nothing to repeat from. */}
          {fieldShown(layout, "repeat") && fieldShown(layout, "dueOn") && (
            <SelectField
              helpText={
                draft.repeat === "NONE"
                  ? undefined
                  : p(
                      "عند إنهائها تُكتب المهمة التالية وحدها، وإلغاؤها يوقف التكرار.",
                      "Finishing it writes the next one by itself. Cancelling it stops the repeating.",
                    )
              }
              label={p("التكرار", "Repeats")}
              name="repeat"
              onChange={(e) => write({ repeat: e.target.value as Repeat })}
              value={draft.repeat}
            >
              {REPEAT_KEYS.map((key) => (
                <option key={key} value={key}>
                  {say(REPEATS[key], isArabic)}
                </option>
              ))}
            </SelectField>
          )}
        </div>
        {fieldShown(layout, "steps") && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-text-primary">
              {p("الخطوات", "Steps")}
            </legend>
            {steps.map((step, index) => (
              <div className="flex items-center gap-2" key={step.key}>
                <input
                  aria-label={p(`الخطوة ${index + 1}`, `Step ${index + 1}`)}
                  className="form-control"
                  maxLength={160}
                  onChange={(e) => writeStep(step.key, e.target.value)}
                  type="text"
                  value={step.title}
                />
                <Button
                  aria-label={p(
                    `حذف الخطوة ${index + 1}`,
                    `Remove step ${index + 1}`,
                  )}
                  onClick={() =>
                    setSteps((list) =>
                      list.filter((one) => one.key !== step.key),
                    )
                  }
                  size="sm"
                  variant="tertiary"
                >
                  {p("حذف", "Remove")}
                </Button>
              </div>
            ))}
            {steps.length < MAX_STEPS && (
              <Button onClick={addStep} size="sm" variant="secondary">
                {p("إضافة خطوة", "Add a step")}
              </Button>
            )}
          </fieldset>
        )}
        {!task && !about?.feedback && fieldShown(layout, "member") && (
          <div className="space-y-2">
            {member ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 p-3">
                <span className="flex items-center gap-3 font-bold">
                  <Monogram name={member.fullName} size="sm" />
                  {member.fullName}
                </span>
                <Button
                  onClick={() => setMember(null)}
                  size="sm"
                  variant="tertiary"
                >
                  {p("فك الربط", "Unlink")}
                </Button>
              </div>
            ) : choosing ? (
              <MemberSearch
                branchId={branchId}
                isArabic={isArabic}
                missing={false}
                onPick={(picked) => {
                  setMember(picked);
                  setChoosing(false);
                }}
              />
            ) : (
              <Button
                onClick={() => setChoosing(true)}
                size="sm"
                variant="tertiary"
              >
                {p("ربطها بعضو", "Link it to a member")}
              </Button>
            )}
          </div>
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
