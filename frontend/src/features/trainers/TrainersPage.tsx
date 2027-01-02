import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { formatDate } from "../../shared/formatters";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge, TextField } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import {
  EmptyState,
  InlineAlert,
  PageHeader,
  Panel,
} from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { LevelBar, Monogram } from "../../shared/ui/Shapes";
import { Download } from "../../shared/ui/solidGlyphs";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import {
  TRAINER_TARGET_READERS,
  goToTrainerTargets,
} from "../trainerTargets/trainerTargetsShared";
import MissedSessionsView from "./MissedSessionsView";
import ScheduleView from "./ScheduleView";
import TrainerMembersPanel from "./TrainerMembersPanel";
import TrainersHoursView from "./TrainersHoursView";
import TrainersTodayView from "./TrainersTodayView";
import { trainerFileHash } from "./trainerFile";
import {
  compareCsv,
  soldLabel,
  findSessions,
  sessionsCsv,
  sourceText,
  type CompareAnswer,
  type CompareRow,
  type LoadAnswer,
  type SessionRow,
  type SessionsAnswer,
  type TrainerLoad,
} from "./trainersDesk";

// TRN-TEAM-01: the trainers of the branch, seen together: how many members each one has and who has no trainer, the
// sessions recorded, and the trainers compared. Members move from one trainer to another here, many at once.
// Settings → Staff and access → Customise the trainers page hides a view, the move or the download.

// TRN-FILE-01: each trainer's day, the schedule, the missed sessions and the busy hours load themselves; the three views
// of TRN-TEAM-01 are read here. A trainer's name opens their file.
type DeskView = "load" | "sessions" | "compare";
type View = DeskView | "today" | "schedule" | "missed" | "hours";
type Answer =
  | { view: "load"; data: LoadAnswer }
  | { view: "sessions"; data: SessionsAnswer }
  | { view: "compare"; data: CompareAnswer };
type Props = { isArabic: boolean; onOpenSettings?: () => void };

const VIEWS: Record<View, { ar: string; en: string }> = {
  load: { ar: "الأعضاء والعبء", en: "Members and load" },
  today: { ar: "اليوم", en: "Today" },
  schedule: { ar: "الجدول", en: "Schedule" },
  sessions: { ar: "سجل الجلسات", en: "Sessions" },
  missed: { ar: "الفائتة", en: "Missed" },
  hours: { ar: "أوقات الازدحام", en: "Busy hours" },
  compare: { ar: "مقارنة المدربين", en: "Trainers compared" },
};
const VIEW_KEYS: View[] = [
  "load",
  "today",
  "schedule",
  "sessions",
  "missed",
  "hours",
  "compare",
];
const isDesk = (view: View): view is DeskView =>
  view === "load" || view === "sessions" || view === "compare";
const HAS_PERIOD: View[] = ["sessions", "missed", "hours", "compare"];
const isoToday = () => new Date().toLocaleDateString("en-CA");

export default function TrainersPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("trainers");
  const views = VIEW_KEYS.filter((key) => isShown(layout, "columns", key));
  const [chosen, setChosen] = useState<View>("load");
  const view = views.includes(chosen) ? chosen : views[0];
  const [from, setFrom] = useState(() => `${isoToday().slice(0, 7)}-01`);
  const [to, setTo] = useState(isoToday);
  const [words, setWords] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The trainer whose members are open; null for the members who have none, undefined when nothing is open.
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const version = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      if (!branchId || !view || !isDesk(view)) {
        setLoading(false);
        return;
      }
      if (view !== "load" && (!from || !to || from > to)) return;
      const mine = quiet ? version.current : ++version.current;
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      try {
        const data = await apiRequest<unknown>(
          `/trainers/${view}${query({ branchId, ...(view === "load" ? {} : { from, to }) })}`,
        );
        if (mine !== version.current) return;
        setAnswer({ view, data } as Answer);
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine !== version.current) return;
        setAnswer(null);
        setError(
          reason instanceof ApiError
            ? reason.message
            : p("تعذر تحميل الصفحة.", "Could not load the page."),
        );
      } finally {
        if (!quiet && mine === version.current) setLoading(false);
      }
    },
    [branchId, view, from, to, isArabic],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(() => load(true), { enabled: !loading });

  // The answer of the view left a moment ago is never drawn as the one just chosen.
  const shown = answer && answer.view === view ? answer : null;
  const loadData = shown?.view === "load" ? shown.data : null;
  const sessions =
    shown?.view === "sessions" ? findSessions(shown.data.rows, words) : [];
  const compared = shown?.view === "compare" ? shown.data.rows : [];
  const renewalsMarked =
    shown?.view === "compare" && shown.data.renewalsMarked;
  const most = Math.max(1, ...compared.map((row) => row.sessions));
  const openTrainer = loadData?.trainers.find((row) => row.id === open);
  // The trainers stay known when another view is open.
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  if (loadData && loadData.trainers !== people) setPeople(loadData.trainers);
  const opensFile = ["profile", "schedule", "report"].some((key) =>
    isShown(layout, "columns", key),
  );

  const trainerName = (id: string | null, name: string | null) =>
    name ? (
      <span className="person-name">
        <Monogram id={id ?? undefined} name={name} />
        {id && opensFile ? (
          <a
            className="font-bold text-indigo-700 underline"
            href={trainerFileHash(id)}
          >
            {name}
          </a>
        ) : (
          <span className="font-bold">{name}</span>
        )}
      </span>
    ) : (
      <span className="text-slate-400">{p("بلا مدرب", "No trainer")}</span>
    );

  const loadColumns: DataTableColumn<TrainerLoad>[] = [
    {
      key: "trainer",
      header: p("المدرب", "Trainer"),
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-2">
          {trainerName(row.id, row.name)}
          {!row.available && (
            <StatusBadge tone="warning">
              {p("لم يعد مدرباً هنا", "No longer a trainer here")}
            </StatusBadge>
          )}
        </span>
      ),
      sortValue: (row) => row.name,
    },
    {
      key: "load",
      header: p("الاشتراكات السارية", "Active subscriptions"),
      cell: (row) => (
        <span className="block min-w-28 tabular-nums">
          {p(
            `${row.activeMembers} من ${loadData?.capacity ?? 0}`,
            `${row.activeMembers} of ${loadData?.capacity ?? 0}`,
          )}
          <LevelBar
            kind="used"
            max={loadData?.capacity ?? 0}
            value={row.activeMembers}
          />
        </span>
      ),
      sortValue: (row) => row.activeMembers,
    },
    {
      key: "branch",
      header: p("في هذا الفرع", "In this branch"),
      cell: (row) => (
        <span className="tabular-nums">
          {row.branchMembers}
          {row.frozen > 0 && (
            <span className="block text-xs text-slate-500">
              {p(`منها ${row.frozen} مجمّد`, `${row.frozen} frozen`)}
            </span>
          )}
        </span>
      ),
      sortValue: (row) => row.branchMembers,
    },
    {
      key: "sessions",
      header: p("جلسات متبقية", "Sessions left"),
      cell: (row) => <span className="tabular-nums">{row.sessionsLeft}</span>,
      sortValue: (row) => row.sessionsLeft,
    },
    {
      key: "soon",
      header: p("تنتهي خلال 7 أيام", "Ending within 7 days"),
      cell: (row) => <span className="tabular-nums">{row.endingSoon}</span>,
      sortValue: (row) => row.endingSoon,
    },
    {
      key: "open",
      header: "",
      label: p("الأعضاء", "Members"),
      cell: (row) => (
        <Button
          aria-expanded={open === row.id}
          disabled={row.branchMembers === 0}
          onClick={() => setOpen(open === row.id ? undefined : row.id)}
          size="sm"
          variant="secondary"
        >
          {open === row.id
            ? p("إخفاء الأعضاء", "Hide members")
            : p("عرض الأعضاء", "Show members")}
        </Button>
      ),
    },
  ];
  const sessionColumns: DataTableColumn<SessionRow>[] = [
    {
      key: "date",
      header: p("التاريخ", "Date"),
      cell: (row) => (
        <span className="whitespace-nowrap">
          {formatDate(row.date, locale)}
        </span>
      ),
      sortValue: (row) => row.at,
    },
    {
      key: "trainer",
      header: p("المدرب", "Trainer"),
      cell: (row) => trainerName(row.trainerId, row.trainerName),
      sortValue: (row) => row.trainerName,
    },
    {
      key: "member",
      header: p("العضو", "Member"),
      cell: (row) => (
        <a
          className="font-bold text-indigo-700 underline"
          href={`#/members/${encodeURIComponent(row.member.id)}`}
        >
          {row.member.fullName}
        </a>
      ),
      sortValue: (row) => row.member.fullName,
    },
    {
      key: "plan",
      header: p("الباقة", "Package"),
      cell: (row) => row.plan,
      sortValue: (row) => row.plan,
    },
    {
      key: "source",
      header: p("كيف سُجّلت", "How"),
      cell: (row) => (
        <span>
          {sourceText(row.source, isArabic)}
          {row.recordedByName && (
            <span className="block text-xs text-slate-500">
              {row.recordedByName}
            </span>
          )}
        </span>
      ),
      sortValue: (row) => row.source,
    },
    {
      key: "state",
      header: p("الحالة", "Status"),
      cell: (row) =>
        row.reversed ? (
          <StatusBadge tone="danger">{p("أُلغيت", "Taken back")}</StatusBadge>
        ) : (
          <StatusBadge tone="success">{p("محسوبة", "Counted")}</StatusBadge>
        ),
      sortValue: (row) => Number(row.reversed),
    },
  ];
  const figure = (
    key: "members" | "takenBack" | "newSubscriptions" | "renewals",
    header: string,
  ): DataTableColumn<CompareRow> => ({
    key,
    header,
    cell: (row) => <span className="tabular-nums">{row[key]}</span>,
    sortValue: (row) => row[key],
  });
  const compareColumns: DataTableColumn<CompareRow>[] = [
    {
      key: "trainer",
      header: p("المدرب", "Trainer"),
      cell: (row) => trainerName(row.trainerId, row.trainerName),
      sortValue: (row) => row.trainerName,
    },
    {
      key: "sessions",
      header: p("الجلسات", "Sessions"),
      cell: (row) => (
        <span className="block min-w-28 font-bold tabular-nums">
          {row.sessions}
          <LevelBar kind="compare" max={most} value={row.sessions} />
        </span>
      ),
      sortValue: (row) => row.sessions,
    },
    figure("members", p("الأعضاء", "Members")),
    figure("takenBack", p("جلسات أُلغيت", "Taken back")),
    figure("newSubscriptions", soldLabel(renewalsMarked, isArabic)),
    ...(renewalsMarked ? [figure("renewals", p("تجديدات", "Renewals"))] : []),
  ];

  const empty = (title: string, description?: string) => (
    <EmptyState
      description={description}
      icon={<AppIcon name="trainerWorkspace" variant="tile" />}
      title={title}
    />
  );
  const longer = p("اختر فترة أطول.", "Choose a longer period.");

  function choose(key: View) {
    setChosen(key);
    setWords("");
    setOpen(undefined);
  }

  function download() {
    if (shown?.view === "sessions")
      downloadText(
        `trainer-sessions-${from}-${to}.csv`,
        sessionsCsv(sessions, isArabic),
      );
    else if (shown?.view === "compare")
      downloadText(
        `trainers-${from}-${to}.csv`,
        compareCsv(compared, renewalsMarked, isArabic),
      );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        actions={
          <>
            {TRAINER_TARGET_READERS.some((code) =>
              auth.hasPermission(code),
            ) && (
              <Button onClick={goToTrainerTargets} variant="secondary">
                {p("أهداف المدربين", "Trainers' targets")}
              </Button>
            )}
            {onOpenSettings && (
              <Button onClick={onOpenSettings} variant="secondary">
                {p("تخصيص الصفحة", "Customise the page")}
              </Button>
            )}
          </>
        }
        description={p(
          "أعضاء كل مدرب في هذا الفرع، وجدوله وجلساته، ونقل الأعضاء من مدرب إلى آخر.",
          "Each trainer's members in this branch, their schedule and sessions, and moving members from one trainer to another.",
        )}
        eyebrow={p("الموارد البشرية", "Human resources")}
        icon="trainerWorkspace"
        title={p("المدربون", "Trainers")}
      />

      {!view &&
        empty(
          p("لا شيء متاح هنا", "Nothing is open here"),
          p(
            "كل أجزاء الصفحة مخفية من الإعدادات.",
            "Every part of the page is hidden in Settings.",
          ),
        )}

      {view && (
        <>
          <div
            aria-label={p("العرض", "View")}
            className="view-switch flex w-fit flex-wrap rounded-lg border border-slate-200 p-1"
            role="group"
          >
            {views.map((key) => (
              <button
                aria-pressed={view === key}
                className={`rounded-md px-3 py-1 text-xs font-bold ${view === key ? "bg-slate-900 text-white" : "text-slate-600"}`}
                key={key}
                onClick={() => choose(key)}
                type="button"
              >
                {isArabic ? VIEWS[key].ar : VIEWS[key].en}
              </button>
            ))}
          </div>

          {HAS_PERIOD.includes(view) && (
            <FilterBar label={p("خيارات العرض", "View options")}>
              {view === "sessions" && (
                <SearchField
                  clearLabel={p("مسح البحث", "Clear search")}
                  label={p(
                    "ابحث باسم المدرب أو العضو",
                    "Search by trainer or member",
                  )}
                  onChange={setWords}
                  value={words}
                />
              )}
              <TextField
                label={p("من تاريخ", "From")}
                max={to || undefined}
                onChange={(event) => setFrom(event.target.value)}
                type="date"
                value={from}
              />
              <TextField
                label={p("إلى تاريخ", "To")}
                min={from || undefined}
                onChange={(event) => setTo(event.target.value)}
                type="date"
                value={to}
              />
              {isDesk(view) && isShown(layout, "buttons", "export") && (
                <Button
                  disabled={sessions.length + compared.length === 0}
                  onClick={download}
                  variant="secondary"
                >
                  <Download aria-hidden="true" className="h-4 w-4" />
                  {p("تنزيل", "Download")}
                </Button>
              )}
            </FilterBar>
          )}

          {error && (
            <InlineAlert
              action={
                <Button
                  onClick={() => void load()}
                  size="sm"
                  variant="secondary"
                >
                  {p("إعادة المحاولة", "Try again")}
                </Button>
              }
              message={error}
            />
          )}

          {loadData &&
            loadData.unassigned > 0 &&
            isShown(layout, "columns", "unassigned") && (
              <Panel className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm">
                  <strong className="tabular-nums">
                    {loadData.unassigned}
                  </strong>{" "}
                  {p(
                    "اشتراك فيه جلسات مدرب ولم يُحدد له مدرب.",
                    "subscriptions have trainer sessions and no trainer.",
                  )}
                </p>
                <Button
                  aria-expanded={open === null}
                  onClick={() => setOpen(open === null ? undefined : null)}
                  size="sm"
                  variant="secondary"
                >
                  {open === null ? p("إخفاء", "Hide") : p("عرضها", "Show them")}
                </Button>
              </Panel>
            )}

          {branchId && loadData && open !== undefined && (
            <TrainerMembersPanel
              branchId={branchId}
              canMove={isShown(layout, "buttons", "move")}
              capacity={loadData.capacity}
              isArabic={isArabic}
              key={open ?? "none"}
              onMoved={() => void load()}
              trainer={open === null ? null : (openTrainer ?? null)}
              trainerId={open}
              trainers={loadData.trainers.filter(
                (row) => row.available && row.id !== open,
              )}
            />
          )}

          {branchId && view === "today" && (
            <TrainersTodayView
              branchId={branchId}
              isArabic={isArabic}
              layout={layout}
            />
          )}
          {branchId && view === "schedule" && (
            <ScheduleView
              branchId={branchId}
              isArabic={isArabic}
              layout={layout}
            />
          )}
          {branchId && view === "missed" && (
            <MissedSessionsView
              branchId={branchId}
              from={from}
              isArabic={isArabic}
              layout={layout}
              to={to}
              trainers={people}
            />
          )}
          {branchId && view === "hours" && (
            <TrainersHoursView
              branchId={branchId}
              from={from}
              isArabic={isArabic}
              to={to}
              trainers={people}
            />
          )}

          {!error && isDesk(view) && (
            <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
              {view === "load" && (
                <DataTable
                  columns={loadColumns}
                  empty={empty(
                    p("لا مدربين في هذا الفرع", "No trainers in this branch"),
                    p(
                      "أضف موظفاً بدور مدرب من شاشة الموظفين.",
                      "Add a staff member with the trainer role on the staff screen.",
                    ),
                  )}
                  isArabic={isArabic}
                  key="load"
                  label={VIEWS.load[isArabic ? "ar" : "en"]}
                  loading={loading}
                  rowKey={(row) => row.id}
                  rows={loadData?.trainers ?? []}
                />
              )}
              {view === "sessions" && (
                <DataTable
                  columns={sessionColumns}
                  empty={empty(
                    p("لا جلسات في هذه الفترة", "No sessions in this period"),
                    words ? p("غيّر كلمة البحث.", "Change the search.") : longer,
                  )}
                  isArabic={isArabic}
                  key="sessions"
                  label={VIEWS.sessions[isArabic ? "ar" : "en"]}
                  loading={loading}
                  rowKey={(row) => row.id}
                  rows={sessions}
                />
              )}
              {view === "compare" && (
                <DataTable
                  columns={compareColumns}
                  empty={empty(
                    p(
                      "لا شيء للمقارنة في هذه الفترة",
                      "Nothing to compare in this period",
                    ),
                    longer,
                  )}
                  isArabic={isArabic}
                  key="compare"
                  label={VIEWS.compare[isArabic ? "ar" : "en"]}
                  loading={loading}
                  rowKey={(row) => row.trainerId ?? "none"}
                  rows={compared}
                />
              )}
            </div>
          )}
          {shown?.view === "sessions" && shown.data.truncated && (
            <p
              className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
              role="status"
            >
              {p(
                `يظهر أحدث ${shown.data.rows.length} من ${shown.data.count} جلسة. اختر فترة أقصر.`,
                `The latest ${shown.data.rows.length} of ${shown.data.count} sessions show. Choose a shorter period.`,
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
}
