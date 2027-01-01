import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { KpiStatCards, type KpiStatItem } from "../../shared/ui/KpiStatCards";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  PageHeader,
} from "../../shared/ui/Primitives";
import { Monogram } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import TaskDetail from "./TaskDetail";
import TaskForm from "./TaskForm";
import TaskList, { type Show } from "./TaskList";
import {
  numberText,
  takeTasksVisit,
  taskError,
  type StaffChoice,
  type TaskAbout,
  type TaskFigures,
  type TeamRow,
} from "./tasksShared";

// TASKS-01: Shifts and attendance → Team tasks. Everybody writes their own tasks, works on what they are given and takes
// what nobody has; giving tasks, the branch's list and the comparison of the team are the manager's. Linked to the rest:
// the member's file and a complaint list their tasks and write one, the bell opens the page, and the dashboard's quick
// add writes one. Settings → Staff and permissions → Customise team tasks hides any part.
type View = "list" | "team";
type Props = { isArabic: boolean; onOpenSettings?: () => void };

export default function TasksPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("tasks");
  const canCreate = auth.hasPermission("task.create");
  const canManage = auth.hasPermission("task.manage");
  const seesBranch = auth.hasPermission("task.read") || canManage;
  const canAdd = canCreate && isShown(layout, "buttons", "add");

  const [visit] = useState(takeTasksVisit);
  const [open, setOpen] = useState<string | null>(
    visit && "open" in visit ? visit.open : null,
  );
  const [adding, setAdding] = useState<TaskAbout | null>(
    visit && "add" in visit ? visit.add : null,
  );
  const [version, setVersion] = useState(0);
  const changed = () => setVersion((v) => v + 1);
  const [show, setShow] = useState<Show>(seesBranch ? "open" : "mine");
  const [person, setPerson] = useState("");
  const [chosenView, setView] = useState<View>("list");
  const teamShown = seesBranch && isShown(layout, "columns", "team");
  const view = teamShown ? chosenView : "list";
  const cardsShown = isShown(layout, "columns", "figures");

  // Whom a task can be given to. Without the list the forms still save, only with nobody to choose.
  const [staff, setStaff] = useState<StaffChoice[]>([]);
  useEffect(() => {
    if (!branchId) return;
    let active = true;
    setStaff([]);
    apiRequest<StaffChoice[]>(`/tasks/staff${query({ branchId })}`)
      .then((answer) => {
        if (active) setStaff(answer);
      })
      .catch(() => {
        if (active) setStaff([]);
      });
    return () => {
      active = false;
    };
  }, [branchId]);

  // The cards and the team tab read the same figures.
  const [figures, setFigures] = useState<TaskFigures | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!branchId || (!cardsShown && view !== "team")) return;
    let active = true;
    apiRequest<TaskFigures>(`/tasks/figures${query({ branchId })}`)
      .then((answer) => {
        if (!active) return;
        setFigures(answer);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            taskError(
              reason,
              isArabic,
              isArabic ? "تعذر تحميل الأرقام." : "Could not load the figures.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, cardsShown, view, version, isArabic]);

  // A task belongs to its branch, so another branch starts at the list.
  const branch = useRef(branchId);
  useEffect(() => {
    if (branch.current === branchId) return;
    if (branch.current !== null) {
      setOpen(null);
      setAdding(null);
      setPerson("");
      setFigures(null);
    }
    branch.current = branchId;
  }, [branchId]);

  const addsHere = Boolean(branchId) && !open && canAdd;
  const actions = (onOpenSettings || addsHere) && (
    <>
      {onOpenSettings && (
        <Button onClick={onOpenSettings} variant="secondary">
          {p("تخصيص الصفحة", "Customise the page")}
        </Button>
      )}
      {addsHere && (
        <Button onClick={() => setAdding({})}>
          {p("مهمة جديدة", "New task")}
        </Button>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        actions={actions}
        description={p(
          "ما على كل موظف أن ينجزه، ومتى، وما أُنجز منه.",
          "What each staff member has to do, by when, and what is done.",
        )}
        eyebrow={p("الورديات والحضور", "Shifts & attendance")}
        icon="tasks"
        title={p("مهام الفريق", "Team tasks")}
      />
      {!branchId ? (
        <EmptyState
          description={p(
            "لكل فرع مهام فريقه.",
            "Each branch has the tasks of its own team.",
          )}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      ) : open ? (
        <TaskDetail
          isArabic={isArabic}
          key={open}
          layout={layout}
          onBack={() => setOpen(null)}
          onChanged={changed}
          onOpen={setOpen}
          staff={staff}
          taskId={open}
        />
      ) : (
        <>
          {teamShown && (
            <div
              aria-label={p("العرض", "View")}
              className="view-switch flex w-fit flex-wrap rounded-lg border border-slate-200 p-1"
              role="group"
            >
              {(["list", "team"] as const).map((v) => (
                <button
                  aria-pressed={view === v}
                  className={`rounded-md px-3 py-1 text-xs font-bold ${view === v ? "bg-slate-900 text-white" : "text-slate-600"}`}
                  key={v}
                  onClick={() => setView(v)}
                  type="button"
                >
                  {v === "list"
                    ? p("المهام", "Tasks")
                    : p("الفريق", "The team")}
                </button>
              ))}
            </div>
          )}
          {cardsShown && figures && (
            // On a phone the figures come after the tasks: they are read, the tasks are done.
            <div className="order-last md:order-none">
              <TaskCards figures={figures} isArabic={isArabic} />
            </div>
          )}
          {view === "team" ? (
            error ? (
              <InlineAlert
                action={
                  <Button onClick={changed} size="sm" variant="secondary">
                    {p("إعادة المحاولة", "Try again")}
                  </Button>
                }
                message={error}
              />
            ) : figures ? (
              <TeamTable
                isArabic={isArabic}
                onShow={(id) => {
                  setPerson(id);
                  setShow("open");
                  setView("list");
                }}
                rows={figures.team}
              />
            ) : (
              <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
            )
          ) : (
            <TaskList
              branchId={branchId}
              canExport={seesBranch && isShown(layout, "buttons", "export")}
              isArabic={isArabic}
              key={branchId}
              moreFilters={isShown(layout, "columns", "moreFilters")}
              onAdd={canAdd ? () => setAdding({}) : undefined}
              onChanged={changed}
              onOpen={setOpen}
              onPerson={setPerson}
              onShow={setShow}
              person={person}
              seesBranch={seesBranch}
              show={show}
              staff={staff}
              version={version}
            />
          )}
        </>
      )}
      {branchId && adding && canCreate && (
        <TaskForm
          about={adding}
          branchId={branchId}
          canManage={canManage}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setAdding(null)}
          onSaved={(task) => {
            setAdding(null);
            changed();
            notify(
              p(
                `كُتبت المهمة برقم ${task.taskNo}.`,
                `Task ${task.taskNo} written.`,
              ),
              { tone: "success" },
            );
          }}
          staff={staff}
        />
      )}
    </div>
  );
}

/** The branch's figures for whoever sees them all, and one's own for everybody else. */
function TaskCards({
  figures,
  isArabic,
}: {
  figures: TaskFigures;
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const counts = figures.branch ?? figures.mine;
  const items: KpiStatItem[] = [
    {
      id: "tasks.open",
      label: figures.branch
        ? p("مفتوحة", "Open")
        : p("مهامي المفتوحة", "My open tasks"),
      value: counts.open,
      iconKey: "clipboardList",
      tone: "indigo",
    },
    {
      id: "tasks.today",
      label: p("موعدها اليوم", "Due today"),
      value: counts.dueToday,
      iconKey: "calendarCheck",
      tone: "sky",
    },
    {
      id: "tasks.overdue",
      label: p("تأخرت", "Overdue"),
      value: counts.overdue,
      iconKey: "alertTriangle",
      tone: "coral",
    },
    {
      id: "tasks.unassigned",
      label: p("تنتظر من يأخذها", "Waiting to be taken"),
      value: figures.branch?.unassigned ?? 0,
      iconKey: "users",
      tone: "amber",
      visible: figures.branch !== null,
    },
    {
      id: "tasks.done",
      label: p("أُنجزت آخر 7 أيام", "Done in 7 days"),
      value: counts.doneThisWeek,
      iconKey: "trendingUp",
      tone: "emerald",
    },
  ];
  return (
    <KpiStatCards
      aria-label={p("أرقام المهام", "Figures of the tasks")}
      dir={isArabic ? "rtl" : "ltr"}
      items={items}
      locale={isArabic ? "ar-EG" : "en-GB"}
    />
  );
}

function TeamTable({
  rows,
  isArabic,
  onShow,
}: {
  rows: TeamRow[];
  isArabic: boolean;
  onShow: (id: string) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const number = (value: number) => numberText(value, isArabic);
  const columns: DataTableColumn<TeamRow>[] = [
    {
      key: "name",
      header: p("الموظف", "Staff member"),
      cell: (row) => (
        <span className="person-name font-bold">
          <Monogram id={row.id} name={row.name ?? "?"} />
          {row.name ?? p("بلا اسم", "No name")}
        </span>
      ),
    },
    {
      key: "open",
      header: p("مفتوحة", "Open"),
      cell: (row) => number(row.open),
    },
    {
      key: "overdue",
      header: p("تأخرت", "Overdue"),
      cell: (row) => (
        <span className={row.overdue > 0 ? "font-bold text-rose-700" : ""}>
          {number(row.overdue)}
        </span>
      ),
    },
    {
      key: "done",
      header: p("أُنجزت آخر 30 يوماً", "Done in 30 days"),
      cell: (row) => number(row.done),
    },
    {
      key: "onTime",
      header: p("في موعدها", "On time"),
      cell: (row) =>
        row.withDay === 0
          ? "—"
          : p(
              `${number(row.onTime)} من ${number(row.withDay)}`,
              `${row.onTime} of ${row.withDay}`,
            ),
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => (
        <Button
          disabled={row.open === 0}
          onClick={() => onShow(row.id)}
          size="sm"
          variant="secondary"
        >
          {p("عرض المهام", "Show the tasks")}
        </Button>
      ),
    },
  ];
  return (
    <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
      <DataTable
        columns={columns}
        empty={
          <EmptyState
            description={p(
              "لا موظف في هذا الفرع يملك قسم المهام. تضبطه من الأدوار والصلاحيات.",
              "Nobody at this branch has team tasks. Roles and permissions sets it.",
            )}
            icon={<AppIcon name="tasks" variant="tile" />}
            title={p("لا أحد في القائمة", "Nobody to compare")}
          />
        }
        isArabic={isArabic}
        label={p("مهام الفريق حسب الموظف", "Team tasks by staff member")}
        rowKey={(row) => row.id}
        rows={rows}
      />
    </div>
  );
}
