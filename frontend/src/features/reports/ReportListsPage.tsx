import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { formatCurrency, formatDate } from "../../shared/formatters";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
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
  Panel,
} from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { LevelBar, Monogram, PaymentMethodMark } from "../../shared/ui/Shapes";
import { Download } from "../../shared/ui/solidGlyphs";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import { TARGET_READERS, goToTargets } from "../targets/targetsShared";
import {
  COMMISSION_READERS,
  goToCommissions,
} from "../commissions/commissionsShared";
import { readReportList, rememberReportList } from "./reportListChoice";
import {
  LIST_KEYS,
  LIST_NAMES,
  LIST_NOTES,
  REFUND_SOURCES,
  SOLD_STATUSES,
  asListData,
  listCsv,
  searchRows,
  usesPeriod,
  type AbsentRow,
  type InstalmentRow,
  type ListData,
  type ListKey,
  type ListMember,
  type ListRow,
  type RefundRow,
  type SellerRow,
  type SoldRow,
} from "./reportLists";

// REP-LISTS-01: the lists behind the reports, for one branch or every branch the staff member may see: instalments,
// members who stopped coming, refunds, sellers compared and subscriptions sold. A row opens the member's file, where the
// call, the payment or the renewal is made, and the rows on screen download as a file. Settings → Finance → Customise the
// report lists hides a list, the download button or the phone.

type Props = {
  isArabic: boolean;
  onOpenReports?: () => void;
  onOpenSettings?: () => void;
};

const COMING_DAYS = [7, 30, 60, 90];
const AWAY_DAYS = [7, 14, 30, 60];
const isoToday = () => new Date().toLocaleDateString("en-CA");

export default function ReportListsPage({
  isArabic,
  onOpenReports,
  onOpenSettings,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("reportLists");
  const withPhone = isShown(layout, "columns", "phone");
  const canOpenMember = auth.hasPermission("member.read");
  const canSeeSales =
    auth.hasPermission("report.sales.own") ||
    auth.hasPermission("report.sales.all");
  const lists = LIST_KEYS.filter(
    (key) =>
      isShown(layout, "columns", key) && (key !== "sellers" || canSeeSales),
  );

  const [chosen, setChosen] = useState<ListKey>(() => {
    const saved = readReportList() as ListKey | null;
    return saved && LIST_KEYS.includes(saved) ? saved : "instalments";
  });
  const list = lists.includes(chosen) ? chosen : lists[0];
  const [everyBranch, setEveryBranch] = useState(false);
  const allBranches = everyBranch && auth.branches.length > 1;
  const [coming, setComing] = useState(30);
  const [away, setAway] = useState(14);
  const [from, setFrom] = useState(() => `${isoToday().slice(0, 7)}-01`);
  const [to, setTo] = useState(isoToday);
  const [view, setView] = useState<"own" | "all">("all");
  const [words, setWords] = useState("");
  const [data, setData] = useState<ListData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      if (!branchId || !list) {
        setLoading(false);
        return;
      }
      if (usesPeriod(list) && (!from || !to || from > to)) return;
      const mine = quiet ? version.current : ++version.current;
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      const period = usesPeriod(list) ? { from, to } : {};
      const days =
        list === "instalments"
          ? String(coming)
          : list === "absent"
            ? String(away)
            : undefined;
      try {
        const answer = await apiRequest<unknown>(
          `/reports/lists/${list}${query({
            branchId: allBranches ? undefined : branchId,
            days,
            view: list === "sellers" ? view : undefined,
            ...period,
          })}`,
        );
        if (mine !== version.current) return;
        setData(asListData(list, answer));
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine !== version.current) return;
        setData(null);
        setError(
          reason instanceof ApiError
            ? reason.message
            : p("تعذر تحميل القائمة.", "Could not load the list."),
        );
      } finally {
        if (!quiet && mine === version.current) setLoading(false);
      }
    },
    [branchId, list, allBranches, coming, away, from, to, view, isArabic],
  );

  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(() => load(true), { enabled: !loading });

  function choose(key: ListKey) {
    setChosen(key);
    setWords("");
    rememberReportList(key);
  }

  const money = (amount: string, currency: string) => (
    <span className="tabular-nums">
      {formatCurrency(amount, currency, locale)}
    </span>
  );
  const day = (value: string) => (
    <span className="whitespace-nowrap">{formatDate(value, locale)}</span>
  );
  const openMember = (id: string) => {
    window.location.hash = `#/members/${encodeURIComponent(id)}`;
  };

  function person(member: ListMember | null) {
    if (!member)
      return (
        <span className="text-slate-400">{p("بلا عضو", "No member")}</span>
      );
    const text = (
      <span className="min-w-0">
        <span className="block font-bold">{member.fullName}</span>
        <span className="block text-xs text-slate-500" dir="ltr">
          #{member.memberNo}
          {withPhone && member.phone ? ` · ${member.phone}` : ""}
        </span>
      </span>
    );
    return (
      <span className="person-name">
        <Monogram id={member.id} name={member.fullName} />
        {canOpenMember ? (
          <button
            className="text-start hover:underline"
            onClick={() => openMember(member.id)}
            type="button"
          >
            {text}
          </button>
        ) : (
          text
        )}
      </span>
    );
  }

  const branchColumn = <
    Row extends { branch: string },
  >(): DataTableColumn<Row> => ({
    key: "branch",
    header: p("الفرع", "Branch"),
    cell: (row) => row.branch,
    sortValue: (row) => row.branch,
    hidden: !allBranches,
  });
  const memberColumn = <
    Row extends { member: ListMember | null },
  >(): DataTableColumn<Row> => ({
    key: "member",
    header: p("العضو", "Member"),
    cell: (row) => person(row.member),
    sortValue: (row) => row.member?.fullName,
  });

  const instalmentColumns: DataTableColumn<InstalmentRow>[] = [
    memberColumn(),
    branchColumn(),
    {
      key: "plan",
      header: p("الباقة", "Package"),
      cell: (row) => row.plan,
      sortValue: (row) => row.plan,
    },
    {
      key: "seq",
      header: p("القسط", "Instalment"),
      cell: (row) => row.seq,
      sortValue: (row) => row.seq,
    },
    {
      key: "due",
      header: p("الاستحقاق", "Due"),
      cell: (row) => day(row.dueDate),
      sortValue: (row) => row.dueDate,
    },
    {
      key: "remaining",
      header: p("المتبقي", "Remaining"),
      cell: (row) => money(row.remaining, row.currency),
      sortValue: (row) => Number(row.remaining),
    },
    {
      key: "state",
      header: p("الحالة", "Status"),
      cell: (row) =>
        row.daysOverdue > 0 ? (
          <StatusBadge tone="danger">
            {p(`متأخر ${row.daysOverdue} يوم`, `${row.daysOverdue} days late`)}
          </StatusBadge>
        ) : (
          <StatusBadge tone="info">{p("قادم", "Coming up")}</StatusBadge>
        ),
      sortValue: (row) => row.daysOverdue,
    },
  ];
  const absentColumns: DataTableColumn<AbsentRow>[] = [
    memberColumn(),
    branchColumn(),
    {
      key: "plan",
      header: p("الباقة", "Package"),
      cell: (row) => row.plan,
      sortValue: (row) => row.plan,
    },
    {
      key: "last",
      header: p("آخر زيارة", "Last visit"),
      cell: (row) =>
        row.lastVisit ? day(row.lastVisit) : p("لم يحضر بعد", "Never came"),
      sortValue: (row) => row.lastVisit,
    },
    {
      key: "away",
      header: p("أيام الغياب", "Days away"),
      cell: (row) => <span className="tabular-nums">{row.daysAway}</span>,
      sortValue: (row) => row.daysAway,
    },
    {
      key: "end",
      header: p("نهاية الاشتراك", "Subscription ends"),
      cell: (row) => day(row.endDate),
      sortValue: (row) => row.endDate,
    },
  ];
  const refundColumns: DataTableColumn<RefundRow>[] = [
    {
      key: "date",
      header: p("التاريخ", "Date"),
      cell: (row) => day(row.date),
      sortValue: (row) => row.date,
    },
    {
      key: "receipt",
      header: p("الإيصال", "Receipt"),
      cell: (row) => (
        <span dir="ltr">
          <span className="block">{row.receiptNo}</span>
          {row.refundOfReceiptNo && (
            <span className="block text-xs text-slate-500">
              {row.refundOfReceiptNo}
            </span>
          )}
        </span>
      ),
      sortValue: (row) => row.receiptNo,
    },
    memberColumn(),
    branchColumn(),
    {
      key: "source",
      header: p("النوع", "Kind"),
      cell: (row) =>
        isArabic
          ? REFUND_SOURCES[row.source].ar
          : REFUND_SOURCES[row.source].en,
      sortValue: (row) => row.source,
    },
    {
      key: "amount",
      header: p("المبلغ", "Amount"),
      cell: (row) => money(row.amount, row.currency),
      sortValue: (row) => Number(row.amount),
    },
    {
      key: "method",
      header: p("الطريقة", "Method"),
      cell: (row) => (
        <PaymentMethodMark isArabic={isArabic} method={row.method} />
      ),
      sortValue: (row) => row.method,
    },
    {
      key: "reason",
      header: p("السبب", "Reason"),
      cell: (row) => <span dir="auto">{row.reason ?? "—"}</span>,
      sortValue: (row) => row.reason,
    },
    {
      key: "staff",
      header: p("الموظف", "Staff"),
      cell: (row) => row.staffName ?? "—",
      sortValue: (row) => row.staffName,
    },
  ];
  const most = (currency: string) =>
    Math.max(
      1,
      ...(data?.list === "sellers"
        ? data.rows
            .filter((row) => row.currency === currency)
            .map((row) => Number(row.total))
        : []),
    );
  const part = (
    key: "subscriptions" | "shop" | "services",
    header: string,
  ): DataTableColumn<SellerRow> => ({
    key,
    header,
    cell: (row) => (
      <span>
        <bdi>{money(row[key].amount, row.currency)}</bdi>{" "}
        <span className="text-xs text-slate-500">({row[key].count})</span>
      </span>
    ),
    sortValue: (row) => Number(row[key].amount),
  });
  const sellerColumns: DataTableColumn<SellerRow>[] = [
    {
      key: "seller",
      header: p("البائع", "Seller"),
      cell: (row) =>
        row.sellerName ? (
          <span className="person-name">
            <Monogram id={row.sellerId ?? undefined} name={row.sellerName} />
            <span>{row.sellerName}</span>
          </span>
        ) : (
          <span className="text-slate-400">{p("غير محدد", "Not set")}</span>
        ),
      sortValue: (row) => row.sellerName,
    },
    part("subscriptions", p("الاشتراكات", "Subscriptions")),
    part("shop", p("المتجر", "Shop")),
    part("services", p("الخدمات", "Services")),
    {
      key: "total",
      header: p("الإجمالي", "Total"),
      cell: (row) => (
        <span className="block min-w-28 font-bold">
          <bdi>{money(row.total, row.currency)}</bdi>
          <LevelBar
            kind="compare"
            max={most(row.currency)}
            value={Number(row.total)}
          />
        </span>
      ),
      sortValue: (row) => Number(row.total),
    },
  ];
  const soldColumns: DataTableColumn<SoldRow>[] = [
    {
      key: "date",
      header: p("التاريخ", "Date"),
      cell: (row) => day(row.date),
      sortValue: (row) => row.date,
    },
    memberColumn(),
    branchColumn(),
    {
      key: "plan",
      header: p("الباقة", "Package"),
      cell: (row) => (
        <span>
          {row.plan}
          {row.isRenewal && (
            <span className="block text-xs text-slate-500">
              {p("تجديد", "Renewal")}
            </span>
          )}
        </span>
      ),
      sortValue: (row) => row.plan,
    },
    {
      key: "period",
      header: p("المدة", "Dates"),
      cell: (row) => (
        <span>
          {day(row.startDate)} {p("إلى", "to")} {day(row.endDate)}
        </span>
      ),
      label: p("المدة", "Dates"),
      sortValue: (row) => row.startDate,
    },
    {
      key: "price",
      header: p("السعر", "Price"),
      cell: (row) => money(row.price, row.currency),
      sortValue: (row) => Number(row.price),
    },
    {
      key: "status",
      header: p("الحالة", "Status"),
      cell: (row) => (
        <StatusBadge status={row.status} tone={SOLD_STATUSES[row.status].tone}>
          {isArabic
            ? SOLD_STATUSES[row.status].ar
            : SOLD_STATUSES[row.status].en}
        </StatusBadge>
      ),
      sortValue: (row) => row.status,
    },
    {
      key: "seller",
      header: p("البائع", "Seller"),
      cell: (row) => row.sellerName ?? "—",
      sortValue: (row) => row.sellerName,
      hidden: !auth.hasPermission("report.sales.all"),
    },
  ];

  // The answer of the list left a moment ago is never drawn with the columns of the one just chosen.
  const shown = data && data.list === list ? data : null;
  const empty = (
    <EmptyState
      description={
        words
          ? p("غيّر كلمة البحث.", "Change the search.")
          : list && usesPeriod(list)
            ? p("اختر فترة أطول.", "Choose a longer period.")
            : undefined
      }
      icon={<AppIcon name="reports" variant="tile" />}
      title={p("لا شيء في هذه القائمة", "Nothing in this list")}
    />
  );

  function table(current: ListData) {
    const common = {
      empty,
      isArabic,
      loading,
      label: isArabic
        ? LIST_NAMES[current.list].ar
        : LIST_NAMES[current.list].en,
    };
    switch (current.list) {
      case "instalments":
        return (
          <DataTable
            {...common}
            columns={instalmentColumns}
            key={current.list}
            rowKey={(row) => `${row.subscriptionId}-${row.seq}`}
            rows={searchRows(current.rows, words)}
          />
        );
      case "absent":
        return (
          <DataTable
            {...common}
            columns={absentColumns}
            key={current.list}
            rowKey={(row) => row.member.id}
            rows={searchRows(current.rows, words)}
          />
        );
      case "refunds":
        return (
          <DataTable
            {...common}
            columns={refundColumns}
            key={current.list}
            rowKey={(row) => row.id}
            rows={searchRows(current.rows, words)}
          />
        );
      case "sellers":
        return (
          <DataTable
            {...common}
            columns={sellerColumns}
            key={current.list}
            rowKey={(row) => `${row.sellerId ?? ""}-${row.currency}`}
            rows={searchRows(current.rows, words)}
          />
        );
      case "subscriptions":
        return (
          <DataTable
            {...common}
            columns={soldColumns}
            key={current.list}
            rowKey={(row) => row.id}
            rows={searchRows(current.rows, words)}
          />
        );
    }
  }

  function download() {
    if (!shown) return;
    const rows = searchRows<ListRow>(shown.rows, words);
    const stamp = usesPeriod(shown.list) ? `${from}-${to}` : isoToday();
    downloadText(
      `${shown.list}-${stamp}.csv`,
      listCsv({ ...shown, rows } as ListData, isArabic, withPhone),
    );
  }

  const summary: { key: string; label: string; value: string }[] = [];
  if (shown?.list === "instalments") {
    for (const total of shown.totals) {
      summary.push(
        {
          key: `overdue-${total.currency}`,
          label: p(
            `متأخرة (${total.overdueCount})`,
            `Overdue (${total.overdueCount})`,
          ),
          value: formatCurrency(total.overdue, total.currency, locale),
        },
        {
          key: `coming-${total.currency}`,
          label: p(
            `قادمة (${total.upcomingCount})`,
            `Coming up (${total.upcomingCount})`,
          ),
          value: formatCurrency(total.upcoming, total.currency, locale),
        },
      );
    }
  } else if (shown?.list === "refunds") {
    for (const total of shown.totals) {
      summary.push({
        key: total.currency,
        label: p(`المعاد (${total.count})`, `Given back (${total.count})`),
        value: formatCurrency(total.amount, total.currency, locale),
      });
    }
  } else if (shown?.list === "absent") {
    summary.push({
      key: "count",
      label: p("عدد الغائبين", "Members away"),
      value: String(shown.count),
    });
  } else if (shown?.list === "subscriptions") {
    summary.push(
      {
        key: "count",
        label: p("عدد الاشتراكات", "Subscriptions"),
        value: String(shown.count),
      },
      {
        key: "renewals",
        label: p("منها تجديدات", "Of which renewals"),
        value: String(shown.renewals),
      },
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        actions={
          <>
            {onOpenReports && (
              <Button onClick={onOpenReports} variant="secondary">
                {p("ملخص التقارير", "Reports summary")}
              </Button>
            )}
            {list === "sellers" &&
              TARGET_READERS.some((code) => auth.hasPermission(code)) && (
                <Button onClick={goToTargets} variant="secondary">
                  {p("أهداف المبيعات", "Sales targets")}
                </Button>
              )}
            {list === "sellers" &&
              COMMISSION_READERS.some((code) => auth.hasPermission(code)) && (
                <Button onClick={goToCommissions} variant="secondary">
                  {p("العمولات", "Commissions")}
                </Button>
              )}
            {onOpenSettings && (
              <Button onClick={onOpenSettings} variant="secondary">
                {p("تخصيص القوائم", "Customise the lists")}
              </Button>
            )}
          </>
        }
        description={p(
          "القوائم التي وراء الأرقام: من عليه قسط، ومن غاب، وما أُعيد، وما بيع.",
          "The lists behind the figures: who owes an instalment, who stopped coming, what was given back and what was sold.",
        )}
        eyebrow={p("التقارير والتحليلات", "Reports & analytics")}
        icon="reports"
        title={p("قوائم التقارير", "Report lists")}
      />

      {lists.length === 0 && (
        <EmptyState
          description={p(
            "كل القوائم مخفية من الإعدادات.",
            "Every list is hidden in Settings.",
          )}
          icon={<AppIcon name="reports" variant="tile" />}
          title={p("لا قائمة متاحة هنا", "No list is open here")}
        />
      )}

      {list && (
        <>
          <div className="flex flex-wrap gap-3">
            <div
              aria-label={p("القائمة", "List")}
              className="view-switch flex flex-wrap rounded-lg border border-slate-200 p-1"
              role="group"
            >
              {lists.map((key) => (
                <button
                  aria-pressed={list === key}
                  className={`rounded-md px-3 py-1 text-xs font-bold ${list === key ? "bg-slate-900 text-white" : "text-slate-600"}`}
                  key={key}
                  onClick={() => choose(key)}
                  type="button"
                >
                  {isArabic ? LIST_NAMES[key].ar : LIST_NAMES[key].en}
                </button>
              ))}
            </div>
            {auth.branches.length > 1 && (
              <div
                aria-label={p("فروع القائمة", "List branches")}
                className="view-switch flex rounded-lg border border-slate-200 p-1"
                role="group"
              >
                {[false, true].map((every) => (
                  <button
                    aria-pressed={everyBranch === every}
                    className={`rounded-md px-3 py-1 text-xs font-bold ${everyBranch === every ? "bg-slate-900 text-white" : "text-slate-600"}`}
                    key={String(every)}
                    onClick={() => setEveryBranch(every)}
                    type="button"
                  >
                    {every
                      ? p("كل فروعي", "All my branches")
                      : p("هذا الفرع", "This branch")}
                  </button>
                ))}
              </div>
            )}
          </div>

          <FilterBar label={p("خيارات القائمة", "List options")}>
            <SearchField
              clearLabel={p("مسح البحث", "Clear search")}
              label={
                list === "sellers"
                  ? p("ابحث باسم البائع", "Search by seller")
                  : p("ابحث بالاسم أو الرقم", "Search by name or number")
              }
              onChange={setWords}
              value={words}
            />
            {list === "instalments" && (
              <SelectField
                label={p("القادم خلال", "Coming within")}
                onChange={(event) => setComing(Number(event.target.value))}
                value={coming}
              >
                {COMING_DAYS.map((days) => (
                  <option key={days} value={days}>
                    {p(`${days} يوماً`, `${days} days`)}
                  </option>
                ))}
              </SelectField>
            )}
            {list === "absent" && (
              <SelectField
                label={p("غائب منذ", "Away for")}
                onChange={(event) => setAway(Number(event.target.value))}
                value={away}
              >
                {AWAY_DAYS.map((days) => (
                  <option key={days} value={days}>
                    {p(`${days} يوماً فأكثر`, `${days} days or more`)}
                  </option>
                ))}
              </SelectField>
            )}
            {usesPeriod(list) && (
              <>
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
              </>
            )}
            {shown?.list === "sellers" && shown.mayChooseView && (
              <SelectField
                label={p("المبيعات", "Sales")}
                onChange={(event) =>
                  setView(event.target.value as "own" | "all")
                }
                value={view}
              >
                <option value="all">{p("كل المبيعات", "All sales")}</option>
                <option value="own">{p("مبيعاتي", "My sales")}</option>
              </SelectField>
            )}
            {isShown(layout, "buttons", "export") && (
              <Button
                disabled={!shown || searchRows<ListRow>(shown.rows, words).length === 0}
                onClick={download}
                variant="secondary"
              >
                <Download aria-hidden="true" className="h-4 w-4" />
                {p("تنزيل", "Download")}
              </Button>
            )}
          </FilterBar>

          <p className="text-sm text-slate-500">
            {isArabic ? LIST_NOTES[list].ar : LIST_NOTES[list].en}
          </p>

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

          {summary.length > 0 && (
            <Panel>
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {summary.map((item) => (
                  <div key={item.key}>
                    <dt className="text-xs text-slate-500">{item.label}</dt>
                    <dd className="mt-1 text-lg font-black tabular-nums">
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </Panel>
          )}
          {shown && shown.list !== "sellers" && shown.truncated && (
            <p
              className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
              role="status"
            >
              {p(
                `القائمة طويلة، ويظهر منها ${shown.rows.length} فقط. اختر فرعاً واحداً أو فترة أقصر.`,
                `The list is long, and only ${shown.rows.length} rows show. Choose one branch or a shorter period.`,
              )}
            </p>
          )}

          {!error && (
            <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
              {table(shown ?? asListData(list, null))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
