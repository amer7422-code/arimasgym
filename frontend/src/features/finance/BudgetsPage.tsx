import { useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, PageHeader, Panel } from "../../shared/ui/Primitives";
import { LevelBar } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { Amount, Answer, Notice } from "../accounting/AccountingParts";
import { accountingError, isZero } from "../accounting/accountingShared";
import { useAccounting } from "../accounting/useAccounting";
import { categoryName } from "../expenses/expensesShared";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import MonthStepper from "../payExtras/MonthStepper";
import {
  money,
  monthText,
  percentText,
  say,
  shiftMonth,
} from "../targets/targetsShared";
import BudgetsCopy from "./BudgetsCopy";
import BudgetsForm from "./BudgetsForm";
import {
  BUDGET_STATES,
  budgetsCsv,
  type BudgetRow,
  type Budgets,
} from "./budgetsShared";
import { isOut, withoutSign } from "./bankShared";

// FIN-PAGES-01: Finance → Budgets (budget.read). What a branch plans to spend in a month on each kind of expense, beside what it has
// spent. A budget warns and never stops an expense: the bell says when one is nearly spent, and the expense form shows what is left.
type Props = { isArabic: boolean; onOpenSettings?: () => void };
/** How far ahead a budget can be written. */
const MONTHS_AHEAD = 12;

export default function BudgetsPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId ?? undefined;
  const layout = useScreenLayout("budgets");
  const shown = (key: string) => isShown(layout, "columns", key);
  // Null is the branch's running month, whose name the server knows.
  const [month, setMonth] = useState<string | null>(null);
  const [open, setOpen] = useState<"write" | "copy" | null>(null);
  const [copying, setCopying] = useState(false);
  const read = useAccounting<Budgets>({
    group: `budgets:${branchId ?? "none"}:${month ?? "now"}`,
    path: branchId
      ? `/budgets${query({ branchId, month: month ?? undefined })}`
      : null,
    isArabic,
    fallback: p("تعذر تحميل الميزانيات.", "Could not load the budgets."),
    paused: open !== null || copying,
  });
  const data = read.data;

  async function copyBefore(budgets: Budgets) {
    setCopying(true);
    try {
      await apiRequest<Budgets>("/budgets/copy", {
        method: "POST",
        body: {
          branchId: budgets.branchId,
          month: shiftMonth(budgets.month, -1),
          to: [budgets.month],
        },
      });
      notify(p("نُسخت ميزانية الشهر السابق.", "The month before was copied."), {
        tone: "success",
      });
      await read.reload();
    } catch (reason) {
      notify(
        accountingError(
          reason,
          isArabic,
          p("تعذر نسخ الميزانية.", "Could not copy the budget."),
        ),
        { tone: "error" },
      );
    } finally {
      setCopying(false);
    }
  }

  const columns = (budgets: Budgets): DataTableColumn<BudgetRow>[] => {
    const amount = (value: string, className = "") => (
      <Amount
        className={className}
        currency={budgets.currency}
        isArabic={isArabic}
        value={value}
      />
    );
    return [
      {
        key: "category",
        header: p("الفئة", "Category"),
        cell: (row) => (
          <span className="font-bold text-slate-900">
            {categoryName(row.category, isArabic)}
            {!row.category.isActive && (
              <span className="ms-2 text-xs font-normal text-slate-500">
                {p("متوقفة", "off")}
              </span>
            )}
          </span>
        ),
        sortValue: (row) => categoryName(row.category, isArabic),
      },
      {
        key: "budget",
        header: p("الميزانية", "Budget"),
        cell: (row) => (row.budget ? amount(row.budget) : "—"),
        sortValue: (row) => (row.budget ? Number(row.budget) : null),
      },
      {
        key: "spent",
        header: p("صُرف", "Spent"),
        cell: (row) => (
          <div className="min-w-32 space-y-1">
            {amount(row.spent, "font-bold")}
            {row.budget && (
              <>
                <LevelBar
                  kind="used"
                  max={Number(row.budget)}
                  value={Number(row.spent)}
                  wide
                />
                {row.usedPercent !== null && (
                  <p className="text-xs tabular-nums text-slate-500">
                    {percentText(row.usedPercent, isArabic)}
                  </p>
                )}
              </>
            )}
          </div>
        ),
        sortValue: (row) => Number(row.spent),
      },
      {
        key: "waiting",
        header: p("بانتظار الموافقة", "Waiting for approval"),
        hidden: !shown("waiting"),
        cell: (row) => (isZero(row.waiting) ? "—" : amount(row.waiting)),
        sortValue: (row) => Number(row.waiting),
      },
      {
        key: "left",
        header: p("الباقي", "Left"),
        cell: (row) =>
          row.left === null ? (
            "—"
          ) : isOut(row.left) ? (
            <span className="text-rose-700">
              {p("تجاوز", "Over by")}{" "}
              {amount(withoutSign(row.left), "font-bold")}
            </span>
          ) : (
            amount(row.left, "font-bold")
          ),
        sortValue: (row) => (row.left === null ? null : Number(row.left)),
      },
      {
        key: "state",
        header: p("الحالة", "State"),
        cell: (row) => (
          <StatusBadge
            status={BUDGET_STATES[row.state].key}
            tone={BUDGET_STATES[row.state].tone}
          >
            {say(BUDGET_STATES[row.state], isArabic)}
          </StatusBadge>
        ),
      },
      {
        key: "previous",
        header: p("صُرف الشهر السابق", "Spent the month before"),
        hidden: !shown("previous"),
        cell: (row) => amount(row.previousSpent),
        sortValue: (row) => Number(row.previousSpent),
      },
    ];
  };

  const planned = data ? !isZero(data.totals.budget) : false;
  const before = data?.year.find(
    (one) => one.month === shiftMonth(data.month, -1),
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        actions={
          <div className="flex flex-wrap gap-2">
            {onOpenSettings && (
              <Button onClick={onOpenSettings} variant="secondary">
                {p("إعدادات الميزانيات", "Budget settings")}
              </Button>
            )}
            {auth.hasPermission("expense.read") && (
              <Button
                onClick={() => {
                  window.location.hash = "#/finance/expenses";
                }}
                variant="secondary"
              >
                {p("المصروفات", "Expenses")}
              </Button>
            )}
          </div>
        }
        description={p(
          "ما يخطط الفرع لصرفه في الشهر لكل فئة، بجانب ما صُرف فعلاً. الميزانية تنبّه ولا تمنع مصروفاً.",
          "What the branch plans to spend in the month on each category, beside what it spent. A budget warns and never stops an expense.",
        )}
        eyebrow={p("الإدارة المالية", "Finance")}
        icon="budgets"
        title={p("الميزانيات", "Budgets")}
      />
      {!branchId ? (
        <EmptyState
          description={p(
            "لكل فرع ميزانيته.",
            "Each branch has its own budgets.",
          )}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      ) : (
        <>
          <MonthStepper
            isArabic={isArabic}
            last={
              data ? shiftMonth(data.currentMonth, MONTHS_AHEAD) : undefined
            }
            month={month ?? data?.currentMonth}
            onChange={setMonth}
            thisMonth={data?.currentMonth}
          />
          <Answer isArabic={isArabic} read={read}>
            {(budgets) => (
              <>
                {!planned && (
                  <Notice
                    action={
                      budgets.can.manage && (
                        <div className="flex flex-wrap gap-2">
                          {before &&
                            !isZero(before.budget) &&
                            isShown(layout, "buttons", "copy") && (
                              <Button
                                loading={copying}
                                onClick={() => void copyBefore(budgets)}
                                size="sm"
                                variant="secondary"
                              >
                                {p("نسخ الشهر السابق", "Copy the month before")}
                              </Button>
                            )}
                          <Button onClick={() => setOpen("write")} size="sm">
                            {p("كتابة الميزانية", "Write the budget")}
                          </Button>
                        </div>
                      )
                    }
                  >
                    {p(
                      `لا ميزانية في ${monthText(budgets.month, isArabic)} بعد.`,
                      `No budget for ${monthText(budgets.month, isArabic)} yet.`,
                    )}
                  </Notice>
                )}
                {planned && (
                  <Panel className="space-y-3">
                    <dl className="grid gap-4 sm:grid-cols-3">
                      <div>
                        <dt className="text-xs text-slate-500">
                          {p("ميزانية الشهر", "The month's budget")}
                        </dt>
                        <dd className="text-lg font-black">
                          <Amount
                            currency={budgets.currency}
                            isArabic={isArabic}
                            value={budgets.totals.budget}
                          />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">
                          {p("صُرف منها", "Spent of it")}
                        </dt>
                        <dd className="text-lg font-black">
                          <Amount
                            currency={budgets.currency}
                            isArabic={isArabic}
                            value={budgets.totals.spent}
                          />
                          {budgets.totals.usedPercent !== null && (
                            <span className="ms-2 text-sm font-normal text-slate-500">
                              {percentText(
                                budgets.totals.usedPercent,
                                isArabic,
                              )}
                            </span>
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">
                          {isOut(budgets.totals.left)
                            ? p("تجاوزها بمقدار", "Over by")
                            : p("الباقي", "Left")}
                        </dt>
                        <dd
                          className={`text-lg font-black ${isOut(budgets.totals.left) ? "text-rose-700" : ""}`}
                        >
                          <Amount
                            currency={budgets.currency}
                            isArabic={isArabic}
                            value={withoutSign(budgets.totals.left)}
                          />
                        </dd>
                      </div>
                    </dl>
                    <LevelBar
                      kind="used"
                      max={Number(budgets.totals.budget)}
                      value={Number(budgets.totals.spent)}
                      wide
                    />
                    {!isZero(budgets.totals.unplanned) && (
                      <p className="text-sm text-slate-600">
                        {p(
                          `وصُرف ${money(budgets.totals.unplanned, budgets.currency, isArabic)} في فئات بلا ميزانية.`,
                          `Another ${money(budgets.totals.unplanned, budgets.currency, isArabic)} went to categories without a budget.`,
                        )}
                      </p>
                    )}
                  </Panel>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  {isShown(layout, "buttons", "export") && (
                    <Button
                      onClick={() =>
                        downloadText(
                          `budgets-${budgets.month}.csv`,
                          budgetsCsv(budgets, isArabic),
                        )
                      }
                      size="sm"
                      variant="secondary"
                    >
                      {p("تنزيل", "Download")}
                    </Button>
                  )}
                  {budgets.can.manage && planned && (
                    <>
                      {isShown(layout, "buttons", "copy") && (
                        <Button
                          onClick={() => setOpen("copy")}
                          size="sm"
                          variant="secondary"
                        >
                          {p("نسخ إلى أشهر أخرى", "Copy to other months")}
                        </Button>
                      )}
                      <Button onClick={() => setOpen("write")} size="sm">
                        {p("تعديل الميزانية", "Change the budget")}
                      </Button>
                    </>
                  )}
                </div>
                <DataTable
                  columns={columns(budgets)}
                  empty={
                    <EmptyState
                      description={p(
                        "أضف فئات المصروفات من إعدادات المصروفات أولاً.",
                        "Add expense categories in the expense settings first.",
                      )}
                      icon={<AppIcon name="expenses" variant="tile" />}
                      title={p("لا فئات مصروفات", "No expense categories")}
                    />
                  }
                  isArabic={isArabic}
                  label={p("ميزانية كل فئة", "Each category's budget")}
                  pageSize={0}
                  rowKey={(row) => row.category.id}
                  rows={budgets.rows}
                />
                {shown("year") && (
                  <section className="space-y-3">
                    <h2 className="font-extrabold text-slate-900">
                      {p(
                        `سنة ${budgets.month.slice(0, 4)}`,
                        `The year ${budgets.month.slice(0, 4)}`,
                      )}
                    </h2>
                    <DataTable
                      columns={[
                        {
                          key: "month",
                          header: p("الشهر", "Month"),
                          cell: (one) => (
                            <button
                              aria-current={
                                one.month === budgets.month ? "true" : undefined
                              }
                              className="min-h-11 font-bold text-violet-700 hover:underline"
                              onClick={() =>
                                setMonth(
                                  one.month === budgets.currentMonth
                                    ? null
                                    : one.month,
                                )
                              }
                              type="button"
                            >
                              {monthText(one.month, isArabic)}
                            </button>
                          ),
                        },
                        {
                          key: "budget",
                          header: p("الميزانية", "Budget"),
                          cell: (one) =>
                            isZero(one.budget) ? (
                              "—"
                            ) : (
                              <Amount
                                currency={budgets.currency}
                                isArabic={isArabic}
                                value={one.budget}
                              />
                            ),
                        },
                        {
                          key: "spent",
                          header: p("كل ما صُرف", "Everything spent"),
                          cell: (one) => (
                            <div className="min-w-32 space-y-1">
                              <Amount
                                currency={budgets.currency}
                                isArabic={isArabic}
                                value={one.spent}
                              />
                              {!isZero(one.budget) && (
                                <LevelBar
                                  kind="used"
                                  max={Number(one.budget)}
                                  value={Number(one.spent)}
                                  wide
                                />
                              )}
                            </div>
                          ),
                        },
                      ]}
                      isArabic={isArabic}
                      label={p("أشهر السنة", "The months of the year")}
                      pageSize={0}
                      rowKey={(one) => one.month}
                      rows={budgets.year}
                    />
                  </section>
                )}
                {open === "write" && (
                  <BudgetsForm
                    data={budgets}
                    isArabic={isArabic}
                    onClose={() => setOpen(null)}
                    onSaved={() => {
                      setOpen(null);
                      void read.reload();
                    }}
                  />
                )}
                {open === "copy" && (
                  <BudgetsCopy
                    data={budgets}
                    isArabic={isArabic}
                    onClose={() => setOpen(null)}
                    onSaved={() => {
                      setOpen(null);
                      void read.reload();
                    }}
                  />
                )}
              </>
            )}
          </Answer>
        </>
      )}
    </div>
  );
}
