import { useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { askText } from "../../shared/ui/ConfirmDialog";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { LevelBar, PaymentMethodMark } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { Amount, Answer } from "../accounting/AccountingParts";
import {
  accountingError,
  dayText,
  isZero,
  personText,
} from "../accounting/accountingShared";
import { useAccounting } from "../accounting/useAccounting";
import { newIdempotencyKey } from "../hr/hrShared";
import { money, monthText, say } from "../targets/targetsShared";
import AssetForm from "./AssetForm";
import DisposeForm from "./DisposeForm";
import MaintenanceForm from "./MaintenanceForm";
import {
  SOURCES,
  STATES,
  lifeText,
  named,
  shareLost,
  type Asset,
  type AssetDetail,
  type AssetOptions,
  type Maintenance,
} from "./assetsShared";
import { withoutSign } from "./bankShared";

// FIN-PAGES-01: one asset in full: what it cost, what it lost and when, its maintenance, and how it left. Every step that moves money
// asks first and can be taken back.
type Props = {
  id: string;
  options: AssetOptions | null;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onChanged: () => void;
};
type Open =
  | { kind: "edit" }
  | { kind: "dispose" }
  | { kind: "maintenance"; one: Maintenance | null };

export default function AssetWindow({
  id,
  options,
  layout,
  isArabic,
  onClose,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [open, setOpen] = useState<Open | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keys = useRef(new Map<string, string>());
  const path = `/assets/${encodeURIComponent(id)}`;
  const read = useAccounting<AssetDetail>({
    group: `asset:${id}`,
    path,
    isArabic,
    fallback: p("تعذر تحميل الأصل.", "Could not load the asset."),
    paused: open !== null || busy,
  });

  function saved() {
    setOpen(null);
    onChanged();
    void read.reload();
  }

  async function takeBack(
    route: "remove" | "disposal/reverse",
    question: { title: string; message: string; confirmLabel: string },
    done: string,
  ) {
    const text = await askText({
      ...question,
      label: p("السبب", "Reason"),
      required: true,
      maxLength: 500,
      tone: "danger",
    });
    if (text === null || busy) return;
    const reason = text.trim();
    if (reason.length < 3) {
      setError(
        p(
          "اكتب السبب في ثلاثة أحرف على الأقل.",
          "Write a reason of at least three letters.",
        ),
      );
      return;
    }
    const scope = `${route}:${reason}`;
    const key = keys.current.get(scope) ?? newIdempotencyKey();
    keys.current.set(scope, key);
    setBusy(true);
    setError(null);
    try {
      await apiRequest<Asset>(`${path}/${route}`, {
        method: "POST",
        body: { reason },
        headers: { "Idempotency-Key": key },
      });
      // Done once: the same step with the same words later is another step.
      keys.current.delete(scope);
      notify(done, { tone: "success" });
    } catch (refusal) {
      setError(
        accountingError(
          refusal,
          isArabic,
          p("لم تتم الخطوة.", "The step was not done."),
        ),
      );
    } finally {
      setBusy(false);
      onChanged();
      await read.reload();
    }
  }

  if (read.data && options && open?.kind === "edit")
    return (
      <AssetForm
        asset={read.data}
        isArabic={isArabic}
        layout={layout}
        onClose={() => setOpen(null)}
        onSaved={saved}
        options={options}
      />
    );
  if (read.data && options && open?.kind === "dispose")
    return (
      <DisposeForm
        asset={read.data}
        isArabic={isArabic}
        onClose={() => setOpen(null)}
        onSaved={saved}
        options={options}
      />
    );
  if (read.data && options && open?.kind === "maintenance")
    return (
      <MaintenanceForm
        asset={read.data}
        isArabic={isArabic}
        maintenance={open.one}
        onClose={() => setOpen(null)}
        onSaved={saved}
        options={options}
      />
    );

  return (
    <Modal
      asksBeforeLosing={false}
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={read.data?.name ?? p("الأصل", "Asset")}
      wide
    >
      <Answer isArabic={isArabic} read={read}>
        {(asset) => {
          const state = STATES[asset.state];
          const lost = shareLost(asset);
          const here = options !== null && options.branchId === asset.branchId;
          const facts: { label: string; value: string | null }[] = [
            { label: p("الرقم", "Number"), value: asset.assetNo },
            {
              label: p("النوع", "Kind"),
              value: named(asset.category, isArabic),
            },
            { label: p("الفرع", "Branch"), value: asset.branchName },
            {
              label: p("العدد", "Quantity"),
              value: asset.quantity > 1 ? String(asset.quantity) : null,
            },
            { label: p("المكان", "Place"), value: asset.location },
            {
              label: p("الرقم التسلسلي", "Serial number"),
              value: asset.serialNo,
            },
            {
              label: p("المورد", "Supplier"),
              value: asset.supplier?.name ?? null,
            },
            {
              label: p("تاريخ الشراء", "Bought on"),
              value: dayText(asset.acquiredOn, isArabic),
            },
            {
              label: p("مدة الاستخدام", "How long it is used"),
              value: asset.lifeMonths
                ? lifeText(asset.lifeMonths, isArabic)
                : p("غير مكتوبة", "Not written"),
            },
            {
              label: p("من أين جاء", "Where it came from"),
              value: say(SOURCES[asset.source], isArabic),
            },
            {
              label: p("أضافه", "Added by"),
              value: personText(asset.createdBy, isArabic),
            },
            { label: p("ملاحظة", "Note"), value: asset.note },
          ];
          const figures = [
            { key: "cost", label: p("التكلفة", "Cost"), value: asset.cost },
            {
              key: "lost",
              label: p("الإهلاك حتى الآن", "Lost so far"),
              value: asset.accumulated,
            },
            {
              key: "value",
              label: p("القيمة الآن", "Value now"),
              value: asset.bookValue,
            },
            {
              key: "monthly",
              label: p("الإهلاك الشهري", "Each month"),
              value: asset.monthly,
            },
          ];
          return (
            <div className="space-y-5">
              <StatusBadge status={state.key} tone={state.tone}>
                {say(state, isArabic)}
              </StatusBadge>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {figures.map((figure) => (
                  <div className="rounded-xl bg-slate-50 p-3" key={figure.key}>
                    <dt className="text-xs text-slate-500">{figure.label}</dt>
                    <dd className="mt-1 font-extrabold">
                      <Amount
                        currency={asset.currency}
                        isArabic={isArabic}
                        value={figure.value}
                      />
                    </dd>
                  </div>
                ))}
              </dl>
              {asset.lifeMonths !== null && !asset.disposal && (
                <LevelBar
                  kind="left"
                  max={lost.max}
                  value={lost.max - lost.value}
                  wide
                />
              )}
              {asset.disposal && (
                <div className="space-y-1 rounded-xl border border-slate-200 p-3 text-sm">
                  <p className="font-extrabold">
                    {asset.disposal.kind === "SOLD"
                      ? p("بِيع", "Sold")
                      : p("استُبعد", "Written off")}{" "}
                    · {dayText(asset.disposal.disposedOn, isArabic)}
                  </p>
                  {asset.disposal.kind === "SOLD" && (
                    <p>
                      <Amount
                        className="font-bold"
                        currency={asset.currency}
                        isArabic={isArabic}
                        value={asset.disposal.amount}
                      />{" "}
                      {asset.disposal.method && (
                        <PaymentMethodMark
                          isArabic={isArabic}
                          method={asset.disposal.method}
                        />
                      )}
                      {asset.disposal.payer && ` · ${asset.disposal.payer}`}
                    </p>
                  )}
                  <p>{asset.disposal.reason}</p>
                  {!isZero(asset.disposal.gain) && (
                    <p className="text-slate-600">
                      {Number(asset.disposal.gain) > 0
                        ? p("ربح", "Profit")
                        : p("خسارة", "Loss")}{" "}
                      <Amount
                        currency={asset.currency}
                        isArabic={isArabic}
                        value={withoutSign(asset.disposal.gain)}
                      />
                    </p>
                  )}
                </div>
              )}
              {asset.removalReason && (
                <p className="text-sm text-rose-700">{asset.removalReason}</p>
              )}
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                {facts
                  .filter((fact) => fact.value)
                  .map((fact) => (
                    <div key={fact.label}>
                      <dt className="text-xs text-slate-500">{fact.label}</dt>
                      <dd className="font-bold">
                        <bdi>{fact.value}</bdi>
                      </dd>
                    </div>
                  ))}
                {asset.expense && (
                  <div>
                    <dt className="text-xs text-slate-500">
                      {p("المصروف", "Expense")}
                    </dt>
                    <dd className="font-bold">
                      {auth.hasPermission("expense.read") ? (
                        <button
                          className="min-h-11 text-violet-700 hover:underline"
                          onClick={() => {
                            window.location.hash = "#/finance/expenses";
                          }}
                          type="button"
                        >
                          <bdi dir="ltr">{asset.expense.expenseNo}</bdi>
                        </button>
                      ) : (
                        <bdi dir="ltr">{asset.expense.expenseNo}</bdi>
                      )}
                    </dd>
                  </div>
                )}
              </dl>

              {isShown(layout, "buttons", "maintenance") && (
                <section className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-extrabold">
                      {p("الصيانة", "Maintenance")}
                    </h3>
                    {asset.actions.maintain && here && (
                      <Button
                        disabled={busy}
                        onClick={() =>
                          setOpen({ kind: "maintenance", one: null })
                        }
                        size="sm"
                        variant="secondary"
                      >
                        {p("تسجيل صيانة", "Record maintenance")}
                      </Button>
                    )}
                  </div>
                  {asset.maintenance.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      {p("لا صيانة مسجّلة.", "No maintenance recorded.")}
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {asset.maintenance.map((one) => (
                        <li
                          className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm"
                          key={one.id}
                        >
                          <div>
                            <p className="font-bold">{one.note}</p>
                            <p className="text-xs text-slate-500">
                              <span className="tabular-nums">
                                {dayText(one.startsOn, isArabic)}
                                {" – "}
                                {one.endedOn
                                  ? dayText(one.endedOn, isArabic)
                                  : p("حتى الآن", "still going")}
                              </span>
                              {one.nextOn &&
                                ` · ${p("القادمة", "next")} ${dayText(one.nextOn, isArabic)}`}
                              {one.expense?.amount &&
                                ` · ${money(one.expense.amount, asset.currency, isArabic)}`}
                            </p>
                          </div>
                          {asset.actions.maintain && here && (
                            <Button
                              disabled={busy}
                              onClick={() =>
                                setOpen({ kind: "maintenance", one })
                              }
                              size="sm"
                              variant="tertiary"
                            >
                              {one.endedOn
                                ? p("تعديل", "Change")
                                : p("انتهت الصيانة", "It is back")}
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {asset.depreciation.length > 0 && (
                <section className="space-y-2">
                  <h3 className="font-extrabold">
                    {p("الإهلاك المسجّل", "Depreciation posted")}
                  </h3>
                  <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto text-sm">
                    {asset.depreciation.map((month) => (
                      <li
                        className="flex justify-between gap-3 py-1.5"
                        key={month.month}
                      >
                        <span>{monthText(month.month, isArabic)}</span>
                        <Amount
                          currency={asset.currency}
                          isArabic={isArabic}
                          value={month.amount}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {error && <InlineAlert message={error} />}
              {!here && (
                <p className="text-sm text-slate-500">
                  {p(
                    "هذا الأصل في فرع آخر. انتقل إليه لتعديله.",
                    "This asset is at another branch. Go there to change it.",
                  )}
                </p>
              )}
              {here && (
                <div className="flex flex-wrap gap-2">
                  {asset.actions.edit && (
                    <Button
                      disabled={busy}
                      onClick={() => setOpen({ kind: "edit" })}
                    >
                      {p("تعديل البيانات", "Change it")}
                    </Button>
                  )}
                  {asset.actions.dispose && (
                    <Button
                      disabled={busy}
                      onClick={() => setOpen({ kind: "dispose" })}
                      variant="secondary"
                    >
                      {p("بيع أو استبعاد", "Sell or write off")}
                    </Button>
                  )}
                  {asset.actions.undoDisposal && (
                    <Button
                      loading={busy}
                      onClick={() =>
                        void takeBack(
                          "disposal/reverse",
                          {
                            title: p(
                              "التراجع عن البيع أو الاستبعاد؟",
                              "Take the sale or write-off back?",
                            ),
                            message:
                              asset.disposal?.method === "CASH"
                                ? p(
                                    "يعود الأصل بقيمته بقيد عكسي، ويخرج المبلغ من الدرج المفتوح الآن.",
                                    "The asset comes back at its value with an opposite entry, and the cash leaves the drawer open now.",
                                  )
                                : p(
                                    "يعود الأصل بقيمته بقيد عكسي.",
                                    "The asset comes back at its value with an opposite entry.",
                                  ),
                            confirmLabel: p("تراجع", "Take it back"),
                          },
                          p("عاد الأصل إلى القائمة.", "The asset is back."),
                        )
                      }
                      variant="secondary"
                    >
                      {p("التراجع عنه", "Take it back")}
                    </Button>
                  )}
                  {asset.actions.remove && (
                    <Button
                      loading={busy}
                      onClick={() =>
                        void takeBack(
                          "remove",
                          {
                            title: p(
                              "حذف أصل أُضيف خطأً؟",
                              "Remove an asset added by mistake?",
                            ),
                            message: p(
                              "يُلغى قيده بقيد عكسي، ويعود المصروف كما كان. ما بِيع أو تلف يُسجَّل من «بيع أو استبعاد».",
                              "Its entry is taken back and the expense is as it was. Something sold or broken is recorded with “Sell or write off”.",
                            ),
                            confirmLabel: p("حذف الأصل", "Remove it"),
                          },
                          p("حُذف الأصل.", "Asset removed."),
                        )
                      }
                      variant="tertiary"
                    >
                      {p("أُضيف خطأً", "Added by mistake")}
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        }}
      </Answer>
    </Modal>
  );
}
