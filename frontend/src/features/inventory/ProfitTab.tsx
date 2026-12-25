import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatCurrency } from "../../shared/formatters";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, TextField } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, InlineAlert, Panel } from "../../shared/ui/Primitives";
import { FilterBar } from "../../shared/ui/SearchField";
import { LevelBar } from "../../shared/ui/Shapes";
import { Download } from "../../shared/ui/solidGlyphs";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import {
  inventoryError,
  profitCsv,
  type ProfitAnswer,
  type ProfitRow,
} from "./inventoryShared";

// INV-01: what each product earned in a period: its sales less what the goods cost on the day they were sold.

type Props = { isArabic: boolean; branchId: string; canExport: boolean };
const isoToday = () => new Date().toLocaleDateString("en-CA");

export default function ProfitTab({ isArabic, branchId, canExport }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  const [from, setFrom] = useState(() => `${isoToday().slice(0, 7)}-01`);
  const [to, setTo] = useState(isoToday);
  const [data, setData] = useState<ProfitAnswer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);

  const load = useCallback(async () => {
    if (!from || !to || from > to) return;
    const mine = ++version.current;
    setLoading(true);
    try {
      const answer = await apiRequest<ProfitAnswer>(
        `/inventory/profit${query({ branchId, from, to })}`,
      );
      if (mine !== version.current) return;
      setData(answer);
      setError(null);
    } catch (reason) {
      if (mine !== version.current) return;
      setData(null);
      setError(
        inventoryError(
          reason,
          isArabic,
          p("تعذر تحميل الربح.", "Could not load the profit."),
        ),
      );
    } finally {
      if (mine === version.current) setLoading(false);
    }
  }, [branchId, from, to, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  const money = (value: string, currency: string) =>
    formatCurrency(value, currency, locale);
  const rows = data?.rows ?? [];
  const most = Math.max(1, ...rows.map((row) => Number(row.profit ?? 0)));
  const columns: DataTableColumn<ProfitRow>[] = [
    {
      key: "product",
      header: p("المنتج", "Product"),
      cell: (row) => <b className="text-slate-900">{row.name}</b>,
      sortValue: (row) => row.name,
    },
    {
      key: "quantity",
      header: p("المباع", "Sold"),
      cell: (row) => <span className="tabular-nums">{row.quantity}</span>,
      sortValue: (row) => Number(row.quantity),
    },
    {
      key: "revenue",
      header: p("المبيعات", "Sales"),
      cell: (row) => (
        <span className="tabular-nums">{money(row.revenue, row.currency)}</span>
      ),
      sortValue: (row) => Number(row.revenue),
    },
    {
      key: "cost",
      header: p("التكلفة", "Cost"),
      cell: (row) =>
        row.cost === null ? (
          <span className="text-slate-400">{p("غير معروفة", "Not known")}</span>
        ) : (
          <span className="tabular-nums">{money(row.cost, row.currency)}</span>
        ),
      sortValue: (row) => (row.cost === null ? null : Number(row.cost)),
    },
    {
      key: "profit",
      header: p("الربح", "Profit"),
      cell: (row) =>
        row.profit === null ? (
          "—"
        ) : (
          <span className="block min-w-28 font-bold tabular-nums">
            {money(row.profit, row.currency)}
            <LevelBar
              kind="compare"
              max={most}
              value={Math.max(0, Number(row.profit))}
            />
          </span>
        ),
      sortValue: (row) => (row.profit === null ? null : Number(row.profit)),
    },
  ];

  return (
    <div className="space-y-4">
      <FilterBar label={p("الفترة", "Period")}>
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
        {canExport && (
          <Button
            disabled={rows.length === 0}
            onClick={() =>
              downloadText(
                `product-profit-${from}-${to}.csv`,
                profitCsv(rows, isArabic),
              )
            }
            variant="secondary"
          >
            <Download aria-hidden="true" className="h-4 w-4" />
            {p("تنزيل", "Download")}
          </Button>
        )}
      </FilterBar>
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
      {data?.totals.map((total) => (
        <Panel key={total.currency}>
          <dl className="flex flex-wrap gap-x-10 gap-y-3">
            {(
              [
                [p("المبيعات", "Sales"), total.revenue],
                [p("تكلفة ما بيع", "Cost of what was sold"), total.cost],
                [p("الربح", "Profit"), total.profit],
                [
                  p("تالف ومنتهٍ ومفقود", "Damaged, expired and lost"),
                  total.losses,
                ],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-slate-500">{label}</dt>
                <dd className="text-xl font-black tabular-nums">
                  {money(value, total.currency)}
                </dd>
              </div>
            ))}
          </dl>
          {Number(total.revenueWithoutCost) > 0 && (
            <p className="mt-3 text-sm text-slate-600">
              {p(
                `مبيعات بقيمة ${money(total.revenueWithoutCost, total.currency)} بلا سعر تكلفة، فليست في الربح.`,
                `Sales of ${money(total.revenueWithoutCost, total.currency)} have no cost price, so they are left out of the profit.`,
              )}
            </p>
          )}
        </Panel>
      ))}
      {!error && (
        <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
          <DataTable
            columns={columns}
            empty={
              <EmptyState
                description={p("اختر فترة أطول.", "Choose a longer period.")}
                icon={<AppIcon name="inventory" variant="tile" />}
                title={p(
                  "لا مبيعات منتجات في هذه الفترة",
                  "No product sales in this period",
                )}
              />
            }
            isArabic={isArabic}
            label={p("ربح المنتجات", "Product profit")}
            loading={loading}
            rowKey={(row) => `${row.productId}:${row.currency}`}
            rows={rows}
          />
        </div>
      )}
    </div>
  );
}
