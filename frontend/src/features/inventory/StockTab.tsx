import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatCurrency } from "../../shared/formatters";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import {
  isShown,
  type ScreenLayout,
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
import { EmptyState, InlineAlert, Panel } from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { ClipboardList, Download } from "../../shared/ui/solidGlyphs";
import { notify } from "../../shared/ui/Toast";
import { downloadText } from "../hr/attendanceCsv";
import { STOCK_BADGE, stockLabel } from "../store/StockPanel";
import {
  COST,
  QUANTITY,
  countLines,
  findRows,
  inventoryError,
  loadStock,
  send,
  stepKeys,
  stockCsv,
  unitText,
  type StockOverview,
  type StockRow,
} from "./inventoryShared";

// INV-01: what is on the branch's shelves and what it is worth, buying what runs low, and counting the shelves. A count
// corrects every difference together; goods sold while somebody counts are not taken for missing ones.

type Shown = "all" | "low" | "untracked" | "nocost";
// The average keeps four decimals; the list shows two unless one unit costs less than 1.
const shownCost = (cost: string) => (Number(cost) >= 1 ? Number(cost).toFixed(2) : cost);
type Props = {
  isArabic: boolean;
  branchId: string;
  layout: ScreenLayout;
  canAdjust: boolean;
  /** Opens the purchase form with this product in it. */
  onBuy?: (productId: string) => void;
};

export default function StockTab({
  isArabic,
  branchId,
  layout,
  canAdjust,
  onBuy,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  const [data, setData] = useState<StockOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [words, setWords] = useState("");
  const [shown, setShown] = useState<Shown>("all");
  // The balances as they were when counting began; null when nobody is counting.
  const [counting, setCounting] = useState<StockRow[] | null>(null);
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const keyFor = useRef(stepKeys());

  const load = useCallback(
    async (quiet = false) => {
      try {
        setData(await loadStock(branchId));
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        setError(
          inventoryError(
            reason,
            isArabic,
            p("تعذر تحميل المخزون.", "Could not load the stock."),
          ),
        );
      }
    },
    [branchId, isArabic],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(() => load(true), { enabled: data !== null && !counting });

  const costs = Boolean(data?.costs) && isShown(layout, "columns", "value");
  const money = (value: string, currency: string) =>
    formatCurrency(value, currency, locale);
  const picks: Record<Shown, (row: StockRow) => boolean> = {
    all: () => true,
    low: (row) => row.stock !== null && row.stock.status !== "IN_STOCK",
    untracked: (row) => row.stock === null,
    nocost: (row) => row.stock !== null && row.costPrice === null,
  };
  const rows = findRows(counting ?? data?.rows ?? [], words).filter(
    picks[shown],
  );
  const lines = counting ? countLines(counting, counted) : [];
  const wrong = Object.values(counted).some(
    (value) => value.trim() !== "" && !QUANTITY.test(value.trim()),
  );
  const differences = lines.filter(
    (line) => Number(line.counted) !== Number(line.expected),
  ).length;

  function stopCounting() {
    setCounting(null);
    setCounted({});
    setNote("");
  }

  async function saveCount() {
    if (lines.length === 0 || wrong || saving) return;
    const yes = await askConfirm({
      title: p(
        `حفظ جرد ${lines.length} منتج؟`,
        `Save the count of ${lines.length} products?`,
      ),
      message:
        differences > 0
          ? p(
              `سيُصحَّح رصيد ${differences} منتج، ويبقى كل تصحيح في سجل حركاته.`,
              `The balance of ${differences} products is corrected, and each correction stays in its history.`,
            )
          : p("كل الأعداد مطابقة للرصيد.", "Every count matches the balance."),
      confirmLabel: p("حفظ الجرد", "Save the count"),
    });
    if (!yes) return;
    const body = {
      branchId,
      lines,
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    setSaving(true);
    try {
      const answer = await send<{ counted: number; changed: unknown[] }>(
        "/inventory/counts",
        body,
        keyFor.current("count", body),
      );
      notify(
        p(
          `حُفظ الجرد، وصُحّح رصيد ${answer.changed.length} منتج.`,
          `Count saved. ${answer.changed.length} balances corrected.`,
        ),
        { tone: "success" },
      );
      stopCounting();
      await load();
    } catch (reason) {
      notify(
        inventoryError(
          reason,
          isArabic,
          p("تعذر حفظ الجرد.", "Could not save the count."),
        ),
        { tone: "error" },
      );
    } finally {
      setSaving(false);
    }
  }

  async function setCost(row: StockRow) {
    const text = await askText({
      title: p(`سعر تكلفة ${row.name}`, `Cost price of ${row.name}`),
      message: p(
        `تكلفة ${unitText(row.unit, true)} واحدة بعملة المنتج. كل شراء جديد يعدّل المتوسط تلقائياً.`,
        `The cost of one ${unitText(row.unit, false)} in the product's currency. Each new purchase moves the average by itself.`,
      ),
      label: p(`التكلفة (${row.currency})`, `Cost (${row.currency})`),
      initial: row.costPrice ?? "",
      required: true,
      maxLength: 15,
      confirmLabel: p("حفظ", "Save"),
    });
    if (text === null) return;
    if (!COST.test(text.trim())) {
      notify(
        p(
          "اكتب التكلفة بالأرقام، مثل 1500 أو 12.75.",
          "Enter the cost in digits, like 1500 or 12.75.",
        ),
        { tone: "error" },
      );
      return;
    }
    try {
      await apiRequest(
        `/inventory/products/${encodeURIComponent(row.productId)}/cost`,
        { method: "PUT", body: { costPrice: text.trim() } },
      );
      notify(p("حُفظ سعر التكلفة.", "Cost price saved."), { tone: "success" });
      await load();
    } catch (reason) {
      notify(
        inventoryError(
          reason,
          isArabic,
          p("تعذر حفظ سعر التكلفة.", "Could not save the cost price."),
        ),
        { tone: "error" },
      );
    }
  }

  const columns: DataTableColumn<StockRow>[] = [
    {
      key: "product",
      header: p("المنتج", "Product"),
      cell: (row) => (
        <div className="min-w-0">
          <p className="font-bold text-slate-900">{row.name}</p>
          <p className="text-xs text-slate-500">
            {[row.category?.name, row.code].filter(Boolean).join(" · ")}
          </p>
        </div>
      ),
      sortValue: (row) => row.name,
    },
    {
      key: "quantity",
      header: p("الكمية", "Quantity"),
      cell: (row) =>
        row.stock ? (
          <span className="flex flex-wrap items-center gap-2 tabular-nums">
            {row.stock.quantity} {unitText(row.unit, isArabic)}
            {row.stock.status !== "IN_STOCK" && (
              <StatusBadge tone={STOCK_BADGE[row.stock.status]}>
                {row.stock.status === "LOW"
                  ? p("منخفض", "Low")
                  : stockLabel(row.stock, isArabic)}
              </StatusBadge>
            )}
          </span>
        ) : (
          <span className="text-slate-400">
            {p("غير متتبَّع", "Not tracked")}
          </span>
        ),
      sortValue: (row) => (row.stock ? Number(row.stock.quantity) : null),
    },
    ...(counting
      ? [
          {
            key: "counted",
            header: p("العدد على الرف", "On the shelf"),
            cell: (row: StockRow) =>
              row.stock && (
                <input
                  aria-invalid={
                    Boolean(counted[row.productId]?.trim()) &&
                    !QUANTITY.test(counted[row.productId]?.trim() ?? "")
                  }
                  aria-label={p(
                    `العدد على الرف: ${row.name}`,
                    `On the shelf: ${row.name}`,
                  )}
                  className="form-control w-28"
                  inputMode="decimal"
                  onChange={(event) =>
                    setCounted((all) => ({
                      ...all,
                      [row.productId]: event.target.value,
                    }))
                  }
                  value={counted[row.productId] ?? ""}
                />
              ),
          },
        ]
      : [
          {
            key: "price",
            header: p("سعر البيع", "Price"),
            cell: (row: StockRow) => (
              <span className="tabular-nums">
                {money(row.price, row.currency)}
              </span>
            ),
            sortValue: (row: StockRow) => Number(row.price),
          },
          {
            key: "cost",
            header: p("سعر التكلفة", "Cost"),
            hidden: !costs,
            cell: (row: StockRow) =>
              row.costPrice === null ? (
                <span className="text-slate-400">
                  {p("غير معروف", "Not known")}
                </span>
              ) : (
                <span className="tabular-nums">
                  {money(shownCost(row.costPrice), row.currency)}
                </span>
              ),
            sortValue: (row: StockRow) =>
              row.costPrice === null ? null : Number(row.costPrice),
          },
          {
            key: "value",
            header: p("القيمة", "Value"),
            hidden: !costs,
            cell: (row: StockRow) => (
              <span className="font-bold tabular-nums">
                {row.value === null ? "—" : money(row.value, row.currency)}
              </span>
            ),
            sortValue: (row: StockRow) =>
              row.value === null ? null : Number(row.value),
          },
          {
            key: "actions",
            header: "",
            label: p("الإجراءات", "Actions"),
            align: "end" as const,
            cell: (row: StockRow) => (
              <div className="flex flex-wrap justify-end gap-2">
                {costs &&
                  canAdjust &&
                  row.stock &&
                  isShown(layout, "buttons", "setCost") && (
                    <Button
                      onClick={() => void setCost(row)}
                      size="sm"
                      variant="tertiary"
                    >
                      {p("تعديل التكلفة", "Set the cost")}
                    </Button>
                  )}
                {onBuy && isShown(layout, "buttons", "buy") && (
                  <Button
                    onClick={() => onBuy(row.productId)}
                    size="sm"
                    variant="secondary"
                  >
                    {p("شراء", "Buy")}
                  </Button>
                )}
              </div>
            ),
          },
        ]),
  ];

  const canCount =
    canAdjust &&
    isShown(layout, "buttons", "count") &&
    Boolean(data?.rows.some((row) => row.stock));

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

      {costs &&
        !counting &&
        data?.totals?.map((total) => (
          <Panel key={total.currency}>
            <dl className="flex flex-wrap gap-x-10 gap-y-3">
              <div>
                <dt className="text-sm text-slate-500">
                  {p("قيمة المخزون بالتكلفة", "Stock value at cost")}
                </dt>
                <dd className="text-xl font-black tabular-nums">
                  {money(total.value, total.currency)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">
                  {p("قيمته بسعر البيع", "At the selling price")}
                </dt>
                <dd className="text-xl font-black tabular-nums">
                  {money(total.saleValue, total.currency)}
                </dd>
              </div>
            </dl>
            {total.withoutCost > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
                <p>
                  {p(
                    `${total.withoutCost} منتج بلا سعر تكلفة، فقيمته ليست في المجموع.`,
                    `${total.withoutCost} products have no cost price, so their value is left out.`,
                  )}
                </p>
                <Button
                  onClick={() => setShown("nocost")}
                  size="sm"
                  variant="secondary"
                >
                  {p("عرضها", "Show them")}
                </Button>
              </div>
            )}
          </Panel>
        ))}

      <FilterBar label={p("تصفية المخزون", "Filter the stock")}>
        <SearchField
          clearLabel={p("مسح البحث", "Clear search")}
          label={p("ابحث بالمنتج أو الكود", "Search by product or code")}
          onChange={setWords}
          value={words}
        />
        <SelectField
          label={p("المعروض", "Show")}
          onChange={(event) => setShown(event.target.value as Shown)}
          value={shown}
        >
          <option value="all">{p("كل المنتجات", "Every product")}</option>
          <option value="low">{p("منخفض أو نافد", "Low or out")}</option>
          <option value="untracked">
            {p("مخزونه غير متتبَّع", "Stock not tracked")}
          </option>
          {costs && (
            <option value="nocost">
              {p("بلا سعر تكلفة", "No cost price")}
            </option>
          )}
        </SelectField>
        {canCount && !counting && data && (
          <Button
            onClick={() => {
              setCounting(data.rows);
              setShown("all");
            }}
            variant="secondary"
          >
            <ClipboardList aria-hidden="true" className="h-4 w-4" />
            {p("بدء الجرد", "Start a count")}
          </Button>
        )}
        {isShown(layout, "buttons", "export") && !counting && (
          <Button
            disabled={rows.length === 0}
            onClick={() =>
              downloadText("stock.csv", stockCsv(rows, costs, isArabic))
            }
            variant="secondary"
          >
            <Download aria-hidden="true" className="h-4 w-4" />
            {p("تنزيل", "Download")}
          </Button>
        )}
      </FilterBar>

      {counting && (
        <Panel className="space-y-3">
          <p className="text-sm">
            {p(
              "اكتب ما تعدّه على الرف. المنتج الذي تتركه فارغاً لا يتغير.",
              "Write what you count on the shelf. A product left empty does not change.",
            )}
          </p>
          <TextField
            label={p("ملاحظة على الجرد", "Note on the count")}
            maxLength={300}
            onChange={(event) => setNote(event.target.value)}
            value={note}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600" role="status">
              {wrong
                ? p(
                    "أحد الأعداد غير صحيح. اكتب أرقاماً مثل 12 أو 12.5.",
                    "One of the counts cannot be read. Write digits like 12 or 12.5.",
                  )
                : p(
                    `عُدّ ${lines.length} منتج، وفي ${differences} منها فرق.`,
                    `${lines.length} counted, ${differences} differ.`,
                  )}
            </p>
            <div className="flex gap-2">
              <Button onClick={stopCounting} variant="secondary">
                {p("إلغاء الجرد", "Cancel the count")}
              </Button>
              <Button
                disabled={lines.length === 0 || wrong}
                loading={saving}
                onClick={() => void saveCount()}
              >
                {p("حفظ الجرد", "Save the count")}
              </Button>
            </div>
          </div>
        </Panel>
      )}

      {data?.truncated && (
        <p className="text-sm text-slate-600" role="status">
          {p(
            `يظهر أول ${data.rows.length} منتج فقط.`,
            `Only the first ${data.rows.length} products show.`,
          )}
        </p>
      )}

      {!(error && !data) && (
        <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
          <DataTable
            columns={columns}
            empty={
              <EmptyState
                description={
                  words || shown !== "all"
                    ? p("غيّر البحث أو المعروض.", "Change the search or filter.")
                    : p(
                        "أضف منتجات الفرع من صفحة المنتجات أولاً.",
                        "Add the branch's products on the products page first.",
                      )
                }
                icon={<AppIcon name="inventory" variant="tile" />}
                title={p("لا منتجات", "No products")}
              />
            }
            isArabic={isArabic}
            label={p("المخزون", "Stock")}
            loading={!data}
            rowKey={(row) => row.productId}
            rows={rows}
          />
        </div>
      )}
    </div>
  );
}
