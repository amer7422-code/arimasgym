import { useState } from "react";
import AppIcon from "../../shared/ui/AppIcon";
import {
  Button,
  SelectField,
  StatusBadge,
  TextField,
} from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState } from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import { Amount, Answer } from "./AccountingParts";
import {
  SOURCE_KEYS,
  dayText,
  entriesCsv,
  sourceText,
  type Entry,
  type EntryPage,
} from "./accountingShared";
import { memoText } from "./entryNotes";
import { useAccounting } from "./useAccounting";

// ACC-02: every entry of the journal, whatever made it: a sale, a payment, an expense, salaries, or a person.
type Props = {
  branchId?: string;
  isArabic: boolean;
  canExport: boolean;
  onOpenEntry: (id: string) => void;
};
type Filters = { q: string; source: string; from: string; to: string };
const EMPTY: Filters = { q: "", source: "", from: "", to: "" };
const PAGE_SIZE = 25;

export default function EntriesTab({
  branchId,
  isArabic,
  canExport,
  onOpenEntry,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [draft, setDraft] = useState(EMPTY);
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const read = useAccounting<EntryPage>({
    group: `entries:${branchId ?? "all"}`,
    path: `/accounting/entries${query({
      branchId,
      q: filters.q.trim(),
      source: filters.source,
      from: filters.from,
      to: filters.to,
      page: String(page),
      pageSize: String(PAGE_SIZE),
    })}`,
    isArabic,
    fallback: p("تعذر تحميل القيود.", "Could not load the entries."),
  });

  function apply(next: Filters) {
    setDraft(next);
    setFilters(next);
    setPage(1);
  }

  const columns: DataTableColumn<Entry>[] = [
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
        <div className="space-y-0.5">
          <p className="font-bold text-slate-900">
            {sourceText(row.sourceType, isArabic)}
          </p>
          {row.memo && (
            <p className="text-xs text-slate-500">
              <bdi>{memoText(row.memo, isArabic)}</bdi>
            </p>
          )}
          {row.reversedById && (
            <StatusBadge status="REVERSED">
              {p("أُلغي بقيد عكسي", "Reversed")}
            </StatusBadge>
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
      key: "amount",
      header: p("المبلغ", "Amount"),
      cell: (row) => (
        <Amount
          className="font-bold"
          currency={row.currency}
          isArabic={isArabic}
          value={row.total}
        />
      ),
    },
    {
      key: "by",
      header: p("سجّله", "Recorded by"),
      cell: (row) => row.createdBy?.name ?? p("التطبيق", "The app"),
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => (
        <Button
          onClick={() => onOpenEntry(row.id)}
          size="sm"
          variant="secondary"
        >
          {p("التفاصيل", "Details")}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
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
          label={p("تصفية القيود", "Filter entries")}
          onReset={() => apply(EMPTY)}
          resetLabel={p("مسح التصفية", "Clear filters")}
        >
          <SearchField
            clearLabel={p("مسح البحث", "Clear search")}
            label={p(
              "ابحث برقم المستند أو كلمة من البيان",
              "Search by document number or a word of the note",
            )}
            onChange={(q) => setDraft((d) => ({ ...d, q }))}
            value={draft.q}
          />
          <SelectField
            label={p("المصدر", "Source")}
            onChange={(event) =>
              setDraft((d) => ({ ...d, source: event.target.value }))
            }
            value={draft.source}
          >
            <option value="">{p("كل المصادر", "Every source")}</option>
            {SOURCE_KEYS.map((source) => (
              <option key={source} value={source}>
                {sourceText(source, isArabic)}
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
          <div className="space-y-3 rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
            {canExport && data.items.length > 0 && (
              <div className="flex justify-end">
                <Button
                  onClick={() =>
                    downloadText(
                      `entries-${data.page}.csv`,
                      entriesCsv(data.items, isArabic),
                    )
                  }
                  size="sm"
                  variant="secondary"
                >
                  {p("تنزيل هذه الصفحة", "Download this page")}
                </Button>
              </div>
            )}
            <DataTable
              columns={columns}
              empty={
                <EmptyState
                  description={p(
                    "كل بيع أو دفعة أو مصروف يضيف قيده هنا تلقائياً.",
                    "Every sale, payment or expense adds its entry here by itself.",
                  )}
                  icon={<AppIcon name="accounting" variant="tile" />}
                  title={p("لا قيود هنا", "No entries here")}
                />
              }
              isArabic={isArabic}
              label={p("القيود", "Entries")}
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
        )}
      </Answer>
    </div>
  );
}
