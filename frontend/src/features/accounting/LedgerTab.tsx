import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, SelectField } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, Panel } from "../../shared/ui/Primitives";
import { FilterBar } from "../../shared/ui/SearchField";
import { notify } from "../../shared/ui/Toast";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import { say } from "../targets/targetsShared";
import { Amount, Answer, RangeFields } from "./AccountingParts";
import {
  ACCOUNT_TYPES,
  TYPE_ORDER,
  accountText,
  accountingError,
  dayText,
  isZero,
  ledgerCsv,
  sourceText,
  type Account,
  type Ledger,
  type LedgerRow,
  type Range,
} from "./accountingShared";
import { memoText } from "./entryNotes";
import { useAccounting } from "./useAccounting";

// ACC-02: one account, line by line, with its balance before, after every line and at the end.
type Props = {
  branchId?: string;
  isArabic: boolean;
  today: string;
  account: string;
  range: Range;
  canExport: boolean;
  onAccount: (code: string) => void;
  onRange: (range: Range) => void;
  onOpenEntry: (id: string) => void;
};
const PAGE_SIZE = 50;
const MAX_FILE_PAGE = 100;

export default function LedgerTab({
  branchId,
  isArabic,
  today,
  account,
  range,
  canExport,
  onAccount,
  onRange,
  onOpenEntry,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [currency, setCurrency] = useState("");
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const scope = `${branchId ?? "all"}:${account}:${range.from}:${range.to}`;
  // Another account or other days start from their first page, in the branch's own currency.
  useEffect(() => {
    setPage(1);
    setCurrency("");
  }, [scope]);

  const chart = useAccounting<Account[]>({
    group: "chart",
    path: "/accounting/accounts",
    isArabic,
    fallback: p(
      "تعذر تحميل دليل الحسابات.",
      "Could not load the chart of accounts.",
    ),
  });
  const path = (ofPage: number, pageSize: number) =>
    `/accounting/ledger${query({
      branchId,
      account,
      from: range.from,
      to: range.to,
      currency,
      page: String(ofPage),
      pageSize: String(pageSize),
    })}`;
  const read = useAccounting<Ledger>({
    group: scope,
    path: account ? path(page, PAGE_SIZE) : null,
    isArabic,
    fallback: p("تعذر تحميل دفتر الأستاذ.", "Could not load the ledger."),
  });

  async function download(ledger: Ledger) {
    setSaving(true);
    try {
      const items: LedgerRow[] = [];
      const pages = Math.ceil(ledger.total / MAX_FILE_PAGE);
      for (let one = 1; one <= pages; one += 1)
        items.push(
          ...(await apiRequest<Ledger>(path(one, MAX_FILE_PAGE))).items,
        );
      downloadText(
        `ledger-${ledger.account.code}-${ledger.from}-${ledger.to}.csv`,
        ledgerCsv(ledger, items, isArabic),
      );
    } catch (reason) {
      notify(
        accountingError(
          reason,
          isArabic,
          p("تعذر تجهيز الملف.", "Could not prepare the file."),
        ),
        { tone: "error" },
      );
    } finally {
      setSaving(false);
    }
  }

  const columns = (ledger: Ledger): DataTableColumn<LedgerRow>[] => {
    const figure = (value: string) =>
      isZero(value) ? (
        "—"
      ) : (
        <Amount currency={ledger.currency} isArabic={isArabic} value={value} />
      );
    return [
      {
        key: "date",
        header: p("التاريخ", "Date"),
        cell: (row) => (
          <span className="tabular-nums">{dayText(row.day, isArabic)}</span>
        ),
      },
      {
        key: "source",
        header: p("المصدر", "Source"),
        cell: (row) => (
          <div>
            <button
              className="min-h-11 rounded-md text-start font-bold text-violet-700 hover:underline"
              onClick={() => onOpenEntry(row.entryId)}
              type="button"
            >
              {sourceText(row.sourceType, isArabic)}
            </button>
            {row.memo && (
              <p className="text-xs text-slate-500">
                <bdi>{memoText(row.memo, isArabic)}</bdi>
              </p>
            )}
          </div>
        ),
      },
      {
        key: "branch",
        header: p("الفرع", "Branch"),
        hidden: branchId !== undefined,
        cell: (row) => row.branchName,
      },
      {
        key: "debit",
        header: p("مدين", "Debit"),
        align: "end",
        cell: (row) => figure(row.debit),
      },
      {
        key: "credit",
        header: p("دائن", "Credit"),
        align: "end",
        cell: (row) => figure(row.credit),
      },
      {
        key: "balance",
        header: p("الرصيد", "Balance"),
        align: "end",
        cell: (row) => (
          <Amount
            className="font-bold"
            currency={ledger.currency}
            isArabic={isArabic}
            value={row.balance}
          />
        ),
      },
    ];
  };

  const choices = chart.data?.filter((one) => !one.isHeading) ?? [];

  return (
    <div className="space-y-4">
      <FilterBar label={p("الحساب والفترة", "Account and period")}>
        <SelectField
          label={p("الحساب", "Account")}
          onChange={(event) => onAccount(event.target.value)}
          value={account}
        >
          <option value="">{p("اختر الحساب", "Choose an account")}</option>
          {TYPE_ORDER.map((type) => {
            const own = choices.filter((one) => one.type === type);
            return (
              own.length > 0 && (
                <optgroup key={type} label={say(ACCOUNT_TYPES[type], isArabic)}>
                  {own.map((one) => (
                    <option key={one.code} value={one.code}>
                      {`${one.code} · ${accountText(one, isArabic)}`}
                    </option>
                  ))}
                </optgroup>
              )
            );
          })}
        </SelectField>
        <RangeFields
          isArabic={isArabic}
          onChange={onRange}
          range={range}
          today={today}
        />
        {read.data && read.data.currencies.length > 1 && (
          <SelectField
            label={p("العملة", "Currency")}
            onChange={(event) => {
              setCurrency(event.target.value);
              setPage(1);
            }}
            value={read.data.currency}
          >
            {read.data.currencies.map((one) => (
              <option key={one} value={one}>
                {one}
              </option>
            ))}
          </SelectField>
        )}
      </FilterBar>
      {!account ? (
        <EmptyState
          description={p(
            "يظهر رصيده قبل الفترة وبعد كل قيد، مثل كشف الحساب.",
            "Its balance shows before the period and after every entry, like a statement.",
          )}
          icon={<AppIcon name="accounting" variant="tile" />}
          title={p("اختر حساباً لفتح دفتره", "Choose an account to open")}
        />
      ) : (
        <Answer isArabic={isArabic} read={read}>
          {(ledger) => (
            <Panel className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h2 className="text-lg font-black">
                  {accountText(ledger.account, isArabic)}
                </h2>
                {canExport && ledger.total > 0 && (
                  <Button
                    loading={saving}
                    onClick={() => void download(ledger)}
                    size="sm"
                    variant="secondary"
                  >
                    {p("تنزيل", "Download")}
                  </Button>
                )}
              </div>
              <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[
                  {
                    label: p("رصيد أول المدة", "Opening balance"),
                    value: ledger.opening,
                  },
                  { label: p("مجموع المدين", "Debits"), value: ledger.debit },
                  { label: p("مجموع الدائن", "Credits"), value: ledger.credit },
                  {
                    label: p("رصيد آخر المدة", "Closing balance"),
                    value: ledger.closing,
                  },
                ].map((figure) => (
                  <div key={figure.label}>
                    <dt className="text-xs text-slate-500">{figure.label}</dt>
                    <dd className="font-black">
                      <Amount
                        currency={ledger.currency}
                        isArabic={isArabic}
                        value={figure.value}
                      />
                    </dd>
                  </div>
                ))}
              </dl>
              <DataTable
                columns={columns(ledger)}
                empty={
                  <EmptyState
                    description={p("جرّب فترة أطول.", "Try a longer period.")}
                    icon={<AppIcon name="accounting" variant="tile" />}
                    title={p(
                      "لا حركة في هذه الفترة",
                      "Nothing was posted in this period",
                    )}
                  />
                }
                isArabic={isArabic}
                label={p("حركة الحساب", "The account's lines")}
                loading={read.loading}
                pagination={{
                  page: ledger.page,
                  pages: Math.max(1, Math.ceil(ledger.total / ledger.pageSize)),
                  total: ledger.total,
                  onPage: setPage,
                }}
                rowKey={(row) => `${row.entryId}:${ledger.items.indexOf(row)}`}
                rows={ledger.items}
              />
            </Panel>
          )}
        </Answer>
      )}
    </div>
  );
}
