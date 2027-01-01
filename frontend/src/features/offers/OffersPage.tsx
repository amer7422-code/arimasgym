import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { formatCurrency, formatNumber } from "../../shared/formatters";
import AppIcon from "../../shared/ui/AppIcon";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import { Button, SelectField, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import {
  EmptyState,
  InlineAlert,
  PageHeader,
} from "../../shared/ui/Primitives";
import { SearchField } from "../../shared/ui/SearchField";
import { notify } from "../../shared/ui/Toast";
import { downloadText } from "../hr/attendanceCsv";
import { packagesApi } from "../packages/packagesApi";
import CouponForm, { type Choice } from "./CouponForm";
import {
  COUPON_STATES,
  couponOff,
  couponPeriod,
  couponsCsv,
  filterCoupons,
  localeOf,
  offerError,
  say,
  type Coupon,
  type CouponsAnswer,
  type CouponState,
} from "./offersShared";

// SMALL-01: Packages → Offers and coupons (coupon.manage). A code that takes a percent or an amount off a subscription,
// for a period, a number of uses, and the packages and branches chosen. The sale form asks for the code. Settings →
// Subscriptions → Customise offers hides any part.
type Props = { isArabic: boolean; onOpenSettings?: () => void };

export default function OffersPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const layout = useScreenLayout("offers");
  const locale = localeOf(isArabic);
  const [data, setData] = useState<CouponsAnswer | null>(null);
  const [plans, setPlans] = useState<Choice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [state, setState] = useState<CouponState | "">("");
  // The coupon that is open in the form; "new" writes one.
  const [writing, setWriting] = useState<Coupon | "new" | null>(null);
  const version = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      const mine = quiet ? version.current : ++version.current;
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      try {
        const answer = await apiRequest<CouponsAnswer>("/coupons");
        if (mine !== version.current) return;
        setData(answer);
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine !== version.current) return;
        setError(
          offerError(
            reason,
            isArabic,
            isArabic ? "تعذر تحميل الكوبونات." : "Could not load the coupons.",
          ),
        );
      } finally {
        if (!quiet && mine === version.current) setLoading(false);
      }
    },
    [isArabic],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(() => load(true), { enabled: !loading && writing === null });

  // The names of the packages; without them the list says how many.
  useEffect(() => {
    let active = true;
    packagesApi
      .all()
      .then((list) => {
        if (active && Array.isArray(list))
          setPlans(
            list
              .filter((plan) => plan.isActive && !plan.archivedAt)
              .map((plan) => ({ id: plan.id, name: plan.name })),
          );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const branches = useMemo<Choice[]>(
    () => auth.branches.map((branch) => ({ id: branch.id, name: branch.name })),
    [auth.branches],
  );
  const nameIn = (list: Choice[]) => (id: string) =>
    list.find((one) => one.id === id)?.name ?? p("أخرى", "Other");
  const namesOf = (ids: string[], list: Choice[], every: string) => {
    if (ids.length === 0) return every;
    const names = ids.map(nameIn(list));
    const rest = names.length - 2;
    return rest > 0
      ? `${names.slice(0, 2).join(p("، ", ", "))} +${formatNumber(rest, locale)}`
      : names.join(p("، ", ", "));
  };

  const coupons = data?.coupons ?? [];
  const rows = filterCoupons(coupons, search, state);

  async function remove(coupon: Coupon) {
    const sure = await askConfirm({
      title: p(`حذف الكوبون ${coupon.code}؟`, `Delete coupon ${coupon.code}?`),
      message: p(
        "لم يُستخدم بعد، فلن يتأثر أي اشتراك.",
        "It was not used yet, so no subscription is affected.",
      ),
      tone: "danger",
      confirmLabel: p("حذف", "Delete"),
    });
    if (!sure) return;
    try {
      await apiRequest<void>(`/coupons/${encodeURIComponent(coupon.id)}`, {
        method: "DELETE",
      });
      notify(p("حُذف الكوبون.", "Coupon deleted."), { tone: "success" });
      await load();
    } catch (reason) {
      notify(
        offerError(
          reason,
          isArabic,
          p("تعذر حذف الكوبون.", "Could not delete the coupon."),
        ),
        { tone: "error" },
      );
    }
  }

  const columns: DataTableColumn<Coupon>[] = [
    {
      key: "code",
      header: p("الكوبون", "Coupon"),
      cell: (coupon) => (
        <span className="block">
          <bdi className="block font-bold" dir="ltr">
            {coupon.code}
          </bdi>
          <span className="block text-xs text-slate-500">{coupon.name}</span>
        </span>
      ),
      sortValue: (coupon) => coupon.code,
    },
    {
      key: "off",
      header: p("الخصم", "Discount"),
      cell: (coupon) => (
        <bdi className="font-bold tabular-nums">
          {couponOff(coupon, isArabic)}
        </bdi>
      ),
    },
    {
      key: "period",
      header: p("المدة", "Period"),
      cell: (coupon) => couponPeriod(coupon, isArabic),
      sortValue: (coupon) => coupon.endsOn,
    },
    {
      key: "where",
      header: p("الباقات والفروع", "Packages and branches"),
      cell: (coupon) => (
        <span className="block text-sm">
          <span className="block">
            {namesOf(coupon.planIds, plans, p("كل الباقات", "Every package"))}
          </span>
          {branches.length > 1 && (
            <span className="block text-xs text-slate-500">
              {namesOf(
                coupon.branchIds,
                branches,
                p("كل الفروع", "Every branch"),
              )}
            </span>
          )}
        </span>
      ),
    },
    {
      key: "uses",
      header: p("الاستخدام", "Uses"),
      hidden: !isShown(layout, "columns", "uses"),
      cell: (coupon) => (
        <span className="tabular-nums">
          {formatNumber(coupon.uses, locale)}
          {coupon.maxUses !== null &&
            ` ${p("من", "of")} ${formatNumber(coupon.maxUses, locale)}`}
        </span>
      ),
      sortValue: (coupon) => coupon.uses,
    },
    {
      key: "given",
      header: p("خُصم حتى الآن", "Taken off so far"),
      hidden: !isShown(layout, "columns", "given"),
      cell: (coupon) =>
        coupon.given.length === 0
          ? "—"
          : coupon.given.map((one) => (
              <bdi className="block tabular-nums" key={one.currency}>
                {formatCurrency(one.amount, one.currency, locale)}
              </bdi>
            )),
    },
    {
      key: "state",
      header: p("الحالة", "State"),
      cell: (coupon) => {
        const words = COUPON_STATES[coupon.state];
        return (
          <StatusBadge status={words.symbol} tone={words.tone}>
            {say(words, isArabic)}
          </StatusBadge>
        );
      },
      sortValue: (coupon) => coupon.state,
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      cell: (coupon) => (
        <span className="flex flex-wrap justify-end gap-2">
          {coupon.actions.edit && (
            <Button
              onClick={() => setWriting(coupon)}
              size="sm"
              variant="secondary"
            >
              {p("تعديل", "Edit")}
            </Button>
          )}
          {coupon.actions.remove && (
            <Button
              onClick={() => void remove(coupon)}
              size="sm"
              variant="tertiary"
            >
              {p("حذف", "Delete")}
            </Button>
          )}
        </span>
      ),
    },
  ];

  const filtered = search.trim() !== "" || state !== "";
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        actions={
          <>
            {onOpenSettings && (
              <Button onClick={onOpenSettings} variant="secondary">
                {p("تخصيص الصفحة", "Customise the page")}
              </Button>
            )}
            <Button onClick={() => setWriting("new")}>
              {p("كوبون جديد", "New coupon")}
            </Button>
          </>
        }
        description={p(
          "رمز يخصم نسبة أو مبلغاً من الاشتراك، بمدة وعدد مرات وباقات تختارها.",
          "A code that takes a percent or an amount off a subscription, for the period, uses and packages you choose.",
        )}
        eyebrow={p("الباقات", "Packages")}
        icon="offers"
        title={p("العروض والكوبونات", "Offers and coupons")}
      />
      {coupons.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <SearchField
            className="min-w-56 flex-1"
            clearLabel={p("مسح البحث", "Clear the search")}
            label={p("ابحث بالرمز أو الاسم", "Search the code or the name")}
            onChange={setSearch}
            value={search}
          />
          <SelectField
            label={p("الحالة", "State")}
            onChange={(event) =>
              setState(event.target.value as CouponState | "")
            }
            value={state}
          >
            <option value="">{p("كل الحالات", "Every state")}</option>
            {(Object.keys(COUPON_STATES) as CouponState[]).map((key) => (
              <option key={key} value={key}>
                {say(COUPON_STATES[key], isArabic)}
              </option>
            ))}
          </SelectField>
          {isShown(layout, "buttons", "export") && (
            <Button
              disabled={rows.length === 0}
              onClick={() =>
                downloadText(
                  `coupons-${data?.today ?? ""}.csv`,
                  couponsCsv(rows, nameIn(plans), nameIn(branches), isArabic),
                )
              }
              variant="secondary"
            >
              {p("تنزيل", "Download")}
            </Button>
          )}
        </div>
      )}
      {error ? (
        <InlineAlert
          action={
            <Button onClick={() => void load()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={error}
        />
      ) : (
        <DataTable
          columns={columns}
          empty={
            filtered ? (
              <EmptyState
                action={
                  <Button
                    onClick={() => {
                      setSearch("");
                      setState("");
                    }}
                    variant="secondary"
                  >
                    {p("عرض كل الكوبونات", "Show every coupon")}
                  </Button>
                }
                icon={<AppIcon name="offers" variant="tile" />}
                title={p("لا كوبون يطابق البحث", "No coupon matches")}
              />
            ) : (
              <EmptyState
                action={
                  <Button onClick={() => setWriting("new")}>
                    {p("كوبون جديد", "New coupon")}
                  </Button>
                }
                description={p(
                  "اكتب الرمز والخصم، ثم يكتبه البائع عند البيع.",
                  "Write the code and the discount, and the seller types it in the sale.",
                )}
                icon={<AppIcon name="offers" variant="tile" />}
                title={p("لا كوبونات بعد", "No coupons yet")}
              />
            )
          }
          isArabic={isArabic}
          label={p("الكوبونات", "Coupons")}
          loading={loading}
          rowKey={(coupon) => coupon.id}
          rows={rows}
        />
      )}
      {writing !== null && data && (
        <CouponForm
          branches={branches}
          coupon={writing === "new" ? null : writing}
          currencies={data.currencies}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setWriting(null)}
          onSaved={() => {
            setWriting(null);
            notify(p("حُفظ الكوبون.", "Coupon saved."), { tone: "success" });
            void load();
          }}
          plans={plans}
        />
      )}
    </div>
  );
}
