import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import AppIcon from "../../shared/ui/AppIcon";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import { Button, SelectField, StatusBadge } from "../../shared/ui/Controls";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
} from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { Monogram } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { downloadText } from "../hr/attendanceCsv";
import { isoDay, query } from "../hr/hrShared";
import {
  GROUPS,
  REPEATS,
  STATUSES,
  byDay,
  doneText,
  dueText,
  momentText,
  numberText,
  say,
  setStatus,
  stepsLeft,
  taskError,
  tasksCsv,
  type StaffChoice,
  type TaskPage,
  type TaskRow,
} from "./tasksShared";

// TASKS-01: the list, under the headings of its days, with a tick that finishes a task where it stands.
export type Show = "mine" | "team" | "open" | "closed" | "all";
const PAGE_SIZE = 20;
const EXPORT_PAGE = 100;
const EXPORT_MOST = 2000;
const NO_FILTERS = { due: "", priority: "", repeating: "" };

type Props = {
  branchId: string;
  seesBranch: boolean;
  staff: readonly StaffChoice[];
  show: Show;
  onShow: (show: Show) => void;
  /** Whose tasks: a staff member, "none", or everybody's (""). */
  person: string;
  onPerson: (id: string) => void;
  moreFilters: boolean;
  canExport: boolean;
  isArabic: boolean;
  version: number;
  onOpen: (id: string) => void;
  onAdd?: () => void;
  onChanged: () => void;
};

export default function TaskList({
  branchId,
  seesBranch,
  staff,
  show,
  onShow,
  person,
  onPerson,
  moreFilters,
  canExport,
  isArabic,
  version,
  onOpen,
  onAdd,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [search, setSearch] = useState("");
  const [words, setWords] = useState("");
  const [filters, setFilters] = useState(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<TaskPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  // On a phone the filters wait behind a button, so the tasks themselves come first.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const turn = useRef(0);
  const narrow = (next: Partial<typeof NO_FILTERS>) => {
    setFilters((f) => ({ ...f, ...next }));
    setPage(1);
  };
  // One's own list and the free one already say whose they are.
  const picksPerson = seesBranch && show !== "mine" && show !== "team";
  const whose = picksPerson ? person : "";
  const due = show === "closed" ? "" : filters.due;
  const active =
    (whose ? 1 : 0) +
    (moreFilters
      ? [due, filters.priority, filters.repeating].filter(Boolean).length
      : 0);

  // The server is asked once typing rests.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setWords(search.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const read = useCallback(
    (wanted: number, size: number) =>
      apiRequest<TaskPage>(
        `/tasks${query({ branchId, view: show, q: words, assignedTo: whose, ...(moreFilters ? { ...filters, due } : {}), page: String(wanted), pageSize: String(size) })}`,
      ),
    [branchId, show, words, whose, filters, due, moreFilters],
  );
  const load = useCallback(async () => {
    const mine = (turn.current += 1);
    setLoading(true);
    try {
      const answer = await read(page, PAGE_SIZE);
      if (mine !== turn.current) return;
      // The last task of the last page was finished, so the page before it is the last one now.
      const last = Math.max(1, Math.ceil(answer.total / PAGE_SIZE));
      if (page > last) {
        setPage(last);
        return;
      }
      setData(answer);
      setError(null);
    } catch (reason) {
      if (mine === turn.current)
        setError(
          taskError(
            reason,
            isArabic,
            isArabic ? "تعذر تحميل المهام." : "Could not load the tasks.",
          ),
        );
    } finally {
      if (mine === turn.current) setLoading(false);
    }
  }, [read, page, isArabic, version]);
  useEffect(() => {
    void load();
  }, [load]);

  async function finish(row: TaskRow) {
    if (finishing) return;
    const left = stepsLeft(row, isArabic);
    if (left && !(await askConfirm(left))) return;
    setFinishing(row.id);
    try {
      notify(doneText(await setStatus(row.id, "DONE"), isArabic), {
        tone: "success",
      });
    } catch (reason) {
      notify(
        taskError(
          reason,
          isArabic,
          p("تعذر إنهاء المهمة.", "Could not finish the task."),
        ),
        { tone: "error" },
      );
    } finally {
      setFinishing(null);
      onChanged();
    }
  }

  // Every row of the list as it is filtered now, not only the page on the screen.
  async function download() {
    setExporting(true);
    try {
      const rows: TaskRow[] = [];
      let total = 0;
      for (let next = 1; ; next += 1) {
        const answer = await read(next, EXPORT_PAGE);
        rows.push(...answer.items);
        total = answer.total;
        if (
          answer.items.length < EXPORT_PAGE ||
          rows.length >= total ||
          rows.length >= EXPORT_MOST
        )
          break;
      }
      downloadText(
        `team-tasks-${isoDay(new Date())}.csv`,
        tasksCsv(rows, isArabic),
      );
      if (rows.length < total)
        notify(
          p(
            `الملف فيه أول ${rows.length} من ${total}. ضيّق التصفية لتنزيل الباقي.`,
            `The file holds the first ${rows.length} of ${total}. Narrow the filters for the rest.`,
          ),
          { tone: "warning" },
        );
    } catch (reason) {
      notify(
        taskError(
          reason,
          isArabic,
          p("تعذر تنزيل الملف.", "Could not download the file."),
        ),
        { tone: "error" },
      );
    } finally {
      setExporting(false);
    }
  }

  const today = isoDay(new Date());
  const rows = data?.items ?? [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = Boolean(words) || active > 0;
  const work = show !== "closed" && show !== "all";
  const groups = work
    ? byDay(rows, today).map((one) => ({
        key: one.group as string,
        heading: say(GROUPS[one.group], isArabic),
        late: one.group === "overdue",
        rows: one.rows,
      }))
    : rows.length > 0
      ? [{ key: "rows", heading: null, late: false, rows }]
      : [];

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
      <FilterBar
        activeCount={active}
        label={p("البحث في المهام", "Search the tasks")}
        onReset={() => {
          narrow(NO_FILTERS);
          onPerson("");
        }}
        resetLabel={p("مسح التصفية", "Clear the filters")}
      >
        <SearchField
          clearLabel={p("مسح البحث", "Clear the search")}
          label={p("بحث", "Search")}
          onChange={setSearch}
          placeholder={p(
            "الرقم أو كلمة من المهمة",
            "Number, or a word of the task",
          )}
          showLabel
          value={search}
        />
        <SelectField
          label={p("المعروض", "Show")}
          name="show"
          onChange={(e) => {
            onShow(e.target.value as Show);
            setPage(1);
          }}
          value={show}
        >
          <option value="mine">{p("مهامي", "Mine")}</option>
          <option value="team">
            {p("تنتظر من يأخذها", "Waiting to be taken")}
          </option>
          <option value="open">
            {seesBranch
              ? p("كل المفتوحة", "All open")
              : p("المفتوحة التي أراها", "Open ones I see")}
          </option>
          <option value="closed">{p("المنتهية", "Closed")}</option>
          <option value="all">{p("الكل", "All")}</option>
        </SelectField>
        {(picksPerson || moreFilters || canExport) && (
          <Button
            aria-expanded={filtersOpen}
            className="md:hidden"
            onClick={() => setFiltersOpen(!filtersOpen)}
            variant="secondary"
          >
            {filtersOpen
              ? p("إخفاء التصفية", "Hide the filters")
              : active > 0
                ? p(
                    `المزيد من التصفية (${numberText(active, true)})`,
                    `More filters (${active})`,
                  )
                : p("المزيد من التصفية", "More filters")}
          </Button>
        )}
        <div
          className={`${filtersOpen ? "grid gap-3" : "hidden"} md:contents md:[&>*]:min-w-40`}
        >
          {picksPerson && (
            <SelectField
              label={p("الموظف", "Staff member")}
              name="person"
              onChange={(e) => {
                onPerson(e.target.value);
                setPage(1);
              }}
              value={person}
            >
              <option value="">{p("الكل", "Everybody")}</option>
              <option value="none">{p("بلا موظف", "Nobody yet")}</option>
              {staff.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </SelectField>
          )}
          {moreFilters && (
            <>
              {show !== "closed" && (
                <SelectField
                  label={p("الموعد", "Due")}
                  onChange={(e) => narrow({ due: e.target.value })}
                  value={filters.due}
                >
                  <option value="">{p("الكل", "Any day")}</option>
                  <option value="overdue">{p("المتأخرة", "Overdue")}</option>
                  <option value="today">{p("اليوم", "Today")}</option>
                  <option value="week">
                    {p("خلال سبعة أيام", "Within seven days")}
                  </option>
                </SelectField>
              )}
              <SelectField
                label={p("الأولوية", "Priority")}
                onChange={(e) => narrow({ priority: e.target.value })}
                value={filters.priority}
              >
                <option value="">{p("الكل", "All")}</option>
                <option value="URGENT">{p("عاجلة", "Urgent")}</option>
                <option value="NORMAL">{p("عادية", "Normal")}</option>
              </SelectField>
              <SelectField
                label={p("التكرار", "Repeats")}
                onChange={(e) => narrow({ repeating: e.target.value })}
                value={filters.repeating}
              >
                <option value="">{p("الكل", "All")}</option>
                <option value="1">{p("المتكررة فقط", "Repeating only")}</option>
              </SelectField>
            </>
          )}
          {canExport && (
            <Button
              disabled={total === 0}
              loading={exporting}
              onClick={() => void download()}
              variant="secondary"
            >
              {p("تنزيل CSV", "Download CSV")}
            </Button>
          )}
        </div>
      </FilterBar>
      <div
        aria-busy={loading}
        className={
          // An empty list draws its own frame.
          data && rows.length === 0
            ? ""
            : "rounded-ui-card border border-border-default bg-surface p-2 sm:p-4"
        }
      >
        {!data && loading ? (
          <LoadingState label={p("جارٍ تحميل المهام…", "Loading the tasks…")} />
        ) : rows.length === 0 ? (
          <EmptyState
            action={
              onAdd && !filtered ? (
                <Button onClick={onAdd}>
                  {p("كتابة مهمة", "Write a task")}
                </Button>
              ) : undefined
            }
            description={
              filtered
                ? p(
                    "جرّب كلمة أخرى أو غيّر التصفية.",
                    "Try other words or change the filters.",
                  )
                : show === "mine"
                  ? p("لا شيء ينتظرك الآن.", "Nothing is waiting for you now.")
                  : show === "team"
                    ? p(
                        "كل المهام المفتوحة لها من ينفذها.",
                        "Every open task has somebody.",
                      )
                    : p(
                        "اكتب مهمة وأسندها إلى موظف، أو اتركها لمن يأخذها.",
                        "Write a task and give it to somebody, or leave it to whoever takes it.",
                      )
            }
            icon={<AppIcon name="tasks" variant="tile" />}
            title={p("لا مهام هنا", "No tasks here")}
          />
        ) : (
          groups.map((group) => (
            <Fragment key={group.key}>
              {group.heading && (
                <h2
                  className={`px-2 pt-3 pb-1 text-sm font-extrabold ${group.late ? "text-rose-700" : "text-slate-700"}`}
                >
                  {group.heading}
                </h2>
              )}
              <ul className="divide-y divide-slate-100">
                {group.rows.map((row) => (
                  <TaskLine
                    busy={finishing !== null}
                    isArabic={isArabic}
                    key={row.id}
                    onFinish={() => void finish(row)}
                    onOpen={() => onOpen(row.id)}
                    row={row}
                    showPerson={show !== "mine"}
                    today={today}
                  />
                ))}
              </ul>
            </Fragment>
          ))
        )}
        {pages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-3 text-sm">
            <span className="text-slate-500">
              {p(
                `صفحة ${numberText(page, true)} من ${numberText(pages, true)}`,
                `Page ${page} of ${pages}`,
              )}
            </span>
            <span className="flex gap-2">
              <Button
                disabled={page <= 1 || loading}
                onClick={() => setPage(page - 1)}
                size="sm"
                variant="secondary"
              >
                {p("السابق", "Previous")}
              </Button>
              <Button
                disabled={page >= pages || loading}
                onClick={() => setPage(page + 1)}
                size="sm"
                variant="secondary"
              >
                {p("التالي", "Next")}
              </Button>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function TaskLine({
  row,
  today,
  showPerson,
  busy,
  isArabic,
  onOpen,
  onFinish,
}: {
  row: TaskRow;
  today: string;
  showPerson: boolean;
  busy: boolean;
  isArabic: boolean;
  onOpen: () => void;
  onFinish: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const closed = row.closedAt !== null;
  const facts = [
    row.closedAt
      ? momentText(row.closedAt, isArabic)
      : dueText(row, today, isArabic),
    row.repeat === "NONE" ? null : say(REPEATS[row.repeat], isArabic),
    row.steps.total > 0
      ? p(
          `الخطوات ${numberText(row.steps.done, true)} من ${numberText(row.steps.total, true)}`,
          `${row.steps.done} of ${row.steps.total} steps`,
        )
      : null,
    row.member?.fullName ?? null,
  ].filter((fact): fact is string => fact !== null);
  return (
    <li className="flex items-start gap-3 p-2">
      {!closed && (
        <input
          aria-label={p(`إنهاء: ${row.title}`, `Finish: ${row.title}`)}
          checked={false}
          className="mt-1.5 shrink-0"
          disabled={!row.canWork || busy}
          onChange={onFinish}
          type="checkbox"
        />
      )}
      <button
        className="min-w-0 flex-1 rounded-xl p-1 text-start hover:bg-slate-50"
        onClick={onOpen}
        type="button"
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-bold" dir="auto">
            {row.title}
          </span>
          {row.priority === "URGENT" && !closed && (
            <StatusBadge status="URGENT" tone="danger">
              {p("عاجلة", "Urgent")}
            </StatusBadge>
          )}
          {row.status !== "TODO" && (
            <StatusBadge status={row.status} tone={STATUSES[row.status].tone}>
              {say(STATUSES[row.status], isArabic)}
            </StatusBadge>
          )}
        </span>
        <span
          className={`block text-xs ${row.overdue ? "font-bold text-rose-700" : "text-slate-500"}`}
        >
          {facts.join(" · ")}
        </span>
      </button>
      {showPerson && (
        <span className="flex min-h-9 shrink-0 items-center gap-2 pt-1 text-xs font-semibold text-slate-600">
          {row.assignedTo ? (
            <>
              <Monogram
                id={row.assignedTo.id}
                name={row.assignedTo.name ?? "?"}
                size="sm"
              />
              <span className="hidden sm:inline">{row.assignedTo.name}</span>
              <span className="sr-only sm:hidden">{row.assignedTo.name}</span>
            </>
          ) : (
            p("لمن يأخذها", "Free")
          )}
        </span>
      )}
    </li>
  );
}
