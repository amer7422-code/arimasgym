import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import {
  Button,
  SelectField,
  StatusBadge,
  TextField,
} from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, InlineAlert } from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { Monogram } from "../../shared/ui/Shapes";
import { query } from "../hr/hrShared";
import { PlanFigureCards } from "./PlanFigures";
import {
  STATES,
  datesText,
  dayText,
  fitnessError,
  say,
  type Kind,
  type MemberWithoutPlan,
  type Page,
  type PlanRow,
} from "./fitnessShared";

// FIT-PLANS-01: the members' plans of one kind at the branch, and the members who have none yet. A trainer without the
// branch's permission gets their own members from the same routes.
const PAGE_SIZE = 20;
type Show = "active" | "ending" | "ended" | "without";
const NO_FILTERS = {
  from: "",
  to: "",
  minCalories: "",
  maxCalories: "",
  video: "",
};
type Props = {
  kind: Kind;
  branchId: string;
  canWrite: boolean;
  layout: ScreenLayout;
  isArabic: boolean;
  /** Changes when a plan was written elsewhere on the page, so the list reads again. */
  version: number;
  onOpen: (planId: string) => void;
  onWrite: (member: { id: string; fullName: string } | null) => void;
};

export default function PlansTab({
  kind,
  branchId,
  canWrite,
  layout,
  isArabic,
  version,
  onOpen,
  onWrite,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [show, setShow] = useState<Show>("active");
  const [search, setSearch] = useState("");
  const [words, setWords] = useState("");
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState(NO_FILTERS);
  const narrow = (next: Partial<typeof NO_FILTERS>) => {
    setFilters((f) => ({ ...f, ...next }));
    setPage(1);
  };
  const moreFilters =
    show !== "without" && isShown(layout, "columns", "moreFilters");
  const activeFilters = moreFilters
    ? Object.values(filters).filter(Boolean).length
    : 0;
  const [plans, setPlans] = useState<Page<PlanRow> | null>(null);
  const [without, setWithout] = useState<Page<MemberWithoutPlan> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0);

  // The server is asked once typing rests.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setWords(search.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    const mine = (turn.current += 1);
    setLoading(true);
    const common = {
      branchId,
      kind,
      q: words,
      page: String(page),
      pageSize: String(PAGE_SIZE),
    };
    try {
      if (show === "without") {
        const answer = await apiRequest<Page<MemberWithoutPlan>>(
          `/fitness/plans/members-without${query(common)}`,
        );
        if (mine === turn.current) setWithout(answer);
      } else {
        const answer = await apiRequest<Page<PlanRow>>(
          `/fitness/plans${query({ ...common, view: show, ...(moreFilters ? filters : {}) })}`,
        );
        if (mine === turn.current) setPlans(answer);
      }
      if (mine === turn.current) setError(null);
    } catch (reason) {
      if (mine === turn.current)
        setError(
          fitnessError(
            reason,
            isArabic,
            p("تعذر تحميل الخطط.", "Could not load the plans."),
          ),
        );
    } finally {
      if (mine === turn.current) setLoading(false);
    }
  }, [
    branchId,
    kind,
    words,
    page,
    show,
    filters,
    moreFilters,
    isArabic,
    version,
  ]);
  useEffect(() => {
    void load();
  }, [load]);

  const memberCell = (member: {
    id: string;
    fullName: string;
    memberNo: number;
  }) => (
    <span className="flex items-center gap-3 font-bold">
      <Monogram name={member.fullName} size="sm" />
      <a
        className="text-indigo-700 underline"
        href={`#/members/${encodeURIComponent(member.id)}`}
      >
        {member.fullName}
      </a>
      <span className="text-xs text-slate-500">#{member.memberNo}</span>
    </span>
  );

  const planColumns: DataTableColumn<PlanRow>[] = [
    {
      key: "member",
      header: p("العضو", "Member"),
      cell: (row) => memberCell(row.member),
    },
    {
      key: "plan",
      header: p("الخطة", "Plan"),
      cell: (row) => (
        <span>
          <span className="block font-semibold">{row.name}</span>
          <span className="block text-xs text-slate-500">
            {row.fromPackage
              ? p("مع الباقة", "With the package")
              : (row.createdBy.name ?? "")}
          </span>
        </span>
      ),
    },
    {
      key: "calories",
      header: p("السعرات في اليوم", "Calories a day"),
      hidden: kind !== "MEAL",
      cell: (row) => (
        <span className="tabular-nums">{row.dailyCalories ?? "—"}</span>
      ),
    },
    {
      key: "dates",
      header: p("المدة", "Dates"),
      cell: (row) => datesText(row, isArabic),
    },
    {
      key: "state",
      header: p("الحالة", "Status"),
      cell: (row) => (
        <StatusBadge tone={STATES[row.state].tone}>
          {say(STATES[row.state], isArabic)}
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
  const withoutColumns: DataTableColumn<MemberWithoutPlan>[] = [
    {
      key: "member",
      header: p("العضو", "Member"),
      cell: (row) => memberCell(row),
    },
    {
      key: "package",
      header: p("الباقة", "Package"),
      cell: (row) => (
        <span>
          <span className="block">{row.planName}</span>
          <span className="block text-xs text-slate-500">
            {p("حتى", "Until")} {dayText(row.endDate, isArabic)}
          </span>
        </span>
      ),
    },
    {
      key: "trainer",
      header: p("المدرب", "Trainer"),
      cell: (row) => row.trainerName ?? "—",
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      hidden: !canWrite,
      cell: (row) => (
        <Button
          onClick={() => onWrite({ id: row.id, fullName: row.fullName })}
          size="sm"
          variant="secondary"
        >
          {p("كتابة خطة", "Write a plan")}
        </Button>
      ),
    },
  ];

  const total = (show === "without" ? without : plans)?.total ?? 0;
  const pagination = {
    page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    total,
    onPage: setPage,
  };
  const empty = (
    <EmptyState
      action={
        canWrite && !words && !activeFilters ? (
          <Button onClick={() => onWrite(null)}>
            {p("خطة جديدة", "New plan")}
          </Button>
        ) : undefined
      }
      description={
        words || activeFilters
          ? p(
              "جرّب اسماً آخر أو غيّر المعروض.",
              "Try another name or change what is shown.",
            )
          : show === "without"
            ? p(
                "كل عضو له اشتراك سارٍ عنده خطة.",
                "Everybody with a running subscription has a plan.",
              )
            : p(
                "اكتب خطة لعضو، أو اختر «بلا خطة» لترى من ينتظر.",
                "Write a member's plan, or choose No plan to see who waits.",
              )
      }
      icon={<AppIcon name="fitness" variant="tile" />}
      title={
        show === "without"
          ? p("لا أحد بلا خطة", "Nobody is without a plan")
          : p("لا خطط هنا", "No plans here")
      }
    />
  );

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
      {isShown(layout, "columns", "figures") && (
        <PlanFigureCards
          branchId={branchId}
          isArabic={isArabic}
          kind={kind}
          version={version}
        />
      )}
      <FilterBar
        activeCount={activeFilters}
        label={p("تصفية الخطط", "Filter plans")}
        onReset={() => narrow(NO_FILTERS)}
        resetLabel={p("مسح التصفية", "Clear the filters")}
      >
        <SearchField
          clearLabel={p("مسح البحث", "Clear the search")}
          label={p("ابحث عن عضو", "Search a member")}
          onChange={setSearch}
          placeholder={p(
            "الاسم أو الهاتف أو رقم العضوية",
            "Name, phone or member number",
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
          <option value="active">{p("الجارية", "Running")}</option>
          <option value="ending">
            {p("تنتهي قريباً أو انتهت مدتها", "Ending soon or over")}
          </option>
          {isShown(layout, "columns", "without") && (
            <option value="without">
              {p("أعضاء بلا خطة", "Members with no plan")}
            </option>
          )}
          <option value="ended">{p("السجل", "History")}</option>
        </SelectField>
        {moreFilters && (
          <>
            <TextField
              label={p("كُتبت من", "Written from")}
              max={filters.to || undefined}
              onChange={(e) => narrow({ from: e.target.value })}
              type="date"
              value={filters.from}
            />
            <TextField
              label={p("كُتبت إلى", "Written to")}
              min={filters.from || undefined}
              onChange={(e) => narrow({ to: e.target.value })}
              type="date"
              value={filters.to}
            />
            {kind === "MEAL" ? (
              <>
                <TextField
                  inputMode="numeric"
                  label={p("أقل سعرات في اليوم", "Least calories a day")}
                  maxLength={4}
                  onChange={(e) =>
                    narrow({ minCalories: e.target.value.replace(/\D/g, "") })
                  }
                  value={filters.minCalories}
                />
                <TextField
                  inputMode="numeric"
                  label={p("أكثر سعرات في اليوم", "Most calories a day")}
                  maxLength={4}
                  onChange={(e) =>
                    narrow({ maxCalories: e.target.value.replace(/\D/g, "") })
                  }
                  value={filters.maxCalories}
                />
              </>
            ) : (
              <SelectField
                label={p("الفيديو", "Video")}
                onChange={(e) => narrow({ video: e.target.value })}
                value={filters.video}
              >
                <option value="">{p("الكل", "All")}</option>
                <option value="yes">{p("فيها فيديو", "With a video")}</option>
                <option value="no">
                  {p("بلا فيديو", "Without a video")}
                </option>
              </SelectField>
            )}
          </>
        )}
        {canWrite && (
          <Button onClick={() => onWrite(null)}>
            {p("خطة جديدة", "New plan")}
          </Button>
        )}
      </FilterBar>
      <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
        {show === "without" ? (
          <DataTable
            columns={withoutColumns}
            empty={empty}
            isArabic={isArabic}
            label={p("أعضاء بلا خطة", "Members with no plan")}
            loading={loading}
            pagination={pagination}
            rowKey={(row) => row.id}
            rows={without?.items ?? []}
          />
        ) : (
          <DataTable
            columns={planColumns}
            empty={empty}
            isArabic={isArabic}
            label={p("خطط الأعضاء", "Members' plans")}
            loading={loading}
            pagination={pagination}
            rowKey={(row) => row.id}
            rows={plans?.items ?? []}
          />
        )}
      </div>
    </div>
  );
}
