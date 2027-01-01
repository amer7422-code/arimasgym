import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { formatNumber } from "../../shared/formatters";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { BackChevron, ForwardChevron } from "../../shared/ui/DirectionIcons";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  PageHeader,
  Panel,
} from "../../shared/ui/Primitives";
import { LevelBar, Monogram, ProgressRing } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import { localeOf, monthText, say, shiftMonth } from "../targets/targetsShared";
import CriteriaForm from "./CriteriaForm";
import MyReviews from "./MyReviews";
import {
  averageText,
  changeWords,
  outOfText,
  reviewError,
  reviewsCsv,
  stateWords,
  TOP_SCORE,
  type ReviewMonth,
  type ReviewMonthRow,
} from "./reviewsShared";
import ReviewWindow from "./ReviewWindow";

// REVIEWS-01: Staff → Team reviews. Each employee gets one review a month at each branch they work at: a score of 1 to 5
// for every item, beside what the app knows about that month. Whoever writes them sees everybody's; an employee sees their
// own once it is shared. Settings → Staff → Customise team reviews hides or requires any part.
type Props = { isArabic: boolean; onOpenSettings?: () => void };
/** How far back the arrows go. Writing stops earlier, which the server decides. */
const MONTHS_BACK = 24;

export default function ReviewsPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const n = (value: number) => formatNumber(value, localeOf(isArabic));
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("reviews");
  const writes = auth.hasPermission("hr.reviews.write");
  const team = writes || auth.hasPermission("hr.reviews.read");

  // Null is the branch's current month, whose name the server knows.
  const [month, setMonth] = useState<string | null>(null);
  const [data, setData] = useState<ReviewMonth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [person, setPerson] = useState<ReviewMonthRow | null>(null);
  const [editing, setEditing] = useState(false);
  const version = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      if (!branchId || !team) {
        setLoading(false);
        return;
      }
      const mine = quiet ? version.current : ++version.current;
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      try {
        const answer = await apiRequest<ReviewMonth>(
          `/hr/reviews${query({ branchId, month: month ?? undefined })}`,
        );
        if (mine !== version.current) return;
        setData(answer);
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine !== version.current) return;
        setError(
          reviewError(
            reason,
            isArabic,
            isArabic
              ? "تعذر تحميل تقييمات الفريق."
              : "Could not load the team's reviews.",
          ),
        );
      } finally {
        if (!quiet && mine === version.current) setLoading(false);
      }
    },
    [branchId, month, isArabic, team],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(() => load(true), {
    enabled: team && !loading && !person && !editing,
  });

  const thisMonth = data?.today.slice(0, 7);
  const shownMonth = month ?? data?.month;
  const first = thisMonth && shiftMonth(thisMonth, -MONTHS_BACK);
  const step = (by: number) => {
    if (shownMonth) setMonth(shiftMonth(shownMonth, by));
  };

  const openWords = (row: ReviewMonthRow): string | null => {
    if (row.state === "SHARED" || row.state === "READ") return p("فتح", "Open");
    if (row.own || !writes) return null;
    // A month too old to write in: its draft can still be read.
    if (!data?.can.write)
      return row.state === "DRAFT" ? p("فتح", "Open") : null;
    return row.state === "DRAFT"
      ? p("متابعة الكتابة", "Go on writing")
      : p("كتابة التقييم", "Write the review");
  };
  const columns: DataTableColumn<ReviewMonthRow>[] = [
    {
      key: "employee",
      header: p("الموظف", "Employee"),
      cell: (row) => (
        <span className="person-name">
          <Monogram
            id={row.employee.employeeProfileId}
            name={row.employee.fullName}
          />
          <span>
            <span className="font-bold">{row.employee.fullName}</span>
            {row.employee.title && (
              <span className="block text-xs text-slate-500">
                {row.employee.title}
              </span>
            )}
          </span>
        </span>
      ),
      sortValue: (row) => row.employee.fullName,
    },
    {
      key: "state",
      header: p("الحالة", "State"),
      cell: (row) => {
        const words = stateWords(row.state, row.own);
        return (
          <span>
            <StatusBadge status={row.state} tone={words.tone}>
              {say(words, isArabic)}
            </StatusBadge>
            {row.hasReply && (
              <span className="mt-1 block text-xs text-slate-500">
                {p("معه رد", "With a reply")}
              </span>
            )}
          </span>
        );
      },
    },
    {
      key: "average",
      header: p("المتوسط", "Average"),
      cell: (row) => {
        if (row.average === null) return "—";
        const change = changeWords(row.average, row.previousAverage, isArabic);
        return (
          <span className="block min-w-24">
            <span className="tabular-nums">
              {outOfText(row.average, isArabic)}
            </span>
            <LevelBar kind="compare" max={TOP_SCORE} value={row.average} />
            {change && (
              <span className="block text-xs text-slate-500">{change}</span>
            )}
          </span>
        );
      },
      sortValue: (row) => row.average,
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => {
        const words = openWords(row);
        return (
          words && (
            <Button
              aria-label={`${words}: ${row.employee.fullName}`}
              onClick={() => setPerson(row)}
              size="sm"
              variant="secondary"
            >
              {words}
            </Button>
          )
        );
      },
    },
  ];

  const actions = (onOpenSettings || data?.can.criteria) && (
    <>
      {onOpenSettings && (
        <Button onClick={onOpenSettings} variant="secondary">
          {p("تخصيص الصفحة", "Customise the page")}
        </Button>
      )}
      {data?.can.criteria && (
        <Button onClick={() => setEditing(true)} variant="secondary">
          {p("بنود التقييم", "Review items")}
        </Button>
      )}
    </>
  );
  const figures = data?.figures;
  const finished = figures?.shared ?? 0;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        actions={actions}
        description={
          team
            ? p(
                "تقييم شهري لكل موظف، ولا يصل إليه إلا بعد مشاركته.",
                "A monthly review for each employee, who sees it only once it is shared.",
              )
            : p(
                "التقييمات الشهرية التي شاركتها الإدارة معك.",
                "The monthly reviews the management shared with you.",
              )
        }
        eyebrow={p("الموارد البشرية", "Human resources")}
        icon="reviews"
        title={p("تقييمات الفريق", "Team reviews")}
      />
      {team && !branchId && (
        <EmptyState
          description={p(
            "يُكتب التقييم في الفرع الذي يعمل فيه الموظف.",
            "A review belongs to the branch the employee works at.",
          )}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      )}
      {team && branchId && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              aria-label={p("الشهر", "Month")}
              className="flex items-center gap-2"
              role="group"
            >
              <button
                aria-label={p("الشهر السابق", "Month before")}
                className="icon-button"
                disabled={!shownMonth || !first || shownMonth <= first}
                onClick={() => step(-1)}
                type="button"
              >
                <BackChevron />
              </button>
              <span
                aria-live="polite"
                className="min-w-32 text-center font-bold"
              >
                {shownMonth ? monthText(shownMonth, isArabic) : "—"}
              </span>
              <button
                aria-label={p("الشهر التالي", "Month after")}
                className="icon-button"
                disabled={!shownMonth || !thisMonth || shownMonth >= thisMonth}
                onClick={() => step(1)}
                type="button"
              >
                <ForwardChevron />
              </button>
              {thisMonth && shownMonth !== thisMonth && (
                <Button
                  onClick={() => setMonth(null)}
                  size="sm"
                  variant="tertiary"
                >
                  {p("هذا الشهر", "This month")}
                </Button>
              )}
            </div>
            {data && isShown(layout, "buttons", "export") && (
              <Button
                onClick={() =>
                  downloadText(
                    `reviews-${data.month}.csv`,
                    reviewsCsv(data, isArabic),
                  )
                }
                size="sm"
                variant="secondary"
              >
                {p("تنزيل", "Download")}
              </Button>
            )}
          </div>

          {error ? (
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
          ) : !data || !figures || (loading && data.month !== shownMonth) ? (
            <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
          ) : (
            <>
              {figures.people > 0 && (
                <Panel>
                  <div className="flex items-center gap-4">
                    <ProgressRing
                      centre={`${n(finished)}/${n(figures.people)}`}
                      label={p(
                        `تمت مشاركة ${n(finished)} من ${n(figures.people)}`,
                        `${n(finished)} of ${n(figures.people)} shared`,
                      )}
                      max={figures.people}
                      tone={finished === figures.people ? "success" : "info"}
                      value={finished}
                    />
                    <dl className="grid flex-1 grid-cols-2 gap-4 sm:grid-cols-4">
                      {[
                        {
                          label: p("تمت مشاركته", "Shared"),
                          value: n(finished),
                        },
                        {
                          label: p("قرأه الموظف", "Read"),
                          value: n(figures.read),
                        },
                        {
                          label: p("مسودات", "Drafts"),
                          value: n(figures.drafts),
                        },
                        {
                          label: p("متوسط الفريق", "Team average"),
                          value:
                            figures.average === null
                              ? "—"
                              : averageText(figures.average, isArabic),
                        },
                      ].map((figure) => (
                        <div key={figure.label}>
                          <dt className="text-xs text-slate-500">
                            {figure.label}
                          </dt>
                          <dd className="mt-1 text-lg font-black tabular-nums">
                            {figure.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </Panel>
              )}
              <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
                <DataTable
                  columns={columns}
                  empty={
                    <EmptyState
                      description={p(
                        "يظهر هنا من عمل في هذا الفرع في هذا الشهر.",
                        "Whoever worked at this branch in this month shows here.",
                      )}
                      icon={<AppIcon name="reviews" variant="tile" />}
                      title={p("لا أحد في القائمة", "Nobody to show")}
                    />
                  }
                  isArabic={isArabic}
                  label={p("تقييمات الفريق", "Team reviews")}
                  rowKey={(row) => row.employee.employeeProfileId}
                  rows={data.rows}
                />
              </div>
            </>
          )}
        </>
      )}
      <MyReviews isArabic={isArabic} />
      {data && person && (
        <ReviewWindow
          isArabic={isArabic}
          key={person.employee.employeeProfileId}
          layout={layout}
          onChanged={() => void load()}
          onClose={() => setPerson(null)}
          target={{
            kind: "one",
            branchId: data.branchId,
            month: data.month,
            employeeProfileId: person.employee.employeeProfileId,
            name: person.employee.fullName,
          }}
        />
      )}
      {editing && (
        <CriteriaForm
          isArabic={isArabic}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            notify(p("حُفظت بنود التقييم.", "Review items saved."), {
              tone: "success",
            });
          }}
        />
      )}
    </div>
  );
}
