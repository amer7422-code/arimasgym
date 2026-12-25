import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ReceiptText, Wallet, AlertTriangle, LayoutGrid, CirclePause, Boxes } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { formatCurrency } from '../../shared/formatters';
import { catalogApi } from './catalogApi';

type CashState =
  | { kind: 'hidden' }
  | { kind: 'loading' }
  | { kind: 'open'; openingFloat: string; openedAt: string }
  | { kind: 'closed' }
  | { kind: 'failed' };

type Props = {
  isArabic: boolean;
  branchId: string;
  branchName: string | null;
  userName: string | null;
  currency: string;
  heldCount: number;
  canSeeCash: boolean;
  canSeeStock: boolean;
  onClose: () => void;
  onShowHeld: () => void;
  onOpenOrders?: () => void;
  onOpenProducts?: () => void;
  onOpenCash?: () => void;
};

const ITEM = 'flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 text-start text-base font-extrabold text-slate-700 hover:bg-slate-100';

// The point-of-sale menu: a side panel inside the point of sale with the store screens the user may open,
// the branch drawer state and the low-stock count. Only screens that exist and that the user may open are
// listed; the server still checks every request.
export default function PosMenu(props: Props) {
  const { isArabic, branchId, onClose } = props;
  const panel = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [cash, setCash] = useState<CashState>(props.canSeeCash ? { kind: 'loading' } : { kind: 'hidden' });
  const [lowStock, setLowStock] = useState<number | null>(null);

  const t = {
    title: isArabic ? 'قائمة نقطة البيع' : 'Point-of-sale menu',
    close: isArabic ? 'إغلاق القائمة' : 'Close menu',
    pos: isArabic ? 'نقطة البيع' : 'Point of sale',
    held: isArabic ? 'الطلبات المعلقة' : 'Held orders',
    orders: isArabic ? 'الطلبات' : 'Orders',
    products: isArabic ? 'المنتجات والتصنيفات' : 'Products & categories',
    cash: isArabic ? 'الصندوق' : 'Cash drawer',
    cashOpen: isArabic ? 'الصندوق مفتوح' : 'Drawer open',
    cashClosed: isArabic ? 'الصندوق مغلق — البيع النقدي يحتاج صندوقًا مفتوحًا' : 'Drawer closed — cash sales need an open drawer',
    cashFailed: isArabic ? 'تعذّر تحميل حالة الصندوق' : 'Could not load the drawer state',
    opening: isArabic ? 'رصيد الافتتاح' : 'Opening float',
    lowStock: (n: number) => (isArabic ? `${n} منتج مخزون منخفض` : `${n} low-stock products`),
  };

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onCloseRef.current(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, []);

  useEffect(() => {
    let live = true;
    if (props.canSeeCash) {
      apiRequest<{ items: { isOpen: boolean; openingFloat: string; openedAt: string }[] }>(
        `/cash-sessions?branchId=${encodeURIComponent(branchId)}&open=true&page=1&pageSize=1`,
      ).then((page) => {
        if (!live) return;
        const session = page.items.find((item) => item.isOpen);
        setCash(session ? { kind: 'open', openingFloat: session.openingFloat, openedAt: session.openedAt } : { kind: 'closed' });
      }).catch(() => { if (live) setCash({ kind: 'failed' }); });
    }
    if (props.canSeeStock) {
      catalogApi.lowStock(branchId).then((result) => { if (live) setLowStock(result.count); }).catch(() => { /* the count is optional */ });
    }
    return () => { live = false; };
  }, [branchId, props.canSeeCash, props.canSeeStock]);

  const go = (action: () => void) => () => { onClose(); action(); };

  return (
    <div className="fixed inset-0 z-50 flex bg-slate-950/40" onClick={onClose} role="presentation">
      <div
        aria-label={t.title}
        aria-modal="true"
        className="flex h-full w-[min(22rem,88vw)] flex-col gap-4 overflow-y-auto bg-white p-4 shadow-2xl outline-none"
        onClick={(event) => event.stopPropagation()}
        ref={panel}
        role="dialog"
        tabIndex={-1}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-500">{props.branchName ?? ''}</p>
            <h2 className="truncate text-lg font-black text-slate-950">{t.title}</h2>
          </div>
          <button aria-label={t.close} className="icon-button" onClick={onClose} type="button"><X aria-hidden="true" className="h-5 w-5" /></button>
        </div>

        <nav aria-label={t.title} className="grid gap-1">
          <button aria-current="page" className={`${ITEM} bg-slate-950 text-white hover:bg-slate-900`} onClick={onClose} type="button">
            <LayoutGrid aria-hidden="true" className="h-5 w-5" />{t.pos}
          </button>
          <button aria-label={t.held} className={ITEM} onClick={go(props.onShowHeld)} type="button">
            <CirclePause aria-hidden="true" className="h-5 w-5" />
            <span className="flex-1">{t.held}</span>
            {props.heldCount > 0 && <span aria-hidden="true" className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-black text-amber-900" dir="ltr">{props.heldCount}</span>}
          </button>
          {props.onOpenOrders && (
            <button className={ITEM} onClick={go(props.onOpenOrders)} type="button"><ReceiptText aria-hidden="true" className="h-5 w-5" />{t.orders}</button>
          )}
          {props.onOpenProducts && (
            <button className={ITEM} onClick={go(props.onOpenProducts)} type="button"><Boxes aria-hidden="true" className="h-5 w-5" />{t.products}</button>
          )}
          {props.onOpenCash && (
            <button className={ITEM} onClick={go(props.onOpenCash)} type="button"><Wallet aria-hidden="true" className="h-5 w-5" />{t.cash}</button>
          )}
        </nav>

        <div className="mt-auto grid gap-3">
          {cash.kind === 'open' && (
            <div className="grid gap-1 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900" role="status">
              <p className="font-extrabold">{t.cashOpen}</p>
              <p>{t.opening}: <b dir="ltr">{formatCurrency(cash.openingFloat, props.currency)}</b></p>
            </div>
          )}
          {cash.kind === 'closed' && (
            <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-950" role="status">{t.cashClosed}</p>
          )}
          {cash.kind === 'failed' && (
            <p className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700" role="status">{t.cashFailed}</p>
          )}
          {lowStock !== null && lowStock > 0 && (
            props.onOpenProducts ? (
              <button className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-start text-sm font-bold text-amber-950" onClick={go(props.onOpenProducts)} type="button">
                <AlertTriangle aria-hidden="true" className="h-5 w-5" />{t.lowStock(lowStock)}
              </button>
            ) : (
              <p className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-950"><AlertTriangle aria-hidden="true" className="h-5 w-5" />{t.lowStock(lowStock)}</p>
            )
          )}
          {props.userName && <p className="rounded-2xl border border-slate-200 p-3 text-sm font-extrabold text-slate-900">{props.userName}</p>}
        </div>
      </div>
    </div>
  );
}
