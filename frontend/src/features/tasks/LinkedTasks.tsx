import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { isoDay, query } from "../hr/hrShared";
import {
  STATUSES,
  TASK_READERS,
  dueText,
  goToTasks,
  momentText,
  say,
  taskError,
  type TaskAbout,
  type TaskPage,
} from "./tasksShared";

// TASKS-01: the tasks about a member in their file, or about a complaint on its page, with a button that writes one.
// Each reader sees here only what they would see on the tasks page itself.
type Props = {
  about: TaskAbout;
  isArabic: boolean;
  className?: string;
};
const MOST = 5;

export default function LinkedTasks({
  about,
  isArabic,
  className = "",
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { branchId, hasPermission } = useAuth();
  const layout = useScreenLayout("tasks");
  const memberId = about.member?.id;
  const feedbackId = about.feedback?.id;
  const allowed =
    TASK_READERS.some((code) => hasPermission(code)) &&
    isShown(layout, "columns", memberId ? "memberFile" : "feedbackCase");
  const canAdd =
    hasPermission("task.create") &&
    isShown(layout, "buttons", memberId ? "addFromMember" : "addFromFeedback");
  const [data, setData] = useState<TaskPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!allowed || !branchId) return;
    let active = true;
    apiRequest<TaskPage>(
      `/tasks${query({ branchId, view: "all", memberId, feedbackId, page: "1", pageSize: String(MOST) })}`,
    )
      .then((answer) => {
        if (active) setData(answer);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            taskError(
              reason,
              isArabic,
              isArabic ? "تعذر تحميل المهام." : "Could not load the tasks.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [allowed, branchId, memberId, feedbackId, isArabic]);

  if (!allowed || !branchId) return null;
  if (error)
    return (
      <p className="text-sm text-rose-700" role="alert">
        {error}
      </p>
    );
  if (!data || (data.items.length === 0 && !canAdd)) return null;
  const today = isoDay(new Date());

  return (
    <section
      aria-label={p("المهام", "Tasks")}
      className={`space-y-3 ${className}`.trim()}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-slate-800">
          {p("المهام", "Tasks")}
        </p>
        {canAdd && (
          <Button
            onClick={() => goToTasks({ add: about })}
            size="sm"
            variant="secondary"
          >
            {p("كتابة مهمة", "Write a task")}
          </Button>
        )}
      </div>
      {data.items.length === 0 ? (
        <p className="text-sm text-slate-500">{p("لا مهام.", "No tasks.")}</p>
      ) : (
        <ul>
          {data.items.map((row) => (
            <li key={row.id}>
              <button
                className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl p-2 text-start text-sm hover:bg-slate-50"
                onClick={() => goToTasks({ open: row.id })}
                type="button"
              >
                <span className="min-w-0">
                  <span className="block font-bold text-indigo-700" dir="auto">
                    {row.title}
                  </span>
                  <span
                    className={`block text-xs ${row.overdue ? "font-bold text-rose-700" : "text-slate-500"}`}
                  >
                    {row.assignedTo?.name ?? p("لمن يأخذها", "Free")} ·{" "}
                    {row.closedAt
                      ? momentText(row.closedAt, isArabic)
                      : dueText(row, today, isArabic)}
                  </span>
                </span>
                <StatusBadge
                  status={row.status}
                  tone={STATUSES[row.status].tone}
                >
                  {say(STATUSES[row.status], isArabic)}
                </StatusBadge>
              </button>
            </li>
          ))}
        </ul>
      )}
      {data.total > data.items.length && (
        <p className="text-xs text-slate-500">
          {p(
            `أحدث ${data.items.length} من ${data.total}.`,
            `The latest ${data.items.length} of ${data.total}.`,
          )}
        </p>
      )}
    </section>
  );
}
