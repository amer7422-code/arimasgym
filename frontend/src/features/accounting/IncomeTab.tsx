import { useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import type { ScreenLayout } from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { askText } from "../../shared/ui/ConfirmDialog";
import {
  Button,
  SelectField,
  StatusBadge,
  TextField,
} from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, Panel } from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { LevelBar, PaymentMethodMark } from "../../shared/ui/Shapes";
import { paymentMethod } from "../../shared/ui/statusSymbols";
import { notify } from "../../shared/ui/Toast";
import { newIdempotencyKey, query } from "../hr/hrShared";
import { money } from "../targets/targetsShared";
import { Amount, Answer } from "./AccountingParts";
import IncomeForm from "./IncomeForm";
import {
  INCOME_METHODS,
  accountText,
  accountingError,
  dayText,
  incomeByCurrency,
  personText,
  type AccountingOptions,
  type Income,
  type IncomeMethod,
  type IncomePage,
} from "./accountingShared";
import { useAccounting } from "./useAccounting";

// ACC-02: other income: what came in, from whom and into which account, with the total of each kind for the same filters.
type Props = {
  branchId?: string;
  options: AccountingOptions | null;
  layout: ScreenLayout;
  isArabic: boolean;
  /** A number another part of the page asked for. */
  initialSearch: string;
  onChanged: () => void;
  onOpenEntry: (id: string) => void;
};
type Filters = {
  q: string;
  method: IncomeMethod | "";
  from: string;
  to: string;
};
const EMPTY: Filters = { q: "", method: "", from: "", to: "" };
const PAGE_SIZE = 25;

export default function IncomeTab({
  branchId,
  options,
  layout,
  isArabic,
  initialSearch,
  onChanged,
  onOpenEntry,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [draft, setDraft] = useState<Filters>({ ...EMPTY, q: initialSearch });
  const [filters, setFilters] = useState<Filters>({
    ...EMPTY,
    q: initialSearch,
  });
  const [page, setPage] = useState(1);
  const [writing, setWriting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const keys = useRef(new Map<string, string>());
  const read = useAccounting<IncomePage>({
    group: `income:${branchId ?? "all"}`,
    path: `/accounting/income${query({
      branchId,
      q: filters.q.trim(),
      method: filters.method,
      from: filters.from,
      to: filters.to,
      page: String(page),
      pageSize: String(PAGE_SIZE),
    })}`,
    isArabic,
    fallback: p("تعذر تحميل الإيرادات.", "Could not load the income."),
    paused: writing || busyId !== null,
  });
  const canRecord = options?.can.recordIncome ?? false;

  function apply(next: Filters) {
    setDraft(next);
    setFilters(next);
    setPage(1);
  }

  async function reverse(income: Income) {
    const name = `${accountText(income.account, isArabic)} · ${money(income.amount, income.currency, isArabic)}`;
    const text = await askText({
      title: p(`إلغاء ${name}؟`, `Reverse ${name}?`),
      message:
        income.method === "CASH"
          ? p(
              "يُسجَّل قيد عكسي، ويخرج المبلغ من الدرج المفتوح الآن.",
              "An opposite entry is posted, and the cash leaves the drawer open now.",
            )
          : p(
              "يُسجَّل قيد عكسي في الحسابات.",
              "An opposite entry is posted to the accounts.",
            ),
      label: p("السبب", "Reason"),
      required: true,
      maxLength: 500,
      tone: "danger",
      confirmLabel: p("إلغاء الإيراد", "Reverse"),
    });
    if (text === null) return;
    const reason = text.trim();
    if (reason.length < 3) {
      notify(
        p(
          "اكتب السبب في ثلاثة أحرف على الأقل.",
          "Write a reason of at least three letters.",
        ),
        { tone: "error" },
      );
      return;
    }
    const scope = `${income.id}:${reason}`;
    const key = keys.current.get(scope) ?? newIdempotencyKey();
    keys.current.set(scope, key);
    setBusyId(income.id);
    try {
      await apiRequest<Income>(
        `/accounting/income/${encodeURIComponent(income.id)}/reverse`,
        {
          method: "POST",
          body: { reason },
          headers: { "Idempotency-Key": key },
        },
      );
      notify(p("أُلغي الإيراد بقيد عكسي.", "Income reversed."), {
        tone: "success",
      });
      onChanged();
    } catch (refusal) {
      notify(
        accountingError(
          refusal,
          isArabic,
          p("تعذر إلغاء الإيراد.", "Could not reverse the income."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusyId(null);
      await read.reload();
    }
  }

  const columns: DataTableColumn<Income>[] = [
    {
      key: "income",
      header: p("الإيراد", "Income"),
      cell: (row) => (
        <div className="min-w-0 space-y-0.5">
          <p className="font-bold text-slate-900">
            {accountText(row.account, isArabic)}
          </p>
          <p className="text-xs text-slate-500">
            <span className="tabular-nums" dir="ltr">
              {row.incomeNo}
            </span>
            {row.payer && ` · ${row.payer}`}
            {!branchId && ` · ${row.branchName}`}
          </p>
          {row.note && <p className="text-xs text-slate-500">{row.note}</p>}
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
          <Amount
            className="font-bold"
            currency={row.currency}
            isArabic={isArabic}
            value={row.amount}
          />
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
      header: p("تاريخ الاستلام", "Received on"),
      cell: (row) => (
        <span className="tabular-nums">
          {dayText(row.receivedOn, isArabic)}
        </span>
      ),
    },
    {
      key: "by",
      header: p("سجّله", "Recorded by"),
      cell: (row) => personText(row.recordedBy, isArabic),
    },
    {
      key: "status",
      header: p("الحالة", "Status"),
      cell: (row) =>
        row.status === "POSTED" ? (
          <StatusBadge status="POSTED" tone="success">
            {p("مسجّل", "Recorded")}
          </StatusBadge>
        ) : (
          <StatusBadge status="REVERSED">
            {p("أُلغي بقيد عكسي", "Reversed")}
          </StatusBadge>
        ),
    },
    {
      key: "actions",
      header: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            onClick={() => onOpenEntry(row.entryId)}
            size="sm"
            variant="secondary"
          >
            {p("القيد", "Entry")}
          </Button>
          {row.actions.reverse && (
            <Button
              loading={busyId === row.id}
              onClick={() => void reverse(row)}
              size="sm"
              variant="tertiary"
            >
              {p("إلغاء الإيراد", "Reverse")}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {canRecord && (
        <div className="flex justify-end">
          <Button onClick={() => setWriting(true)}>
            {p("إيراد جديد", "New income")}
          </Button>
        </div>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          apply(draft);
        }}
      >
        <FilterBar
          activeCount={
            Object.values(filters).filter((value) => value.trim() !== "").length
          }
          label={p("تصفية الإيرادات", "Filter income")}
          onReset={() => apply(EMPTY)}
          resetLabel={p("مسح التصفية", "Clear filters")}
        >
          <SearchField
            clearLabel={p("مسح البحث", "Clear search")}
            label={p(
              "ابحث بالرقم أو الدافع أو المرجع",
              "Search by number, payer or reference",
            )}
            onChange={(q) => setDraft((d) => ({ ...d, q }))}
            value={draft.q}
          />
          <SelectField
            label={p("طريقة الدفع", "Paid by")}
            onChange={(event) =>
              setDraft((d) => ({
                ...d,
                method: event.target.value as IncomeMethod | "",
              }))
            }
            value={draft.method}
          >
            <option value="">{p("كل الطرق", "Every method")}</option>
            {INCOME_METHODS.map((method) => (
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
      <Answer isArabic={isArabic} read={read}>
        {(data) => (
          <>
            {incomeByCurrency(data.totals).map((group) => {
              const most = Math.max(
                1,
                ...group.rows.map((row) => Number(row.amount)),
              );
              return (
                <Panel key={group.currency}>
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="font-extrabold text-slate-900">
                      {p("مجموع الإيرادات الأخرى", "Other income in total")}
                    </h2>
                    <p className="text-lg font-black">
                      <Amount
                        currency={group.currency}
                        isArabic={isArabic}
                        value={group.amount}
                      />
                    </p>
                  </div>
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {group.rows.map((row) => (
                      <li key={row.code}>
                        <p className="flex justify-between gap-3 text-sm">
                          <span>{accountText(row, isArabic)}</span>
                          <Amount
                            className="font-bold"
                            currency={row.currency}
                            isArabic={isArabic}
                            value={row.amount}
                          />
                        </p>
                        <LevelBar
                          kind="compare"
                          max={most}
                          value={Number(row.amount)}
                        />
                      </li>
                    ))}
                  </ul>
                </Panel>
              );
            })}
            <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
              <DataTable
                columns={columns}
                empty={
                  <EmptyState
                    action={
                      canRecord && (
                        <Button onClick={() => setWriting(true)}>
                          {p("إيراد جديد", "New income")}
                        </Button>
                      )
                    }
                    description={p(
                      "سجّل هنا ما يدخل النادي من غير الاشتراكات والمتجر والخدمات، مثل تأجير ركن أو رعاية.",
                      "Record what comes in besides subscriptions, the shop and services, such as rent of a corner or a sponsor.",
                    )}
                    icon={<AppIcon name="accounting" variant="tile" />}
                    title={p("لا إيرادات أخرى هنا", "No other income here")}
                  />
                }
                isArabic={isArabic}
                label={p("الإيرادات الأخرى", "Other income")}
                loading={read.loading}
                pagination={{
                  page: data.page,
                  pages: Math.max(1, Math.ceil(data.total / data.pageSize)),
                  total: data.total,
                  onPage: setPage,
                }}
                rowKey={(row) => row.id}
                rows={data.items}
              />
            </div>
          </>
        )}
      </Answer>
      {writing && options && (
        <IncomeForm
          isArabic={isArabic}
          layout={layout}
          onClose={() => setWriting(false)}
          onSaved={() => {
            setWriting(false);
            notify(p("سُجِّل الإيراد في الحسابات.", "Income recorded."), {
              tone: "success",
            });
            onChanged();
            void read.reload();
          }}
          options={options}
        />
      )}
    </div>
  );
}
