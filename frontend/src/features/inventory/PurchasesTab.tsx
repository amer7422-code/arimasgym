import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatCurrency, formatDate } from "../../shared/formatters";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, SelectField, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, InlineAlert, Panel } from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { query } from "../hr/hrShared";
import {
  inventoryError,
  purchaseState,
  type PurchasePage,
  type PurchaseRow,
} from "./inventoryShared";
import PurchaseModal from "./PurchaseModal";

// INV-01: what the branch bought and what it still owes.

type Show = "" | "owed" | "CANCELLED";
type Props = {
  isArabic: boolean;
  branchId: string;
  canPay: boolean;
  /** Set when a supplier's "purchases" button opened the list. */
  supplier: { id: string; name: string } | null;
  onAllSuppliers: () => void;
  onBuy?: () => void;
  /** A purchase just recorded opens by itself, so it can be paid. */
  openId: string | null;
  onOpen: (id: string | null) => void;
};
const PAGE_SIZE = 25;

export default function PurchasesTab({
  isArabic,
  branchId,
  canPay,
  supplier,
  onAllSuppliers,
  onBuy,
  openId,
  onOpen,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  const [data, setData] = useState<PurchasePage | null>(null);
  const [words, setWords] = useState("");
  const [applied, setApplied] = useState("");
  const [show, setShow] = useState<Show>("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      const mine = quiet ? version.current : ++version.current;
      if (!quiet) setLoading(true);
      try {
        const answer = await apiRequest<PurchasePage>(
          `/purchases${query({
            branchId,
            supplierId: supplier?.id ?? "",
            owed: show === "owed" ? "1" : "",
            status: show === "CANCELLED" ? show : "",
            q: applied.trim(),
            page: String(page),
            pageSize: String(PAGE_SIZE),
          })}`,
        );
        if (mine !== version.current) return;
        setData(answer);
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine === version.current)
          setError(
            inventoryError(
              reason,
              isArabic,
              p("تعذر تحميل المشتريات.", "Could not load the purchases."),
            ),
          );
      } finally {
        if (!quiet && mine === version.current) setLoading(false);
      }
    },
    [branchId, supplier?.id, show, applied, page, isArabic],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(() => load(true), { enabled: !loading && openId === null });

  const money = (value: string, currency: string) =>
    formatCurrency(value, currency, locale);
  const columns: DataTableColumn<PurchaseRow>[] = [
    {
      key: "purchase",
      header: p("الشراء", "Purchase"),
      cell: (row) => (
        <div className="min-w-0">
          <p className="font-bold text-slate-900">
            {row.supplier?.name ?? p("بلا مورد", "No supplier")}
          </p>
          <p className="text-xs text-slate-500">
            <span className="tabular-nums" dir="ltr">
              {row.purchaseNo}
            </span>
            {row.supplierInvoiceNo && ` · ${row.supplierInvoiceNo}`}
          </p>
        </div>
      ),
    },
    {
      key: "date",
      header: p("التاريخ", "Date"),
      cell: (row) => (
        <span className="whitespace-nowrap tabular-nums">
          {formatDate(`${row.purchasedOn}T00:00:00Z`, locale, {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            timeZone: "UTC",
          })}
        </span>
      ),
    },
    {
      key: "total",
      header: p("المجموع", "Total"),
      cell: (row) => (
        <span className="font-bold tabular-nums">
          {money(row.total, row.currency)}
        </span>
      ),
    },
    {
      key: "owed",
      header: p("الباقي", "Left to pay"),
      cell: (row) => (
        <span className="tabular-nums">
          {row.status === "CANCELLED" ? "—" : money(row.owed, row.currency)}
        </span>
      ),
    },
    {
      key: "status",
      header: p("الحالة", "Status"),
      cell: (row) => {
        const state = purchaseState(row);
        return (
          <StatusBadge tone={state.tone}>
            {isArabic ? state.ar : state.en}
          </StatusBadge>
        );
      },
    },
    {
      key: "open",
      header: "",
      label: p("التفاصيل", "Details"),
      align: "end",
      cell: (row) => (
        <Button onClick={() => onOpen(row.id)} size="sm" variant="secondary">
          {p("التفاصيل", "Details")}
        </Button>
      ),
    },
  ];
  const filtered = Boolean(applied || show || supplier);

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
      {data?.owed.map((owed) => (
        <Panel
          className="flex flex-wrap items-center justify-between gap-3"
          key={owed.currency}
        >
          <p className="text-sm">
            {p("باقٍ للموردين: ", "Still owed to suppliers: ")}
            <strong className="tabular-nums">
              {money(owed.amount, owed.currency)}
            </strong>{" "}
            {p(`في ${owed.purchases} شراء.`, `on ${owed.purchases} purchases.`)}
          </p>
          {show !== "owed" && (
            <Button
              onClick={() => {
                setShow("owed");
                setPage(1);
              }}
              size="sm"
              variant="secondary"
            >
              {p("عرضها", "Show them")}
            </Button>
          )}
        </Panel>
      ))}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          setApplied(words);
          setPage(1);
        }}
      >
        <FilterBar label={p("تصفية المشتريات", "Filter purchases")}>
          <SearchField
            clearLabel={p("مسح البحث", "Clear search")}
            label={p(
              "ابحث برقم الشراء أو المورد أو فاتورته",
              "Search by number, supplier or their invoice",
            )}
            onChange={(value) => {
              setWords(value);
              if (!value) {
                setApplied("");
                setPage(1);
              }
            }}
            value={words}
          />
          <SelectField
            label={p("المعروض", "Show")}
            onChange={(event) => {
              setShow(event.target.value as Show);
              setPage(1);
            }}
            value={show}
          >
            <option value="">{p("كل المشتريات", "Every purchase")}</option>
            <option value="owed">{p("الباقي دفعها", "Left to pay")}</option>
            <option value="CANCELLED">{p("الملغاة", "Cancelled")}</option>
          </SelectField>
          <Button type="submit" variant="secondary">
            {p("بحث", "Search")}
          </Button>
          {supplier && (
            <Button onClick={onAllSuppliers} variant="tertiary">
              {p(
                `مشتريات ${supplier.name} فقط: عرض الكل`,
                `Only ${supplier.name}: show all`,
              )}
            </Button>
          )}
        </FilterBar>
      </form>

      <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
        <DataTable
          columns={columns}
          empty={
            <EmptyState
              action={
                !filtered && onBuy ? (
                  <Button onClick={onBuy}>
                    {p("شراء جديد", "New purchase")}
                  </Button>
                ) : undefined
              }
              description={
                filtered
                  ? p("غيّر البحث أو المعروض.", "Change the search or filter.")
                  : p(
                      "سجّل ما تشتريه ليدخل المخزون بتكلفته.",
                      "Record what you buy so it enters the stock at its cost.",
                    )
              }
              icon={<AppIcon name="inventory" variant="tile" />}
              title={p("لا مشتريات", "No purchases")}
            />
          }
          isArabic={isArabic}
          label={p("المشتريات", "Purchases")}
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

      {openId && (
        <PurchaseModal
          canPay={canPay}
          id={openId}
          isArabic={isArabic}
          onChanged={() => void load()}
          onClose={() => onOpen(null)}
        />
      )}
    </div>
  );
}
