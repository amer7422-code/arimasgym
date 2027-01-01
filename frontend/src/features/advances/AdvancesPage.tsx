import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { formatDate, formatNumber } from "../../shared/formatters";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { askConfirm, askText } from "../../shared/ui/ConfirmDialog";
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
import { Monogram, PaymentMethodMark } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import { localeOf, money, monthText } from "../targets/targetsShared";
import AdvanceFormModal from "./AdvanceFormModal";
import AdvanceMoneyModal from "./AdvanceMoneyModal";
import {
  ADVANCE_STATUSES,
  STATUS_WORDS,
  advanceError,
  advanceName,
  payslipText,
  type Advance,
  type AdvanceOptions,
  type AdvancePage,
  type AdvanceStatus,
} from "./advancesShared";
import MyAdvances from "./MyAdvances";

// ADV-01: Human resources → Salary advances. An employee asks for part of this month's salary and follows it; whoever holds
// advance.read sees the branch's, and decides, pays or records by their own permissions. Payroll takes each one whole from
// the month's payslip. The rules are in Settings → Staff → Salary advances, and "Customise" hides any part.

type Props = {
  isArabic: boolean;
  onOpenCash?: () => void;
  /** The branch's rules. */
  onOpenRules?: () => void;
  /** The parts of this page. */
  onOpenSettings?: () => void;
};
type Filters = { q: string; status: AdvanceStatus | ""; month: string };
type Money = { step: "pay" | "return"; advance: Advance };

const EMPTY: Filters = { q: "", status: "", month: "" };
const PAGE_SIZE = 25;

export default function AdvancesPage({
  isArabic,
  onOpenCash,
  onOpenRules,
  onOpenSettings,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const readsAll = auth.hasPermission("advance.read");
  const layout = useScreenLayout("advances");
  const [options, setOptions] = useState<AdvanceOptions | null>(null);
  const [data, setData] = useState<AdvancePage | null>(null);
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(readsAll);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [moving, setMoving] = useState<Money | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // A change in the list can be the reader's own, and the other way round.
  const [changes, setChanges] = useState(0);
  const version = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      if (!branchId || !readsAll) {
        setLoading(false);
        return;
      }
      const mine = quiet ? version.current : ++version.current;
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      try {
        const [list, rules] = await Promise.all([
          apiRequest<AdvancePage>(
            `/advances${query({
              branchId,
              status: filters.status,
              month: filters.month,
              q: filters.q.trim(),
              page: String(page),
              pageSize: String(PAGE_SIZE),
            })}`,
          ),
          apiRequest<AdvanceOptions>(`/advances/options${query({ branchId })}`),
        ]);
        if (mine !== version.current) return;
        setData(list);
        setOptions(rules);
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine === version.current)
          setError(
            advanceError(
              reason,
              isArabic,
              isArabic ? "تعذر تحميل السلف." : "Could not load the advances.",
            ),
          );
      } finally {
        if (!quiet && mine === version.current) setLoading(false);
      }
    },
    [branchId, readsAll, filters, page, isArabic],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(() => load(true), {
    enabled: !loading && !recording && moving === null && busyId === null,
  });

  function apply(next: Filters) {
    setDraft(next);
    setFilters(next);
    setPage(1);
  }

  async function changed() {
    setChanges((count) => count + 1);
    await load();
  }

  async function act(
    advance: Advance,
    step: "approve" | "reject" | "withdraw",
  ) {
    const name = advanceName(advance, isArabic);
    let body: Record<string, string> = {};
    if (step === "reject") {
      const note = await askText({
        title: p(`رفض ${name}؟`, `Reject ${name}?`),
        label: p("السبب", "Reason"),
        required: true,
        maxLength: 500,
        tone: "danger",
        confirmLabel: p("رفض", "Reject"),
      });
      if (note === null) return;
      if (note.trim().length < 3) {
        notify(
          p(
            "اكتب السبب في ثلاثة أحرف على الأقل.",
            "Write a reason of at least three letters.",
          ),
          { tone: "error" },
        );
        return;
      }
      body = { note: note.trim() };
    } else {
      const approves = step === "approve";
      const yes = await askConfirm({
        title: approves
          ? p(`الموافقة على ${name}؟`, `Approve ${name}?`)
          : p(`سحب ${name}؟`, `Withdraw ${name}?`),
        ...(approves
          ? {
              message: p(
                "لا يخرج المال إلا عند الصرف.",
                "No money leaves until it is paid.",
              ),
            }
          : { tone: "danger" as const }),
        confirmLabel: approves
          ? p("موافقة", "Approve")
          : p("سحب الطلب", "Withdraw"),
      });
      if (!yes) return;
    }
    setBusyId(advance.id);
    try {
      await apiRequest<Advance>(
        `/advances/${encodeURIComponent(advance.id)}/${step}`,
        { method: "POST", body },
      );
      const done = {
        approve: p(
          "اعتُمدت السلفة، وتنتظر الصرف.",
          "Approved. It waits to be paid.",
        ),
        reject: p("رُفضت السلفة.", "Advance rejected."),
        withdraw: p("سُحب الطلب.", "Request withdrawn."),
      };
      notify(done[step], { tone: "success" });
    } catch (reason) {
      notify(
        advanceError(
          reason,
          isArabic,
          p("تعذر تنفيذ العملية.", "Could not do that."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusyId(null);
      await changed();
    }
  }

  const day = (at: string) =>
    formatDate(at, localeOf(isArabic), {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  const unknown = p("غير معروف", "Unknown");
  const columns: DataTableColumn<Advance>[] = [
    {
      key: "employee",
      header: p("الموظف", "Employee"),
      cell: (row) => (
        <div className="min-w-0 space-y-1">
          <span className="person-name font-bold">
            <Monogram id={row.employee.id} name={row.employee.name} />
            {row.employee.name}
          </span>
          {row.reason && <p className="text-xs text-slate-500">{row.reason}</p>}
          {(row.decisionNote ?? row.returnReason) && (
            <p className="text-xs text-rose-700">
              {row.returnReason ?? row.decisionNote}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "amount",
      header: p("المبلغ", "Amount"),
      cell: (row) => (
        <div className="space-y-1">
          <p className="whitespace-nowrap font-bold tabular-nums">
            {money(row.amount, row.currency, isArabic)}
          </p>
          {row.method && (
            <p className="text-xs text-slate-500">
              <PaymentMethodMark isArabic={isArabic} method={row.method} />
              {row.reference && (
                <span className="ms-1">
                  <bdi className="tabular-nums" dir="ltr">
                    {row.reference}
                  </bdi>
                </span>
              )}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "month",
      header: p("راتب شهر", "Salary of"),
      cell: (row) => monthText(row.month, isArabic),
    },
    {
      key: "requested",
      header: p("الطلب والصرف", "Asked and paid"),
      hidden: !isShown(layout, "columns", "requested"),
      cell: (row) => (
        <ul className="space-y-1 text-xs text-slate-600">
          <li>
            {p("سجّلها ", "Recorded by ")}
            {row.requestedBy.name ?? unknown} · {day(row.requestedAt)}
          </li>
          {row.paidAt && (
            <li>
              {p("صرفها ", "Paid by ")}
              {row.paidBy?.name ?? unknown} · {day(row.paidAt)}
            </li>
          )}
          {row.returnedAt && (
            <li>
              {p("استلمها ", "Taken back by ")}
              {row.returnedBy?.name ?? unknown} · {day(row.returnedAt)}
            </li>
          )}
        </ul>
      ),
    },
    {
      key: "status",
      header: p("الحالة", "Status"),
      cell: (row) => {
        const slip = isShown(layout, "columns", "payslip")
          ? payslipText(row, isArabic)
          : null;
        return (
          <div className="space-y-1">
            <StatusBadge
              status={STATUS_WORDS[row.status].symbol}
              tone={STATUS_WORDS[row.status].tone}
            >
              {STATUS_WORDS[row.status][isArabic ? "ar" : "en"]}
            </StatusBadge>
            {slip && <p className="text-xs text-slate-500">{slip}</p>}
            {row.expired && (
              <p className="text-xs text-slate-500">
                {p("انتهى شهرها قبل الصرف", "Its month ended before payment")}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: "actions",
      header: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => {
        const busy = busyId === row.id;
        return (
          <div className="flex flex-wrap justify-end gap-2">
            {row.actions.pay && (
              <Button
                disabled={busy || !options}
                onClick={() => setMoving({ step: "pay", advance: row })}
                size="sm"
              >
                {p("صرف", "Pay")}
              </Button>
            )}
            {row.actions.approve && (
              <Button
                loading={busy}
                onClick={() => void act(row, "approve")}
                size="sm"
              >
                {p("موافقة", "Approve")}
              </Button>
            )}
            {row.actions.reject && (
              <Button
                disabled={busy}
                onClick={() => void act(row, "reject")}
                size="sm"
                variant="secondary"
              >
                {p("رفض", "Reject")}
              </Button>
            )}
            {row.actions.withdraw && !row.actions.reject && (
              <Button
                disabled={busy}
                onClick={() => void act(row, "withdraw")}
                size="sm"
                variant="tertiary"
              >
                {p("سحب الطلب", "Withdraw")}
              </Button>
            )}
            {row.actions.return && (
              <Button
                disabled={busy || !options}
                onClick={() => setMoving({ step: "return", advance: row })}
                size="sm"
                variant="tertiary"
              >
                {p("أعادها الموظف", "Given back")}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const enabled = options?.enabled ?? true;
  const activeFilters = Object.values(filters).filter(
    (value) => value.trim() !== "",
  ).length;
  const recordButton = readsAll &&
    branchId &&
    options?.enabled &&
    auth.hasPermission("advance.record") &&
    isShown(layout, "buttons", "record") && (
      <Button onClick={() => setRecording(true)}>
        {p("تسجيل سلفة", "Record an advance")}
      </Button>
    );
  const figures = data && [
    {
      key: "waiting",
      label: p("تنتظر الموافقة", "Waiting for approval"),
      value: data.waiting,
      status: "PENDING" as const,
    },
    {
      key: "toPay",
      label: p("تنتظر الصرف", "Waiting to be paid"),
      value: data.toPay,
      status: "APPROVED" as const,
    },
    {
      key: "paid",
      label: p("صُرفت من راتب هذا الشهر", "Paid from this month's salary"),
      value: data.paid,
      status: "PAID" as const,
    },
    {
      key: "owed",
      label: p("على الموظفين الآن", "What the staff owe now"),
      value: data.owed,
      status: null,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        actions={
          <>
            {onOpenRules && (
              <Button onClick={onOpenRules} variant="secondary">
                {p("إعدادات السلف", "Advance settings")}
              </Button>
            )}
            {onOpenSettings && (
              <Button onClick={onOpenSettings} variant="secondary">
                {p("تخصيص الصفحة", "Customise the page")}
              </Button>
            )}
            {recordButton}
          </>
        }
        description={p(
          "جزء من راتب الشهر يُصرف قبل نهايته ويُخصم كاملاً من الراتب نفسه.",
          "Part of a month's salary paid before its end and taken whole from that same salary.",
        )}
        eyebrow={p("الموارد البشرية", "Human resources")}
        icon="advances"
        title={p("السلف", "Salary advances")}
      />

      {isShown(layout, "columns", "mine") && (
        <MyAdvances
          isArabic={isArabic}
          key={changes}
          onChanged={() => void load()}
        />
      )}

      {readsAll && !branchId && (
        <EmptyState
          description={p(
            "لكل فرع سلفه بعملته.",
            "Each branch has its own advances, in its currency.",
          )}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      )}
      {readsAll && branchId && !enabled && (
        <EmptyState
          action={
            onOpenRules && (
              <Button onClick={onOpenRules} variant="secondary">
                {p("فتح الإعدادات", "Open settings")}
              </Button>
            )
          }
          description={p(
            "لا يطلب أحد سلفة حتى تُشغَّل. السلف السابقة تبقى ظاهرة وتُخصم كما هي.",
            "Nobody asks for one until they are switched on. Earlier ones stay listed and are still taken from the salary.",
          )}
          icon={<AppIcon name="advances" variant="tile" />}
          title={p(
            "السلف متوقفة في هذا الفرع",
            "Salary advances are off at this branch",
          )}
        />
      )}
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

      {data && figures && isShown(layout, "columns", "figures") && (
        <Panel>
          <dl className="flex flex-wrap gap-x-10 gap-y-4">
            {figures.map((one) => (
              <div key={one.key}>
                <dt className="text-sm text-slate-500">{one.label}</dt>
                <dd className="text-xl font-black tabular-nums">
                  {money(one.value.amount, data.currency, isArabic)}
                </dd>
                <dd className="text-xs text-slate-500">
                  {one.status && one.value.count > 0 ? (
                    <button
                      className="relative font-bold text-brand-primary after:absolute after:-inset-3 after:content-[''] hover:underline"
                      onClick={() =>
                        apply({
                          ...EMPTY,
                          status: one.status ?? "",
                          month: options?.today.slice(0, 7) ?? "",
                        })
                      }
                      type="button"
                    >
                      {p(
                        `عرضها: ${formatNumber(one.value.count, localeOf(true))}`,
                        `Show them: ${one.value.count}`,
                      )}
                    </button>
                  ) : (
                    p(
                      `العدد: ${formatNumber(one.value.count, localeOf(true))}`,
                      `Number: ${one.value.count}`,
                    )
                  )}
                </dd>
              </div>
            ))}
          </dl>
          {auth.hasPermission("hr.payroll.read") && (
            <div className="mt-4">
              <Button
                onClick={() => {
                  window.location.hash = "#/hr/payroll";
                }}
                size="sm"
                variant="secondary"
              >
                {p("كشف الرواتب", "Payroll")}
              </Button>
            </div>
          )}
        </Panel>
      )}

      {readsAll && branchId && (
        <>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              apply(draft);
            }}
          >
            <FilterBar
              activeCount={activeFilters}
              label={p("تصفية السلف", "Filter the advances")}
              onReset={() => apply(EMPTY)}
              resetLabel={p("مسح التصفية", "Clear filters")}
            >
              <SearchField
                clearLabel={p("مسح البحث", "Clear search")}
                label={p("ابحث باسم الموظف", "Search by employee")}
                onChange={(q) => setDraft((d) => ({ ...d, q }))}
                value={draft.q}
              />
              <SelectField
                label={p("الحالة", "Status")}
                onChange={(event) =>
                  setDraft((d) => ({
                    ...d,
                    status: event.target.value as AdvanceStatus | "",
                  }))
                }
                value={draft.status}
              >
                <option value="">{p("كل الحالات", "Every status")}</option>
                {ADVANCE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {STATUS_WORDS[status][isArabic ? "ar" : "en"]}
                  </option>
                ))}
              </SelectField>
              <TextField
                label={p("راتب شهر", "Salary of")}
                onChange={(event) =>
                  setDraft((d) => ({ ...d, month: event.target.value }))
                }
                type="month"
                value={draft.month}
              />
              <Button type="submit" variant="secondary">
                {p("تطبيق", "Apply")}
              </Button>
            </FilterBar>
          </form>
          <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
            <DataTable
              columns={columns}
              empty={
                <EmptyState
                  action={activeFilters === 0 ? recordButton : undefined}
                  description={
                    activeFilters > 0
                      ? p(
                          "غيّر التصفية أو امسحها.",
                          "Change the filters or clear them.",
                        )
                      : p(
                          "تظهر هنا كل سلفة من طلبها حتى خصمها من الراتب.",
                          "Every advance shows here, from the request until the salary it is taken from.",
                        )
                  }
                  icon={<AppIcon name="advances" variant="tile" />}
                  title={p("لا توجد سلف", "No advances")}
                />
              }
              isArabic={isArabic}
              label={p("السلف", "Salary advances")}
              loading={loading}
              pagination={{
                page,
                pages: Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE)),
                total: data?.total ?? 0,
                onPage: setPage,
              }}
              rowKey={(row) => row.id}
              rows={data?.items ?? []}
            />
          </div>
        </>
      )}

      {recording && branchId && options && (
        <AdvanceFormModal
          approves={options.approves}
          isArabic={isArabic}
          month={options.today.slice(0, 7)}
          onClose={() => setRecording(false)}
          onSaved={(advance) => {
            setRecording(false);
            notify(
              advance.status === "APPROVED"
                ? p(
                    "سُجلت السلفة واعتُمدت، وتنتظر الصرف.",
                    "Recorded and approved. It waits to be paid.",
                  )
                : p(
                    "أُرسلت السلفة للموافقة.",
                    "The advance was sent for approval.",
                  ),
              { tone: "success" },
            );
            void changed();
          }}
          rules={options}
          target={{ own: false, branchId }}
        />
      )}
      {moving && options && (
        <AdvanceMoneyModal
          advance={moving.advance}
          isArabic={isArabic}
          onClose={() => setMoving(null)}
          onOpenCash={onOpenCash}
          onSaved={() => {
            const paid = moving.step === "pay";
            setMoving(null);
            notify(
              paid
                ? p("صُرفت السلفة.", "The advance was paid.")
                : p("سُجلت إعادة السلفة.", "The advance was given back."),
              { tone: "success" },
            );
            void changed();
          }}
          options={options}
          step={moving.step}
        />
      )}
    </div>
  );
}
