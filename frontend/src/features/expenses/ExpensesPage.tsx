import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { formatCurrency, formatDate } from "../../shared/formatters";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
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
import { LevelBar, PaymentMethodMark } from "../../shared/ui/Shapes";
import { paymentMethod } from "../../shared/ui/statusSymbols";
import { notify } from "../../shared/ui/Toast";
import { newIdempotencyKey, query } from "../hr/hrShared";
import ExpenseFormModal from "./ExpenseFormModal";
import {
  EXPENSE_METHODS,
  EXPENSE_STATUSES,
  STATUS_WORDS,
  categoryName,
  cents,
  expenseError,
  totalsByCurrency,
  type Expense,
  type ExpenseCategory,
  type ExpenseMethod,
  type ExpenseOptions,
  type ExpensePageData,
  type ExpenseStatus,
} from "./expensesShared";

// EXP-01: Finance → Expenses, for the branch in view (expense.read). Record (expense.record), approve or reject what is
// above the branch's limit (expense.approve), and reverse an approved one (expense.reverse). Linked to the rest of the
// app: cash leaves the drawer of the cash page, net profit in the reports counts every approved expense, waiting ones
// also show in the approvals center and the bell, and the rules live in Settings → Finance → Expenses.

type Props = {
  isArabic: boolean;
  /** The dashboard's quick add opens the page with the form already open. */
  startWithForm?: boolean;
  onStarted?: () => void;
  onOpenCash?: () => void;
  onOpenSettings?: () => void;
};
type Filters = {
  q: string;
  status: ExpenseStatus | "";
  categoryId: string;
  method: ExpenseMethod | "";
  from: string;
  to: string;
};
type Step = "approve" | "reject" | "withdraw" | "reverse";

const EMPTY: Filters = {
  q: "",
  status: "",
  categoryId: "",
  method: "",
  from: "",
  to: "",
};
const PAGE_SIZE = 25;

export default function ExpensesPage({
  isArabic,
  startWithForm = false,
  onStarted,
  onOpenCash,
  onOpenSettings,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  const auth = useAuth();
  const branchId = auth.branchId;
  const canRecord = auth.hasPermission("expense.record");
  const [options, setOptions] = useState<ExpenseOptions | null>(null);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [data, setData] = useState<ExpensePageData | null>(null);
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(startWithForm && canRecord);
  const [busyId, setBusyId] = useState<string | null>(null);
  const version = useRef(0);
  const keys = useRef(new Map<string, string>());

  useEffect(() => {
    if (startWithForm) onStarted?.();
  }, [startWithForm, onStarted]);

  // A quiet reload keeps the list on screen and never replaces the answer to newer filters.
  const load = useCallback(
    async (quiet = false) => {
      if (!branchId) {
        setLoading(false);
        return;
      }
      const mine = quiet ? version.current : ++version.current;
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      try {
        const [list, form, all] = await Promise.all([
          apiRequest<ExpensePageData>(
            `/expenses${query({
              branchId,
              status: filters.status,
              categoryId: filters.categoryId,
              method: filters.method,
              from: filters.from,
              to: filters.to,
              q: filters.q.trim(),
              page: String(page),
              pageSize: String(PAGE_SIZE),
            })}`,
          ),
          apiRequest<ExpenseOptions>(`/expenses/options${query({ branchId })}`),
          apiRequest<ExpenseCategory[]>("/expenses/categories"),
        ]);
        if (mine !== version.current) return;
        setData(list);
        setOptions(form);
        setCategories(all);
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine === version.current)
          setError(
            expenseError(
              reason,
              isArabic,
              p("تعذر تحميل المصروفات.", "Could not load the expenses."),
            ),
          );
      } finally {
        if (!quiet && mine === version.current) setLoading(false);
      }
    },
    [branchId, filters, page, isArabic],
  );

  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(() => load(true), {
    enabled: !loading && !formOpen && busyId === null,
  });

  const money = (amount: string, currency: string) =>
    formatCurrency(amount, currency, locale);

  function apply(next: Filters) {
    setDraft(next);
    setFilters(next);
    setPage(1);
  }

  async function act(expense: Expense, step: Step) {
    const amount = money(expense.amount, expense.currency);
    const name = `${categoryName(expense.category, isArabic)} · ${amount}`;
    let body: Record<string, string> = {};
    if (step === "approve") {
      const yes = await askConfirm({
        title: p(`الموافقة على ${name}؟`, `Approve ${name}?`),
        message:
          expense.method === "CASH"
            ? p(
                "يُسجَّل المصروف في الحسابات ويخرج المبلغ من الدرج المفتوح.",
                "The expense is posted, and the cash leaves the open drawer.",
              )
            : p(
                "يُسجَّل المصروف في الحسابات.",
                "The expense is posted to the accounts.",
              ),
        confirmLabel: p("موافقة", "Approve"),
      });
      if (!yes) return;
    } else if (step === "withdraw") {
      const yes = await askConfirm({
        title: p(`سحب ${name}؟`, `Withdraw ${name}?`),
        confirmLabel: p("سحب الطلب", "Withdraw"),
        tone: "danger",
      });
      if (!yes) return;
    } else {
      const reject = step === "reject";
      const text = await askText({
        title: reject
          ? p(`رفض ${name}؟`, `Reject ${name}?`)
          : p(`إلغاء ${name}؟`, `Reverse ${name}?`),
        ...(reject
          ? {}
          : {
              message:
                expense.method === "CASH"
                  ? p(
                      "يُسجَّل قيد عكسي ويعود المبلغ إلى الدرج المفتوح الآن.",
                      "An opposite entry is posted, and the cash goes back to the drawer open now.",
                    )
                  : p(
                      "يُسجَّل قيد عكسي في الحسابات.",
                      "An opposite entry is posted to the accounts.",
                    ),
            }),
        label: p("السبب", "Reason"),
        required: true,
        maxLength: 500,
        tone: "danger",
        confirmLabel: reject
          ? p("رفض", "Reject")
          : p("إلغاء المصروف", "Reverse"),
      });
      if (text === null) return;
      if (text.trim().length < 3) {
        notify(
          p(
            "اكتب السبب في ثلاثة أحرف على الأقل.",
            "Write a reason of at least three letters.",
          ),
          { tone: "error" },
        );
        return;
      }
      body = reject ? { note: text.trim() } : { reason: text.trim() };
    }

    const scope = `${step}:${expense.id}:${JSON.stringify(body)}`;
    const key = keys.current.get(scope) ?? newIdempotencyKey();
    keys.current.set(scope, key);
    setBusyId(expense.id);
    try {
      await apiRequest<Expense>(
        `/expenses/${encodeURIComponent(expense.id)}/${step}`,
        {
          method: "POST",
          body,
          ...(step === "approve" || step === "reverse"
            ? { headers: { "Idempotency-Key": key } }
            : {}),
        },
      );
      const done: Record<Step, string> = {
        approve: p("اعتُمد المصروف وسُجِّل.", "Expense approved and posted."),
        reject: p("رُفض المصروف.", "Expense rejected."),
        withdraw: p("سُحب المصروف.", "Expense withdrawn."),
        reverse: p("أُلغي المصروف بقيد عكسي.", "Expense reversed."),
      };
      notify(done[step], { tone: "success" });
    } catch (reason) {
      notify(
        expenseError(
          reason,
          isArabic,
          p("تعذر تنفيذ العملية.", "Could not do that."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusyId(null);
      await load();
    }
  }

  const columns: DataTableColumn<Expense>[] = [
    {
      key: "expense",
      header: p("المصروف", "Expense"),
      cell: (row) => (
        <div className="min-w-0 space-y-0.5">
          <p className="font-bold text-slate-900">
            {categoryName(row.category, isArabic)}
          </p>
          <p className="text-xs text-slate-500">
            <span className="tabular-nums" dir="ltr">
              {row.expenseNo}
            </span>
            {row.payee && ` · ${row.payee}`}
          </p>
          {row.purchase && (
            <p className="text-xs text-slate-500">
              {p("دفعة عن الشراء ", "Pays for purchase ")}
              <span className="tabular-nums" dir="ltr">
                {row.purchase.purchaseNo}
              </span>
            </p>
          )}
          {row.note && <p className="text-xs text-slate-500">{row.note}</p>}
          {row.decisionNote && (
            <p className="text-xs text-rose-700">{row.decisionNote}</p>
          )}
          {row.reversalReason && (
            <p className="text-xs text-rose-700">{row.reversalReason}</p>
          )}
        </div>
      ),
    },
    {
      key: "amount",
      header: p("المبلغ", "Amount"),
      cell: (row) => (
        <div className="space-y-1">
          <p className="font-bold tabular-nums">
            <bdi dir="ltr">{money(row.amount, row.currency)}</bdi>
          </p>
          <p className="text-xs text-slate-500">
            <PaymentMethodMark isArabic={isArabic} method={row.method} />
            {row.reference && (
              <span className="ms-1 tabular-nums">
                <bdi dir="ltr">{row.reference}</bdi>
              </span>
            )}
          </p>
        </div>
      ),
    },
    {
      key: "date",
      header: p("التاريخ", "Date"),
      cell: (row) => (
        <span className="tabular-nums">
          {formatDate(`${row.spentOn}T00:00:00Z`, locale, {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            timeZone: "UTC",
          })}
        </span>
      ),
    },
    {
      key: "by",
      header: p("سجّله", "Recorded by"),
      cell: (row) => (
        <div className="text-sm">
          <p>{row.requestedBy.name ?? p("غير معروف", "Unknown")}</p>
          {row.decidedBy && row.status !== "CANCELLED" && (
            <p className="text-xs text-slate-500">
              {p("القرار: ", "Decided by ")}
              {row.decidedBy.name ?? p("غير معروف", "Unknown")}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "status",
      header: p("الحالة", "Status"),
      cell: (row) => (
        <StatusBadge status={row.status} tone={STATUS_WORDS[row.status].tone}>
          {isArabic ? STATUS_WORDS[row.status].ar : STATUS_WORDS[row.status].en}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => {
        const busy = busyId === row.id;
        return (
          <div className="flex flex-wrap justify-end gap-2">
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
            {row.actions.withdraw && (
              <Button
                disabled={busy}
                onClick={() => void act(row, "withdraw")}
                size="sm"
                variant="tertiary"
              >
                {p("سحب الطلب", "Withdraw")}
              </Button>
            )}
            {row.actions.reverse && (
              <Button
                disabled={busy}
                onClick={() => void act(row, "reverse")}
                size="sm"
                variant="tertiary"
              >
                {p("إلغاء المصروف", "Reverse")}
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
  const totals = totalsByCurrency(data?.totals ?? []);
  const waiting = data?.pendingCount ?? 0;
  const addButton = canRecord && branchId && enabled && (
    <Button onClick={() => setFormOpen(true)}>
      {p("مصروف جديد", "New expense")}
    </Button>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        actions={
          <>
            {onOpenSettings && (
              <Button onClick={onOpenSettings} variant="secondary">
                {p("إعدادات المصروفات", "Expense settings")}
              </Button>
            )}
            {addButton}
          </>
        }
        description={p(
          "ما يصرفه الفرع، وما ينتظر الموافقة، ومجموع كل فئة.",
          "What the branch spends, what waits for approval, and each category's total.",
        )}
        eyebrow={p("الإدارة المالية", "Finance")}
        icon="expenses"
        title={p("المصروفات", "Expenses")}
      />

      {!branchId && (
        <EmptyState
          description={p(
            "المصروفات تُسجَّل لكل فرع بعملته.",
            "Expenses are recorded per branch, in its currency.",
          )}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      )}
      {branchId && !enabled && (
        <EmptyState
          action={
            onOpenSettings && (
              <Button onClick={onOpenSettings} variant="secondary">
                {p("فتح الإعدادات", "Open settings")}
              </Button>
            )
          }
          description={p(
            "المصروفات السابقة تبقى ظاهرة، ولا يُسجَّل جديد حتى تُفعَّل.",
            "Earlier expenses stay listed. No new one is recorded until it is switched on.",
          )}
          icon={<AppIcon name="expenses" variant="tile" />}
          title={p(
            "تسجيل المصروفات متوقف في هذا الفرع",
            "Recording expenses is off for this branch",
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

      {waiting > 0 && filters.status !== "PENDING" && (
        <Panel className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-bold text-slate-900">
            {waiting === 1
              ? p("مصروف واحد ينتظر الموافقة", "One expense waits for approval")
              : p(
                  `${waiting} مصروفات تنتظر الموافقة`,
                  `${waiting} expenses wait for approval`,
                )}
          </p>
          <Button
            onClick={() => apply({ ...EMPTY, status: "PENDING" })}
            size="sm"
            variant="secondary"
          >
            {p("عرضها", "Show them")}
          </Button>
        </Panel>
      )}

      {branchId && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            apply(draft);
          }}
        >
          <FilterBar
            activeCount={activeFilters}
            label={p("تصفية المصروفات", "Filter expenses")}
            onReset={() => apply(EMPTY)}
            resetLabel={p("مسح التصفية", "Clear filters")}
          >
            <SearchField
              clearLabel={p("مسح البحث", "Clear search")}
              label={p(
                "ابحث بالرقم أو المستفيد أو المرجع",
                "Search by number, payee or reference",
              )}
              onChange={(q) => setDraft((d) => ({ ...d, q }))}
              value={draft.q}
            />
            <SelectField
              label={p("الحالة", "Status")}
              onChange={(event) =>
                setDraft((d) => ({
                  ...d,
                  status: event.target.value as ExpenseStatus | "",
                }))
              }
              value={draft.status}
            >
              <option value="">{p("كل الحالات", "Every status")}</option>
              {EXPENSE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {isArabic ? STATUS_WORDS[status].ar : STATUS_WORDS[status].en}
                </option>
              ))}
            </SelectField>
            <SelectField
              label={p("الفئة", "Category")}
              onChange={(event) =>
                setDraft((d) => ({ ...d, categoryId: event.target.value }))
              }
              value={draft.categoryId}
            >
              <option value="">{p("كل الفئات", "Every category")}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {categoryName(category, isArabic)}
                </option>
              ))}
            </SelectField>
            <SelectField
              label={p("طريقة الدفع", "Paid by")}
              onChange={(event) =>
                setDraft((d) => ({
                  ...d,
                  method: event.target.value as ExpenseMethod | "",
                }))
              }
              value={draft.method}
            >
              <option value="">{p("كل الطرق", "Every method")}</option>
              {EXPENSE_METHODS.map((method) => (
                <option key={method} value={method}>
                  {paymentMethod(method, isArabic).name}
                </option>
              ))}
            </SelectField>
            <TextField
              label={p("من تاريخ", "From")}
              max={draft.to || undefined}
              onChange={(event) =>
                setDraft((d) => ({ ...d, from: event.target.value }))
              }
              type="date"
              value={draft.from}
            />
            <TextField
              label={p("إلى تاريخ", "To")}
              min={draft.from || undefined}
              onChange={(event) =>
                setDraft((d) => ({ ...d, to: event.target.value }))
              }
              type="date"
              value={draft.to}
            />
            <Button type="submit" variant="secondary">
              {p("تطبيق", "Apply")}
            </Button>
          </FilterBar>
        </form>
      )}

      {totals.map((group) => (
        <Panel key={group.currency}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-extrabold text-slate-900">
              {p("المصروفات المعتمدة", "Approved expenses")}
            </h2>
            <p className="text-lg font-black tabular-nums">
              <bdi dir="ltr">{money(group.amount, group.currency)}</bdi>
            </p>
          </div>
          <ul className="mt-3 space-y-3">
            {group.rows.map((row) => (
              <li key={row.categoryId}>
                <div className="flex justify-between gap-3 text-sm">
                  <span>{categoryName(row, isArabic)}</span>
                  <span className="tabular-nums">
                    <bdi dir="ltr">{money(row.amount, row.currency)}</bdi>
                  </span>
                </div>
                <LevelBar
                  kind="compare"
                  max={cents(group.rows[0]?.amount ?? "0")}
                  value={cents(row.amount)}
                />
              </li>
            ))}
          </ul>
        </Panel>
      ))}

      {branchId && (
        <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
          <DataTable
            columns={columns}
            empty={
              <EmptyState
                action={activeFilters === 0 ? addButton : undefined}
                description={
                  activeFilters > 0
                    ? p(
                        "غيّر التصفية أو امسحها.",
                        "Change the filters or clear them.",
                      )
                    : p(
                        "سجّل ما يصرفه الفرع ليظهر في صافي الربح.",
                        "Record what the branch spends so net profit counts it.",
                      )
                }
                icon={<AppIcon name="expenses" variant="tile" />}
                title={p("لا توجد مصروفات", "No expenses")}
              />
            }
            isArabic={isArabic}
            label={p("المصروفات", "Expenses")}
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
      )}

      {formOpen && branchId && enabled && (
        <ExpenseFormModal
          branchId={branchId}
          isArabic={isArabic}
          onClose={() => setFormOpen(false)}
          onOpenCash={onOpenCash}
          onSaved={(expense) => {
            setFormOpen(false);
            notify(
              expense.status === "PENDING"
                ? p(
                    "أُرسل المصروف للموافقة.",
                    "The expense was sent for approval.",
                  )
                : p("سُجِّل المصروف.", "Expense recorded."),
              { tone: "success" },
            );
            void load();
          }}
        />
      )}
    </div>
  );
}
