import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import {
  Button,
  SelectField,
  StatusBadge,
  TextField,
} from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import {
  EmptyState,
  InlineAlert,
  PageHeader,
} from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { notify } from "../../shared/ui/Toast";
import { downloadText } from "../hr/attendanceCsv";
import { isoDay, query } from "../hr/hrShared";
import type { MemberName } from "../members/MemberSearch";
import FeedbackCase from "./FeedbackCase";
import { FeedbackAnalytics, FeedbackCards } from "./FeedbackFigures";
import FeedbackForm from "./FeedbackForm";
import {
  CATEGORIES,
  CATEGORY_KEYS,
  KINDS,
  KIND_KEYS,
  STATUSES,
  dayText,
  feedbackCsv,
  feedbackError,
  fromWhom,
  momentText,
  say,
  takeFeedbackVisit,
  type FeedbackRow,
  type Page,
  type StaffChoice,
} from "./feedbackShared";

// CARE-01: Club management → Complaints and suggestions. Whoever meets members records one and follows their own; the
// branch's list, its figures and its answers are the manager's. Linked to the rest of the app: the member's file lists
// theirs and records one, the bell opens the page, and guests' visit ratings show in the analytics. Settings → Staff and
// permissions → Customise complaints and suggestions hides any part.

type View = "list" | "analytics";
type Show = "open" | "mine" | "closed" | "all";
type Props = { isArabic: boolean; onOpenSettings?: () => void };

const PAGE_SIZE = 20;
const EXPORT_PAGE = 100;
const EXPORT_MOST = 2000;
const NO_FILTERS = {
  kind: "",
  category: "",
  priority: "",
  assignedTo: "",
  overdue: "",
  from: "",
  to: "",
};

export default function FeedbackPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("feedback");
  const canCreate = auth.hasPermission("feedback.create");
  const canManage = auth.hasPermission("feedback.manage");
  const seesBranch = auth.hasPermission("feedback.read") || canManage;
  const canRecord = canCreate && isShown(layout, "buttons", "record");

  const [visit] = useState(takeFeedbackVisit);
  const [open, setOpen] = useState<string | null>(
    visit && "open" in visit ? visit.open : null,
  );
  const [recording, setRecording] = useState<{
    member: MemberName | null;
  } | null>(visit && "member" in visit ? { member: visit.member } : null);
  const [version, setVersion] = useState(0);
  const views = (["list", "analytics"] as const).filter(
    (v) =>
      v === "list" || (seesBranch && isShown(layout, "columns", "analytics")),
  );
  const [chosenView, setView] = useState<View>("list");
  const view = views.includes(chosenView) ? chosenView : "list";

  // Whom a case can be about or given to. Without the list the forms still save, only with nobody to choose.
  const [staff, setStaff] = useState<StaffChoice[]>([]);
  useEffect(() => {
    if (!branchId) return;
    let active = true;
    setStaff([]);
    apiRequest<StaffChoice[]>(`/feedback/staff${query({ branchId })}`)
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
  // A case belongs to its branch, so another branch starts at the list.
  const branch = useRef(branchId);
  useEffect(() => {
    if (branch.current === branchId) return;
    if (branch.current !== null) {
      setOpen(null);
      setRecording(null);
    }
    branch.current = branchId;
  }, [branchId]);

  return (
    <div className="space-y-5">
      <PageHeader
        actions={
          onOpenSettings && (
            <Button onClick={onOpenSettings} variant="secondary">
              {p("تخصيص الصفحة", "Customise the page")}
            </Button>
          )
        }
        description={p(
          "ما يقوله الأعضاء والزوار، ومن يتابعه، وكيف رددنا عليه.",
          "What members and visitors say, who follows it up, and how it was answered.",
        )}
        eyebrow={p("إدارة النادي", "Club management")}
        icon="suggestions"
        title={p("الشكاوى والمقترحات", "Complaints and suggestions")}
      />
      {!branchId ? (
        <EmptyState
          description={p(
            "لكل فرع شكاواه ومقترحاته.",
            "Each branch has its own complaints and suggestions.",
          )}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      ) : open ? (
        <FeedbackCase
          caseId={open}
          isArabic={isArabic}
          key={open}
          layout={layout}
          onBack={() => setOpen(null)}
          onChanged={() => setVersion((v) => v + 1)}
          staff={staff}
        />
      ) : (
        <>
          {views.length > 1 && (
            <div
              aria-label={p("العرض", "View")}
              className="view-switch flex w-fit flex-wrap rounded-lg border border-slate-200 p-1"
              role="group"
            >
              {views.map((v) => (
                <button
                  aria-pressed={view === v}
                  className={`rounded-md px-3 py-1 text-xs font-bold ${view === v ? "bg-slate-900 text-white" : "text-slate-600"}`}
                  key={v}
                  onClick={() => setView(v)}
                  type="button"
                >
                  {v === "list"
                    ? p("القائمة", "List")
                    : p("التحليلات", "Analytics")}
                </button>
              ))}
            </div>
          )}
          {view === "analytics" ? (
            <FeedbackAnalytics
              branchId={branchId}
              isArabic={isArabic}
              key={branchId}
              version={version}
            />
          ) : (
            <>
              {seesBranch && isShown(layout, "columns", "figures") && (
                <FeedbackCards
                  branchId={branchId}
                  isArabic={isArabic}
                  key={`cards-${branchId}`}
                  version={version}
                />
              )}
              <FeedbackList
                branchId={branchId}
                canExport={seesBranch && isShown(layout, "buttons", "export")}
                isArabic={isArabic}
                key={branchId}
                moreFilters={isShown(layout, "columns", "moreFilters")}
                onOpen={setOpen}
                onRecord={
                  canRecord ? () => setRecording({ member: null }) : undefined
                }
                seesBranch={seesBranch}
                staff={staff}
                version={version}
              />
            </>
          )}
        </>
      )}
      {branchId && recording && canCreate && (
        <FeedbackForm
          branchId={branchId}
          canManage={canManage}
          isArabic={isArabic}
          layout={layout}
          member={recording.member}
          onClose={() => setRecording(null)}
          onSaved={(row) => {
            setRecording(null);
            setVersion((v) => v + 1);
            setOpen(row.id);
            notify(
              p(
                `سُجّلت برقم ${row.feedbackNo}.`,
                `Recorded as number ${row.feedbackNo}.`,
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

function FeedbackList({
  branchId,
  seesBranch,
  staff,
  moreFilters,
  canExport,
  isArabic,
  version,
  onOpen,
  onRecord,
}: {
  branchId: string;
  seesBranch: boolean;
  staff: readonly StaffChoice[];
  moreFilters: boolean;
  canExport: boolean;
  isArabic: boolean;
  version: number;
  onOpen: (id: string) => void;
  onRecord?: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [show, setShow] = useState<Show>("open");
  const [search, setSearch] = useState("");
  const [words, setWords] = useState("");
  const [filters, setFilters] = useState(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<FeedbackRow> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const turn = useRef(0);
  const narrow = (next: Partial<typeof NO_FILTERS>) => {
    setFilters((f) => ({ ...f, ...next }));
    setPage(1);
  };
  const used = moreFilters ? filters : NO_FILTERS;
  const activeFilters = Object.values(used).filter(Boolean).length;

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
      apiRequest<Page<FeedbackRow>>(
        `/feedback${query({ branchId, view: show, q: words, ...(moreFilters ? filters : {}), page: String(wanted), pageSize: String(size) })}`,
      ),
    [branchId, show, words, filters, moreFilters],
  );
  const load = useCallback(async () => {
    const mine = (turn.current += 1);
    setLoading(true);
    try {
      const answer = await read(page, PAGE_SIZE);
      if (mine !== turn.current) return;
      setData(answer);
      setError(null);
    } catch (reason) {
      if (mine === turn.current)
        setError(
          feedbackError(
            reason,
            isArabic,
            isArabic ? "تعذر تحميل القائمة." : "Could not load the list.",
          ),
        );
    } finally {
      if (mine === turn.current) setLoading(false);
    }
  }, [read, page, isArabic, version]);
  useEffect(() => {
    void load();
  }, [load]);

  // Every row of the list as it is filtered now, not only the page on the screen.
  async function download() {
    setExporting(true);
    try {
      const rows: FeedbackRow[] = [];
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
        `complaints-and-suggestions-${isoDay(new Date())}.csv`,
        feedbackCsv(rows, isArabic),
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
        feedbackError(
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

  const columns: DataTableColumn<FeedbackRow>[] = [
    {
      key: "case",
      header: p("الملاحظة", "Case"),
      cell: (row) => (
        <span className="block max-w-md">
          <span className="flex flex-wrap items-center gap-2 font-bold">
            {say(KINDS[row.kind], isArabic)} #{row.feedbackNo}
            {row.priority === "URGENT" && (
              <StatusBadge status="URGENT" tone="danger">{p("عاجلة", "Urgent")}</StatusBadge>
            )}
          </span>
          <span className="line-clamp-2 text-sm text-slate-600" dir="auto">
            {row.details}
          </span>
        </span>
      ),
    },
    {
      key: "from",
      header: p("من", "From"),
      cell: (row) => (
        <span>
          <span className="block font-semibold">{fromWhom(row, isArabic)}</span>
          <span className="block text-xs text-slate-500">
            {momentText(row.createdAt, isArabic)}
          </span>
        </span>
      ),
    },
    {
      key: "category",
      header: p("التصنيف", "Category"),
      cell: (row) => say(CATEGORIES[row.category], isArabic),
    },
    {
      key: "assignee",
      header: p("المسؤول", "Handled by"),
      cell: (row) => (
        <span>
          <span className="block">
            {row.assignedTo?.name ?? p("لم يُحدد", "Nobody yet")}
          </span>
          {row.dueOn && !row.closedAt && (
            <span
              className={`block text-xs ${row.overdue ? "font-bold text-rose-700" : "text-slate-500"}`}
            >
              {row.overdue
                ? p("تأخر الرد منذ", "Was due on")
                : p("الرد قبل", "Answer by")}{" "}
              {dayText(row.dueOn, isArabic)}
            </span>
          )}
        </span>
      ),
    },
    {
      key: "status",
      header: p("الحالة", "Status"),
      cell: (row) => (
        <StatusBadge status={row.status} tone={STATUSES[row.status].tone}>
          {say(STATUSES[row.status], isArabic)}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => (
        <Button onClick={() => onOpen(row.id)} size="sm" variant="secondary">
          {p("فتح", "Open")}
        </Button>
      ),
    },
  ];
  const total = data?.total ?? 0;
  const filtered = Boolean(words) || activeFilters > 0;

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
      {!seesBranch && (
        <p className="text-sm text-slate-500">
          {p(
            "ترى هنا ما سجّلته وما أُسند إليك.",
            "You see here what you recorded and what was given to you.",
          )}
        </p>
      )}
      <FilterBar
        activeCount={activeFilters}
        label={p("تصفية الشكاوى والمقترحات", "Filter the cases")}
        onReset={() => narrow(NO_FILTERS)}
        resetLabel={p("مسح التصفية", "Clear the filters")}
      >
        <SearchField
          clearLabel={p("مسح البحث", "Clear the search")}
          label={p("بحث", "Search")}
          onChange={setSearch}
          placeholder={p(
            "الرقم أو النص أو الاسم أو الهاتف",
            "Number, text, name or phone",
          )}
          showLabel
          value={search}
        />
        <SelectField
          label={p("المعروض", "Show")}
          onChange={(e) => {
            setShow(e.target.value as Show);
            setPage(1);
          }}
          value={show}
        >
          <option value="open">{p("المفتوحة", "Open")}</option>
          <option value="mine">{p("المسندة إليّ", "Given to me")}</option>
          <option value="closed">{p("المغلقة", "Closed")}</option>
          <option value="all">{p("الكل", "All")}</option>
        </SelectField>
        {moreFilters && (
          <>
            <SelectField
              label={p("النوع", "Kind")}
              onChange={(e) => narrow({ kind: e.target.value })}
              value={filters.kind}
            >
              <option value="">{p("الكل", "All")}</option>
              {KIND_KEYS.map((key) => (
                <option key={key} value={key}>
                  {say(KINDS[key], isArabic)}
                </option>
              ))}
            </SelectField>
            <SelectField
              label={p("التصنيف", "Category")}
              onChange={(e) => narrow({ category: e.target.value })}
              value={filters.category}
            >
              <option value="">{p("الكل", "All")}</option>
              {CATEGORY_KEYS.map((key) => (
                <option key={key} value={key}>
                  {say(CATEGORIES[key], isArabic)}
                </option>
              ))}
            </SelectField>
            <SelectField
              label={p("الأولوية", "Priority")}
              onChange={(e) => narrow({ priority: e.target.value })}
              value={filters.priority}
            >
              <option value="">{p("الكل", "All")}</option>
              <option value="URGENT">{p("عاجلة", "Urgent")}</option>
              <option value="NORMAL">{p("عادية", "Normal")}</option>
            </SelectField>
            {seesBranch && show !== "mine" && (
              <SelectField
                label={p("المسؤول", "Handled by")}
                onChange={(e) => narrow({ assignedTo: e.target.value })}
                value={filters.assignedTo}
              >
                <option value="">{p("الكل", "All")}</option>
                <option value="none">{p("بلا مسؤول", "Nobody yet")}</option>
                {staff
                  .filter((one) => one.canHandle)
                  .map((one) => (
                    <option key={one.id} value={one.id}>
                      {one.name}
                    </option>
                  ))}
              </SelectField>
            )}
            <SelectField
              label={p("موعد الرد", "Answer by")}
              onChange={(e) => narrow({ overdue: e.target.value })}
              value={filters.overdue}
            >
              <option value="">{p("الكل", "All")}</option>
              <option value="1">{p("المتأخرة", "Past their day")}</option>
            </SelectField>
            <TextField
              label={p("سُجّلت من", "Recorded from")}
              max={filters.to || undefined}
              onChange={(e) => narrow({ from: e.target.value })}
              type="date"
              value={filters.from}
            />
            <TextField
              label={p("سُجّلت إلى", "Recorded to")}
              min={filters.from || undefined}
              onChange={(e) => narrow({ to: e.target.value })}
              type="date"
              value={filters.to}
            />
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
        {onRecord && (
          <Button onClick={onRecord}>
            {p("شكوى أو مقترح جديد", "New complaint or suggestion")}
          </Button>
        )}
      </FilterBar>
      <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
        <DataTable
          columns={columns}
          empty={
            <EmptyState
              action={
                onRecord && !filtered ? (
                  <Button onClick={onRecord}>
                    {p("تسجيل أول واحدة", "Record one")}
                  </Button>
                ) : undefined
              }
              description={
                filtered
                  ? p(
                      "جرّب كلمة أخرى أو غيّر المعروض.",
                      "Try other words or change what is shown.",
                    )
                  : show === "mine"
                    ? p(
                        "لا شيء ينتظرك الآن.",
                        "Nothing is waiting for you now.",
                      )
                    : p(
                        "ما يقوله الأعضاء يُسجّل هنا، ثم يُسند ويُرد عليه.",
                        "What members say is recorded here, given to somebody and answered.",
                      )
              }
              icon={<AppIcon name="suggestions" variant="tile" />}
              title={p("لا شكاوى ولا مقترحات", "No complaints or suggestions")}
            />
          }
          isArabic={isArabic}
          label={p("الشكاوى والمقترحات", "Complaints and suggestions")}
          loading={loading}
          pagination={{
            page,
            pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
            total,
            onPage: setPage,
          }}
          rowKey={(row) => row.id}
          rows={data?.items ?? []}
        />
      </div>
    </div>
  );
}
