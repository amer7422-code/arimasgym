import { useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, SelectField, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, PageHeader, Panel } from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { LevelBar } from "../../shared/ui/Shapes";
import { TabPanel, Tabs } from "../../shared/ui/Tabs";
import { Amount, Answer, Notice } from "../accounting/AccountingParts";
import { dayText, isZero } from "../accounting/accountingShared";
import { useAccounting } from "../accounting/useAccounting";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import { say } from "../targets/targetsShared";
import AssetForm from "./AssetForm";
import AssetWindow from "./AssetWindow";
import DepreciationTab from "./DepreciationTab";
import {
  STATES,
  STATE_KEYS,
  assetsCsv,
  named,
  shareLost,
  type Asset,
  type AssetOptions,
  type AssetPage,
  type AssetState,
} from "./assetsShared";

// FIN-PAGES-01: Finance → Assets and depreciation (asset.read). What each branch owns and uses, what it cost, and what it is worth
// now. An asset takes its cost out of an approved expense, so nothing is paid here. A finished month is read and then posted by a
// person, and every step that moves money has its own permission. Linked to the rest: an asset opens its expense, a sale for cash goes
// into the open drawer, and the bell says when a month or a maintenance waits.
type Props = { isArabic: boolean; onOpenSettings?: () => void };
type Tab = "assets" | "depreciation";
type Filters = { q: string; state: AssetState | ""; categoryId: string };
const EMPTY: Filters = { q: "", state: "", categoryId: "" };
const PAGE_SIZE = 25;

export default function AssetsPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId ?? undefined;
  const layout = useScreenLayout("assets");
  const shown = (key: string) => isShown(layout, "columns", key);
  const [everyBranch, setEveryBranch] = useState(false);
  const scope = everyBranch ? undefined : branchId;
  const [tab, setTab] = useState<Tab>("assets");
  const [draft, setDraft] = useState(EMPTY);
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const busy = adding || openId !== null;

  const facts = useAccounting<AssetOptions>({
    group: `asset-options:${branchId ?? "none"}`,
    path: branchId ? `/assets/options${query({ branchId })}` : null,
    isArabic,
    fallback: p("تعذر تحميل نموذج الأصل.", "Could not load the asset form."),
    paused: busy,
  });
  const options = facts.data;
  const read = useAccounting<AssetPage>({
    group: `assets:${scope ?? "all"}`,
    path: `/assets${query({
      branchId: scope,
      q: filters.q.trim(),
      state: filters.state,
      categoryId: filters.categoryId,
      page: String(page),
      pageSize: String(PAGE_SIZE),
    })}`,
    isArabic,
    fallback: p("تعذر تحميل الأصول.", "Could not load the assets."),
    paused: busy,
  });

  function apply(next: Filters) {
    setDraft(next);
    setFilters(next);
    setPage(1);
  }
  const changed = () => {
    void read.reload();
    void facts.reload();
  };

  const columns: DataTableColumn<Asset>[] = [
    {
      key: "asset",
      header: p("الأصل", "Asset"),
      cell: (row) => (
        <div className="min-w-0 space-y-0.5">
          <p className="font-bold text-slate-900">
            {row.name}
            {row.quantity > 1 && (
              <span className="ms-1 text-xs font-normal text-slate-500">
                × {row.quantity}
              </span>
            )}
          </p>
          <p className="text-xs text-slate-500">
            <bdi className="tabular-nums" dir="ltr">
              {row.assetNo}
            </bdi>{" "}
            · {named(row.category, isArabic)}
            {!scope && ` · ${row.branchName}`}
          </p>
        </div>
      ),
    },
    {
      key: "location",
      header: p("المكان", "Place"),
      hidden: !shown("location"),
      cell: (row) => row.location ?? "—",
    },
    {
      key: "cost",
      header: p("التكلفة", "Cost"),
      hidden: !shown("cost"),
      cell: (row) => (
        <div>
          <Amount
            currency={row.currency}
            isArabic={isArabic}
            value={row.cost}
          />
          <p className="text-xs tabular-nums text-slate-500">
            {dayText(row.acquiredOn, isArabic)}
          </p>
        </div>
      ),
    },
    {
      key: "value",
      header: p("القيمة الآن", "Value now"),
      hidden: !shown("bookValue"),
      cell: (row) => {
        const lost = shareLost(row);
        return (
          <div className="min-w-28 space-y-1">
            <Amount
              className="font-bold"
              currency={row.currency}
              isArabic={isArabic}
              value={row.bookValue}
            />
            {row.lifeMonths !== null && row.state !== "DISPOSED" && (
              <LevelBar
                kind="left"
                max={lost.max}
                value={lost.max - lost.value}
              />
            )}
          </div>
        );
      },
    },
    {
      key: "monthly",
      header: p("الإهلاك الشهري", "Each month"),
      hidden: !shown("monthly"),
      cell: (row) =>
        row.lifeMonths === null && row.state !== "DISPOSED" ? (
          <span className="text-xs text-amber-700">
            {p("مدة الاستخدام غير مكتوبة", "Years of use not written")}
          </span>
        ) : isZero(row.monthly) ? (
          "—"
        ) : (
          <Amount
            currency={row.currency}
            isArabic={isArabic}
            value={row.monthly}
          />
        ),
    },
    {
      key: "state",
      header: p("الحالة", "State"),
      cell: (row) => (
        <div className="space-y-1">
          <StatusBadge
            status={STATES[row.state].key}
            tone={STATES[row.state].tone}
          >
            {say(STATES[row.state], isArabic)}
          </StatusBadge>
          {row.maintenanceDue && (
            <p className="text-xs text-slate-500">
              {p("الصيانة القادمة", "Next maintenance")}{" "}
              <span className="tabular-nums">
                {dayText(row.maintenanceDue, isArabic)}
              </span>
            </p>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => (
        <Button onClick={() => setOpenId(row.id)} size="sm" variant="secondary">
          {p("التفاصيل", "Details")}
        </Button>
      ),
    },
  ];

  const depreciationShown = shown("depreciationTab");
  const current = depreciationShown ? tab : "assets";

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        actions={
          <div className="flex flex-wrap gap-2">
            {onOpenSettings && (
              <Button onClick={onOpenSettings} variant="secondary">
                {p("إعدادات الأصول", "Asset settings")}
              </Button>
            )}
            {options?.can.add && (
              <Button onClick={() => setAdding(true)}>
                {p("أصل جديد", "New asset")}
              </Button>
            )}
          </div>
        }
        description={p(
          "أجهزة النادي وأثاثه: كم كلّفت، وكم تساوي الآن، ومتى صيانتها القادمة.",
          "The club's machines and furniture: what they cost, what they are worth now, and when they are next maintained.",
        )}
        eyebrow={p("الإدارة المالية", "Finance")}
        icon="assets"
        title={p("الأصول والإهلاك", "Assets and depreciation")}
      />
      {branchId && auth.branches.length > 1 && current === "assets" && (
        <div className="max-w-xs">
          <SelectField
            label={p("الفروع", "Branches")}
            onChange={(event) => {
              setEveryBranch(event.target.value === "all");
              setPage(1);
            }}
            value={everyBranch ? "all" : "one"}
          >
            <option value="one">
              {auth.branches.find((branch) => branch.id === branchId)?.name ??
                p("هذا الفرع", "This branch")}
            </option>
            <option value="all">{p("كل الفروع معاً", "Every branch")}</option>
          </SelectField>
        </div>
      )}
      {depreciationShown && (
        <Tabs
          idBase="assets"
          items={[
            { id: "assets", label: p("الأصول", "Assets") },
            { id: "depreciation", label: p("الإهلاك", "Depreciation") },
          ]}
          label={p("أجزاء الصفحة", "Parts of the page")}
          onChange={setTab}
          value={current}
        />
      )}
      <TabPanel idBase="assets" value={current}>
        {current === "depreciation" ? (
          branchId ? (
            <DepreciationTab
              branchId={branchId}
              isArabic={isArabic}
              key={branchId}
              onChanged={changed}
              onOpenAsset={setOpenId}
            />
          ) : (
            <EmptyState
              description={p(
                "لكل فرع إهلاكه وحده.",
                "Each branch has its own depreciation.",
              )}
              icon={<AppIcon name="branches" variant="tile" />}
              title={p("اختر فرعاً أولاً", "Choose a branch first")}
            />
          )
        ) : (
          <div className="space-y-4">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                apply(draft);
              }}
            >
              <FilterBar
                activeCount={
                  Object.values(filters).filter((value) => value.trim() !== "")
                    .length
                }
                label={p("تصفية الأصول", "Filter assets")}
                onReset={() => apply(EMPTY)}
                resetLabel={p("مسح التصفية", "Clear filters")}
              >
                <SearchField
                  clearLabel={p("مسح البحث", "Clear search")}
                  label={p(
                    "ابحث بالاسم أو الرقم أو المكان",
                    "Search by name, number or place",
                  )}
                  onChange={(q) => setDraft((d) => ({ ...d, q }))}
                  value={draft.q}
                />
                <SelectField
                  label={p("الحالة", "State")}
                  onChange={(event) =>
                    setDraft((d) => ({
                      ...d,
                      state: event.target.value as AssetState | "",
                    }))
                  }
                  value={draft.state}
                >
                  <option value="">{p("كل الحالات", "Every state")}</option>
                  {STATE_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {say(STATES[key], isArabic)}
                    </option>
                  ))}
                </SelectField>
                {options && (
                  <SelectField
                    label={p("النوع", "Kind")}
                    onChange={(event) =>
                      setDraft((d) => ({
                        ...d,
                        categoryId: event.target.value,
                      }))
                    }
                    value={draft.categoryId}
                  >
                    <option value="">{p("كل الأنواع", "Every kind")}</option>
                    {options.categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {named(category, isArabic)}
                      </option>
                    ))}
                  </SelectField>
                )}
                <Button type="submit" variant="secondary">
                  {p("تطبيق", "Apply")}
                </Button>
              </FilterBar>
            </form>
            <Answer isArabic={isArabic} read={read}>
              {(data) => (
                <>
                  {data.withoutLife > 0 && (
                    <Notice
                      action={
                        options?.can.manageSettings &&
                        onOpenSettings && (
                          <Button
                            onClick={onOpenSettings}
                            size="sm"
                            variant="secondary"
                          >
                            {p("كتابة المدد", "Write the years")}
                          </Button>
                        )
                      }
                    >
                      {p(
                        `أصول لا تُهلك لأن مدة استخدامها غير مكتوبة: ${data.withoutLife}. اسأل المحاسب عن المدة ثم اكتبها في الأصل.`,
                        `Assets that lose no value because nobody wrote how long they are used: ${data.withoutLife}. Ask the accountant, then write it on the asset.`,
                      )}
                    </Notice>
                  )}
                  {shown("totals") &&
                    data.totals.map((total) => (
                      <Panel key={total.currency}>
                        <dl className="grid gap-4 sm:grid-cols-3">
                          <div>
                            <dt className="text-xs text-slate-500">
                              {p(
                                `تكلفة ${total.count} من الأصول`,
                                `Cost of ${total.count} assets`,
                              )}
                            </dt>
                            <dd className="text-lg font-black">
                              <Amount
                                currency={total.currency}
                                isArabic={isArabic}
                                value={total.cost}
                              />
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-slate-500">
                              {p("الإهلاك حتى الآن", "Depreciation so far")}
                            </dt>
                            <dd className="text-lg font-black">
                              <Amount
                                currency={total.currency}
                                isArabic={isArabic}
                                value={total.accumulated}
                              />
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-slate-500">
                              {p("قيمتها الآن", "Their value now")}
                            </dt>
                            <dd className="text-lg font-black">
                              <Amount
                                currency={total.currency}
                                isArabic={isArabic}
                                value={total.bookValue}
                              />
                            </dd>
                          </div>
                        </dl>
                      </Panel>
                    ))}
                  {isShown(layout, "buttons", "export") &&
                    data.items.length > 0 && (
                      <div className="flex justify-end">
                        <Button
                          onClick={() =>
                            downloadText(
                              "assets.csv",
                              assetsCsv(data.items, isArabic),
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
                        action={
                          options?.can.add && (
                            <Button onClick={() => setAdding(true)}>
                              {p("أصل جديد", "New asset")}
                            </Button>
                          )
                        }
                        description={p(
                          "ابدأ بالأجهزة التي يملكها النادي الآن، ثم أضف كل جهاز جديد من مصروفه.",
                          "Begin with the machines the club owns now, then add each new one from its expense.",
                        )}
                        icon={<AppIcon name="assets" variant="tile" />}
                        title={p("لا أصول هنا", "No assets here")}
                      />
                    }
                    isArabic={isArabic}
                    label={p("الأصول", "Assets")}
                    pagination={{
                      page: data.page,
                      pages: Math.max(1, Math.ceil(data.total / data.pageSize)),
                      total: data.total,
                      onPage: setPage,
                    }}
                    rowKey={(row) => row.id}
                    rows={data.items}
                  />
                </>
              )}
            </Answer>
          </div>
        )}
      </TabPanel>
      {adding && options && (
        <AssetForm
          asset={null}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            changed();
          }}
          options={options}
        />
      )}
      {openId && (
        <AssetWindow
          id={openId}
          isArabic={isArabic}
          key={openId}
          layout={layout}
          onChanged={changed}
          onClose={() => setOpenId(null)}
          options={options}
        />
      )}
    </div>
  );
}
