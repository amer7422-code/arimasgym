import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button } from "../../shared/ui/Controls";
import { EmptyState, PageHeader, Panel } from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import type { Supplier, TransferPage } from "./inventoryShared";
import ProfitTab from "./ProfitTab";
import PurchaseFormModal from "./PurchaseFormModal";
import PurchasesTab from "./PurchasesTab";
import StockTab from "./StockTab";
import SuppliersTab from "./SuppliersTab";
import TransfersTab from "./TransfersTab";

// INV-01: Store → Inventory, for the branch in view: what is on the shelves and what it is worth, what was bought and is
// still owed, who it was bought from, goods between branches and what each product earned. Linked to the rest of the app:
// selling takes from this stock, paying a supplier is an expense (approval limit, drawer, ledger, net profit), and goods
// on their way raise the bell. Settings → Reception and sales → Customise the inventory page hides any part.

type View = "stock" | "purchases" | "suppliers" | "transfers" | "profit";
type Props = { isArabic: boolean; onOpenSettings?: () => void };

const VIEWS: Record<View, { ar: string; en: string }> = {
  stock: { ar: "المخزون", en: "Stock" },
  purchases: { ar: "المشتريات", en: "Purchases" },
  suppliers: { ar: "الموردون", en: "Suppliers" },
  transfers: { ar: "النقل بين الفروع", en: "Between branches" },
  profit: { ar: "ربح المنتجات", en: "Product profit" },
};
const VIEW_KEYS = Object.keys(VIEWS) as View[];

export default function InventoryPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("inventory");
  const can: Record<View, boolean> = {
    stock: auth.hasPermission("stock.read"),
    purchases: auth.hasPermission("purchase.read"),
    suppliers: auth.hasPermission("purchase.read"),
    transfers: auth.hasPermission("stock.transfer"),
    profit: auth.hasPermission("stock.cost.read"),
  };
  const views = VIEW_KEYS.filter(
    (key) => can[key] && isShown(layout, "columns", key),
  );
  const [chosen, setChosen] = useState<View>("stock");
  const view = views.includes(chosen) ? chosen : views[0];
  // The open purchase form, with the product it starts from; null while closed.
  const [buying, setBuying] = useState<{ productId?: string } | null>(null);
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [openPurchase, setOpenPurchase] = useState<string | null>(null);
  const [incoming, setIncoming] = useState(0);
  const [tick, setTick] = useState(0);

  const watchesTransfers = views.includes("transfers");
  useEffect(() => {
    if (!branchId || !watchesTransfers) return;
    let active = true;
    apiRequest<TransferPage>(
      `/stock-transfers${query({ branchId, status: "SENT", pageSize: "1" })}`,
    )
      .then((answer) => {
        if (active) setIncoming(answer.incoming);
      })
      // The transfers tab says it when it cannot load; this line only points there.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [branchId, watchesTransfers, tick]);

  const canBuy =
    auth.hasPermission("purchase.record") &&
    can.purchases &&
    can.stock &&
    isShown(layout, "buttons", "buy");

  function choose(key: View) {
    setChosen(key);
    if (key !== "purchases") setSupplier(null);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        actions={
          <>
            {onOpenSettings && (
              <Button onClick={onOpenSettings} variant="secondary">
                {p("تخصيص الصفحة", "Customise the page")}
              </Button>
            )}
            {canBuy && branchId && (
              <Button onClick={() => setBuying({})}>
                {p("شراء جديد", "New purchase")}
              </Button>
            )}
          </>
        }
        description={p(
          "بضاعة الفرع وتكلفتها، ومشترياتها وموردوها، ونقلها بين الفروع وربحها.",
          "The branch's goods and what they cost, purchases and suppliers, transfers and profit.",
        )}
        eyebrow={p("المتجر", "Store")}
        icon="inventory"
        title={p("المخزون والمشتريات", "Inventory and purchases")}
      />

      {!branchId ? (
        <EmptyState
          description={p(
            "لكل فرع مخزونه ومشترياته.",
            "Each branch has its own stock and purchases.",
          )}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      ) : !view ? (
        <EmptyState
          description={p(
            "أجزاء الصفحة مخفية من الإعدادات أو تحتاج صلاحية.",
            "The parts of this page are hidden in Settings or need a permission.",
          )}
          icon={<AppIcon name="inventory" variant="tile" />}
          title={p("لا شيء متاح هنا", "Nothing is open here")}
        />
      ) : (
        <>
          {incoming > 0 && view !== "transfers" && (
            <Panel className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-bold">
                {incoming === 1
                  ? p(
                      "بضاعة في الطريق إلى هذا الفرع تنتظر الاستلام.",
                      "Goods are on their way to this branch.",
                    )
                  : p(
                      `${incoming} عمليات نقل إلى هذا الفرع تنتظر الاستلام.`,
                      `${incoming} transfers are on their way to this branch.`,
                    )}
              </p>
              <Button
                onClick={() => choose("transfers")}
                size="sm"
                variant="secondary"
              >
                {p("عرضها", "Show them")}
              </Button>
            </Panel>
          )}

          <div
            aria-label={p("العرض", "View")}
            className="view-switch flex w-fit flex-wrap rounded-lg border border-slate-200 p-1"
            role="group"
          >
            {views.map((key) => (
              <button
                aria-pressed={view === key}
                className={`rounded-md px-3 py-1 text-xs font-bold ${view === key ? "bg-slate-900 text-white" : "text-slate-600"}`}
                key={key}
                onClick={() => choose(key)}
                type="button"
              >
                {isArabic ? VIEWS[key].ar : VIEWS[key].en}
              </button>
            ))}
          </div>

          {view === "stock" && (
            <StockTab
              branchId={branchId}
              canAdjust={auth.hasPermission("stock.adjust")}
              isArabic={isArabic}
              key={`stock-${tick}`}
              layout={layout}
              onBuy={
                canBuy ? (productId) => setBuying({ productId }) : undefined
              }
            />
          )}
          {view === "purchases" && (
            <PurchasesTab
              branchId={branchId}
              canPay={isShown(layout, "buttons", "pay")}
              isArabic={isArabic}
              key={`purchases-${supplier?.id ?? "all"}-${tick}`}
              onAllSuppliers={() => setSupplier(null)}
              onBuy={canBuy ? () => setBuying({}) : undefined}
              onOpen={setOpenPurchase}
              openId={openPurchase}
              supplier={supplier}
            />
          )}
          {view === "suppliers" && (
            <SuppliersTab
              canManage={auth.hasPermission("supplier.manage")}
              isArabic={isArabic}
              onPurchases={
                views.includes("purchases")
                  ? (row) => {
                      setSupplier(row);
                      setChosen("purchases");
                    }
                  : undefined
              }
            />
          )}
          {view === "transfers" && (
            <TransfersTab
              branchId={branchId}
              canSend={can.stock && isShown(layout, "buttons", "send")}
              isArabic={isArabic}
              onChanged={() => setTick((n) => n + 1)}
            />
          )}
          {view === "profit" && (
            <ProfitTab
              branchId={branchId}
              canExport={isShown(layout, "buttons", "export")}
              isArabic={isArabic}
            />
          )}
        </>
      )}

      {buying && branchId && (
        <PurchaseFormModal
          branchId={branchId}
          canAddSupplier={auth.hasPermission("supplier.manage")}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setBuying(null)}
          onSaved={(purchase) => {
            setBuying(null);
            notify(
              p(
                "سُجّل الشراء ودخلت البضاعة المخزون.",
                "Purchase recorded. The goods are in the stock.",
              ),
              { tone: "success" },
            );
            setTick((n) => n + 1);
            if (views.includes("purchases")) {
              setSupplier(null);
              setChosen("purchases");
              setOpenPurchase(purchase.id);
            }
          }}
          productId={buying.productId}
        />
      )}
    </div>
  );
}
