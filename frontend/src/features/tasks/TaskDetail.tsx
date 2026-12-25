import { useCallback, useEffect, useState, type ReactNode } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { askConfirm, askText } from "../../shared/ui/ConfirmDialog";
import { Button, StatusBadge, TextAreaField } from "../../shared/ui/Controls";
import { BackArrow } from "../../shared/ui/DirectionIcons";
import { InlineAlert, LoadingState, Panel } from "../../shared/ui/Primitives";
import { ProgressRing } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { goToFeedback } from "../feedback/feedbackShared";
import { isoDay } from "../hr/hrShared";
import { send, stepKeys } from "../inventory/inventoryShared";
import TaskForm from "./TaskForm";
import {
  REPEATS,
  STATUSES,
  dayText,
  doneText,
  dueText,
  eventText,
  momentText,
  numberText,
  say,
  setStatus,
  stepsLeft,
  taskError,
  type StaffChoice,
  type Status,
  type Task,
} from "./tasksShared";

// TASKS-01: one task: what to do, its steps to tick, who has it and everything that happened to it. The server says what
// the reader may do with it now (can), and the buttons follow that.
type Props = {
  taskId: string;
  staff: readonly StaffChoice[];
  layout: ScreenLayout;
  isArabic: boolean;
  onBack: () => void;
  onOpen: (id: string) => void;
  /** Something changed, so the list and the figures read again. */
  onChanged: () => void;
};

export default function TaskDetail({
  taskId,
  staff,
  layout,
  isArabic,
  onBack,
  onOpen,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const canManage = useAuth().hasPermission("task.manage");
  const [task, setTask] = useState<Task | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try {
      setTask(await apiRequest<Task>(`/tasks/${encodeURIComponent(taskId)}`));
      setError(null);
    } catch (reason) {
      setError(
        taskError(
          reason,
          isArabic,
          isArabic ? "تعذر فتح المهمة." : "Could not open the task.",
        ),
      );
    }
  }, [taskId, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  function changed(next: Task, words?: string) {
    setTask(next);
    if (words) notify(words, { tone: "success" });
    onChanged();
  }

  /** One step at the server; a refusal shows and the task reads again, because somebody else may have moved it. */
  async function run(act: () => Promise<Task>, words?: (next: Task) => string) {
    if (busy) return;
    setBusy(true);
    try {
      const next = await act();
      changed(next, words?.(next));
    } catch (reason) {
      notify(
        taskError(
          reason,
          isArabic,
          p("تعذر حفظ التغيير.", "Could not save the change."),
        ),
        { tone: "error" },
      );
      await load();
    } finally {
      setBusy(false);
    }
  }
  const move = (
    status: Exclude<Status, "TODO">,
    words: string,
    note?: string,
  ) =>
    run(
      () => setStatus(taskId, status, note ?? null),
      (next) => (status === "DONE" ? doneText(next, isArabic) : words),
    );

  async function finish(row: Task) {
    const left = stepsLeft(row, isArabic);
    if (left && !(await askConfirm(left))) return;
    await move("DONE", "");
  }

  async function cancel(row: Task) {
    const why = await askText({
      title: p("إلغاء المهمة؟", "Cancel the task?"),
      message:
        row.repeat === "NONE"
          ? p(
              "تبقى في السجل مع السبب.",
              "It stays in the history with the reason.",
            )
          : p(
              "يتوقف تكرارها أيضاً، وتبقى في السجل مع السبب.",
              "It also stops repeating, and stays in the history with the reason.",
            ),
      label: p("السبب", "Reason"),
      required: true,
      maxLength: 500,
      confirmLabel: p("إلغاء المهمة", "Cancel the task"),
      cancelLabel: p("رجوع", "Back"),
      tone: "danger",
    });
    if (why?.trim())
      await move(
        "CANCELLED",
        p("أُلغيت المهمة.", "Task cancelled."),
        why.trim(),
      );
  }

  async function reopen() {
    const sure = await askConfirm({
      title: p("إعادة فتح المهمة؟", "Reopen the task?"),
      message: p(
        "تعود إلى قائمة العمل، ويبقى ما حدث في السجل.",
        "It goes back to the open list, and what happened stays in the history.",
      ),
      confirmLabel: p("إعادة الفتح", "Reopen"),
    });
    if (sure)
      await move("IN_PROGRESS", p("فُتحت المهمة من جديد.", "Task reopened."));
  }

  const tick = (stepId: string, done: boolean) =>
    run(() =>
      apiRequest<Task>(
        `/tasks/${encodeURIComponent(taskId)}/steps/${encodeURIComponent(stepId)}`,
        { method: "POST", body: { done } },
      ),
    );

  const back = (
    <Button onClick={onBack} variant="secondary">
      <BackArrow />
      {p("كل المهام", "All tasks")}
    </Button>
  );
  if (error)
    return (
      <div className="space-y-4">
        {back}
        <InlineAlert
          action={
            <Button onClick={() => void load()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={error}
        />
      </div>
    );
  if (!task)
    return (
      <div className="space-y-4">
        {back}
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
      </div>
    );

  const today = isoDay(new Date());
  const { feedback, member, next, steps } = task;
  const stepsWords = p(
    `أُكملت ${numberText(steps.done, true)} من ${numberText(steps.total, true)}`,
    `${steps.done} of ${steps.total} done`,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {back}
        <div className="flex flex-wrap gap-2">
          {task.can.cancel && (
            <Button
              disabled={busy}
              onClick={() => void cancel(task)}
              variant="tertiary"
            >
              {p("إلغاء المهمة", "Cancel the task")}
            </Button>
          )}
          {task.can.edit && (
            <Button onClick={() => setEditing(true)} variant="secondary">
              {p("تعديل", "Change")}
            </Button>
          )}
          {task.can.work && task.status === "TODO" && (
            <Button
              disabled={busy}
              onClick={() =>
                void move("IN_PROGRESS", p("بدأ العمل عليها.", "In progress."))
              }
              variant="secondary"
            >
              {task.assignedTo
                ? p("بدء العمل", "Start work")
                : p("أخذها وبدء العمل", "Take it and start")}
            </Button>
          )}
          {task.can.work && (
            <Button loading={busy} onClick={() => void finish(task)}>
              {p("إنهاء المهمة", "Finish the task")}
            </Button>
          )}
          {task.can.reopen && isShown(layout, "buttons", "reopen") && (
            <Button
              loading={busy}
              onClick={() => void reopen()}
              variant="secondary"
            >
              {p("إعادة الفتح", "Reopen")}
            </Button>
          )}
        </div>
      </div>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-extrabold" dir="auto">
            {task.title}
          </h2>
          <StatusBadge status={task.status} tone={STATUSES[task.status].tone}>
            {say(STATUSES[task.status], isArabic)}
          </StatusBadge>
          {task.priority === "URGENT" && (
            <StatusBadge status="URGENT" tone="danger">
              {p("عاجلة", "Urgent")}
            </StatusBadge>
          )}
          {task.overdue && (
            <StatusBadge status="OVERDUE" tone="danger">
              {p("تأخرت", "Overdue")}
            </StatusBadge>
          )}
        </div>
        <p className="text-sm text-slate-500">
          #{task.taskNo} · {task.branchName}
        </p>
        {task.details && (
          <p className="whitespace-pre-line" dir="auto">
            {task.details}
          </p>
        )}
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <Fact label={p("من ينفذها", "Who does it")}>
            {task.assignedTo
              ? (task.assignedTo.name ?? p("موظف", "A staff member"))
              : p("من يأخذها من الفريق", "Whoever takes it")}
          </Fact>
          <Fact label={p("الموعد", "Due on")}>
            {task.closedAt
              ? dayText(task.dueOn, isArabic)
              : dueText(task, today, isArabic)}
          </Fact>
          <Fact label={p("التكرار", "Repeats")}>
            {say(REPEATS[task.repeat], isArabic)}
          </Fact>
          <Fact label={p("كتبها", "Written by")}>
            {task.createdBy.name ?? p("موظف", "A staff member")} ·{" "}
            {momentText(task.createdAt, isArabic)}
          </Fact>
          {member && (
            <Fact label={p("العضو", "Member")}>
              <a
                className="font-bold text-indigo-700 underline"
                href={`#/members/${encodeURIComponent(member.id)}`}
              >
                {member.fullName} #{member.memberNo}
              </a>
            </Fact>
          )}
          {feedback && (
            <Fact label={p("الملاحظة", "Complaint or suggestion")}>
              <button
                className="font-bold text-indigo-700 underline"
                onClick={() => goToFeedback({ open: feedback.id })}
                type="button"
              >
                #{feedback.feedbackNo}
              </button>
            </Fact>
          )}
          {task.closedAt && (
            <Fact label={say(STATUSES[task.status], isArabic)}>
              {task.closedBy?.name ?? p("موظف", "A staff member")} ·{" "}
              {momentText(task.closedAt, isArabic)}
            </Fact>
          )}
          {next && (
            <Fact label={p("المهمة التالية", "The next one")}>
              <button
                className="font-bold text-indigo-700 underline"
                onClick={() => onOpen(next.id)}
                type="button"
              >
                #{next.taskNo} · {dayText(next.dueOn, isArabic)}
              </button>
            </Fact>
          )}
        </dl>
      </Panel>

      {task.stepList.length > 0 && (
        <Panel className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-bold">{p("الخطوات", "Steps")}</h2>
            <ProgressRing
              centre={`${steps.done}/${steps.total}`}
              label={stepsWords}
              max={steps.total}
              tone={steps.done === steps.total ? "success" : "info"}
              value={steps.done}
            />
          </div>
          <ul className="divide-y divide-slate-100">
            {task.stepList.map((step) => (
              <li key={step.id}>
                <label className="flex min-h-11 items-start gap-3 py-2 text-sm">
                  <input
                    checked={step.doneAt !== null}
                    className="mt-0.5"
                    disabled={!task.can.work || busy}
                    onChange={(e) => void tick(step.id, e.target.checked)}
                    type="checkbox"
                  />
                  <span className="min-w-0">
                    <span
                      className={
                        step.doneAt
                          ? "block text-slate-500 line-through"
                          : "block font-semibold"
                      }
                      dir="auto"
                    >
                      {step.title}
                    </span>
                    {step.doneAt && (
                      <span className="block text-xs text-slate-500">
                        {step.doneBy?.name ?? p("موظف", "A staff member")} ·{" "}
                        {momentText(step.doneAt, isArabic)}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel className="space-y-3">
        <h2 className="font-bold">{p("ما حدث", "What happened")}</h2>
        <ol className="space-y-3">
          {task.events.map((event) => (
            <li
              className="border-s-2 border-slate-200 ps-3 text-sm"
              key={event.id}
            >
              <p className="font-bold">{eventText(event, isArabic)}</p>
              {event.body && event.type !== "EDITED" && (
                <p className="whitespace-pre-line" dir="auto">
                  {event.body}
                </p>
              )}
              <p className="text-xs text-slate-500">
                {event.author && (
                  <>{event.author.name ?? p("موظف", "A staff member")} · </>
                )}
                {momentText(event.createdAt, isArabic)}
              </p>
            </li>
          ))}
        </ol>
        {task.can.note && (
          <NoteForm
            isArabic={isArabic}
            onSaved={(saved) =>
              changed(saved, p("أُضيف التعليق.", "Note added."))
            }
            taskId={task.id}
          />
        )}
      </Panel>

      {editing && (
        <TaskForm
          branchId={task.branchId}
          canManage={canManage}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            changed(saved, p("حُفظت المهمة.", "Task saved."));
          }}
          staff={staff}
          task={task}
        />
      )}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-slate-500">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function NoteForm({
  taskId,
  isArabic,
  onSaved,
}: {
  taskId: string;
  isArabic: boolean;
  onSaved: (task: Task) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [keyFor, setKeyFor] = useState(() => stepKeys());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const body = { note: note.trim() };
    if (body.note.length < 2 || saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await send<Task>(
        `/tasks/${encodeURIComponent(taskId)}/notes`,
        body,
        keyFor("note", body),
      );
      setNote("");
      // The same words written again are a new note.
      setKeyFor(() => stepKeys());
      onSaved(saved);
    } catch (reason) {
      setError(
        taskError(
          reason,
          isArabic,
          p("تعذرت إضافة التعليق.", "Could not add the note."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="space-y-2"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {error && <InlineAlert message={error} />}
      <TextAreaField
        label={p("تعليق جديد", "New note")}
        maxLength={2000}
        name="note"
        onChange={(e) => setNote(e.target.value)}
        value={note}
      />
      <Button
        disabled={note.trim().length < 2}
        loading={saving}
        type="submit"
        variant="secondary"
      >
        {p("إضافة التعليق", "Add the note")}
      </Button>
    </form>
  );
}
