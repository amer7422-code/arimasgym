import { useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, SelectField } from "../../shared/ui/Controls";
import { EmptyState, PageHeader } from "../../shared/ui/Primitives";
import { TabPanel, Tabs, type TabItem } from "../../shared/ui/Tabs";
import { query } from "../hr/hrShared";
import AccountsTab from "./AccountsTab";
import EntriesTab from "./EntriesTab";
import EntryWindow from "./EntryWindow";
import IncomeTab from "./IncomeTab";
import JournalsTab, { type JournalFilters } from "./JournalsTab";
import LedgerTab from "./LedgerTab";
import MonthsTab from "./MonthsTab";
import OverviewTab from "./OverviewTab";
import StatementsTab from "./StatementsTab";
import {
  localToday,
  periodRange,
  type AccountingOptions,
  type Range,
  type Statement,
} from "./accountingShared";
import { useAccounting } from "./useAccounting";

// ACC-02: Finance → Accounting (accounting.read). Nothing is written twice: every sale, payment, expense and salary posts
// its own entry, and this page reads them as a ledger and as statements. What it adds itself is journals, opening
// balances, other income and closing a month, each with its own permission. Linked to the rest of the app: an entry opens
// the member, the expense, the payroll or the drawer it came from, waiting journals also show in the approvals center and
// the bell, and the rules live in Settings → Finance → Accounting.
type Props = {
  isArabic: boolean;
  onOpenSettings?: () => void;
};
type Tab =
  | "overview"
  | "entries"
  | "accounts"
  | "ledger"
  | "statements"
  | "income"
  | "months";
type EntryView = "all" | "manual";
const NO_FILTERS: JournalFilters = { q: "", status: "" };

export default function AccountingPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const layout = useScreenLayout("accounting");
  const [everyBranch, setEveryBranch] = useState(false);
  const branchId = auth.branchId ?? undefined;
  const scope = everyBranch ? undefined : branchId;

  const [tab, setTab] = useState<Tab>("overview");
  const [entryView, setEntryView] = useState<EntryView>("all");
  const [journalFilters, setJournalFilters] = useState(NO_FILTERS);
  const [incomeSearch, setIncomeSearch] = useState("");
  // Another part of the page asked for a list: it opens afresh with what was asked.
  const [asked, setAsked] = useState(0);
  const [statement, setStatement] = useState<Statement>("income");
  const [account, setAccount] = useState("");
  const [entryId, setEntryId] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Range | null>(null);

  // What the forms need to know about the branch in view: its day, its drawer, its rules and what the reader may do.
  const facts = useAccounting<AccountingOptions>({
    group: `options:${branchId ?? "none"}`,
    path: branchId ? `/accounting/options${query({ branchId })}` : null,
    isArabic,
    fallback: p(
      "تعذر تحميل إعدادات المحاسبة.",
      "Could not load the accounting settings.",
    ),
  });
  const options = facts.data;
  const today = options?.today ?? localToday();
  const range = chosen ?? periodRange("month", today);
  const canExport = isShown(layout, "buttons", "export");
  const shown = (key: string) => isShown(layout, "columns", key);

  const items: TabItem<Tab>[] = [
    { id: "overview", label: p("نظرة عامة", "Overview") },
    {
      id: "entries",
      label: p("القيود", "Entries"),
      hidden: !shown("entriesTab"),
    },
    {
      id: "accounts",
      label: p("دليل الحسابات", "Accounts"),
      hidden: !shown("accountsTab"),
    },
    {
      id: "ledger",
      label: p("دفتر الأستاذ", "Ledger"),
      hidden: !shown("ledgerTab"),
    },
    {
      id: "statements",
      label: p("القوائم المالية", "Statements"),
      hidden: !shown("statementsTab"),
    },
    {
      id: "income",
      label: p("إيرادات أخرى", "Other income"),
      hidden: !shown("incomeTab"),
    },
    {
      id: "months",
      label: p("إغلاق الأشهر", "Closing months"),
      hidden: !shown("monthsTab"),
    },
  ];
  const isHidden = (id: Tab) =>
    items.find((item) => item.id === id)?.hidden ?? false;
  const current = isHidden(tab) ? "overview" : tab;

  function openLedger(code: string, days?: Range) {
    setEntryId(null);
    setAccount(code);
    if (days) setChosen(days);
    setTab("ledger");
  }
  function openJournals(filters: JournalFilters) {
    setEntryId(null);
    setJournalFilters(filters);
    setAsked((count) => count + 1);
    setEntryView("manual");
    setTab("entries");
  }
  const openWaiting = () => openJournals({ q: "", status: "PENDING" });
  const changed = () => void facts.reload();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        actions={
          onOpenSettings && (
            <Button onClick={onOpenSettings} variant="secondary">
              {p("إعدادات المحاسبة", "Accounting settings")}
            </Button>
          )
        }
        description={p(
          "كل بيع ودفعة ومصروف وراتب في دفتر واحد، ومنه الأرباح والأرصدة.",
          "Every sale, payment, expense and salary in one book, with the profit and the balances it gives.",
        )}
        eyebrow={p("الإدارة المالية", "Finance")}
        icon="accounting"
        title={p("المحاسبة", "Accounting")}
      />
      {branchId && auth.branches.length > 1 && (
        <div className="max-w-xs">
          <SelectField
            label={p("الفروع", "Branches")}
            onChange={(event) => setEveryBranch(event.target.value === "all")}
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
      <Tabs
        idBase="accounting"
        items={items}
        label={p("أقسام المحاسبة", "Parts of accounting")}
        onChange={setTab}
        value={current}
      />
      <TabPanel idBase="accounting" value={current}>
        {current === "overview" && (
          <OverviewTab
            branchId={scope}
            canClose={options?.can.closeMonth ?? false}
            isArabic={isArabic}
            layout={layout}
            onOpenLedger={openLedger}
            onOpenMonths={
              isHidden("months") ? undefined : () => setTab("months")
            }
            onOpenStatements={
              isHidden("statements")
                ? undefined
                : () => {
                    setStatement("income");
                    setTab("statements");
                  }
            }
            onOpenWaiting={openWaiting}
          />
        )}
        {current === "entries" && (
          <div className="space-y-4">
            <Tabs
              idBase="accounting-entries"
              items={[
                { id: "all", label: p("كل القيود", "Every entry") },
                { id: "manual", label: p("القيود اليدوية", "Manual journals") },
              ]}
              label={p("نوع القيود", "Kind of entries")}
              onChange={(view: EntryView) => {
                setJournalFilters(NO_FILTERS);
                setEntryView(view);
              }}
              value={entryView}
              variant="pill"
            />
            <TabPanel idBase="accounting-entries" value={entryView}>
              {entryView === "all" ? (
                <EntriesTab
                  branchId={scope}
                  canExport={canExport}
                  isArabic={isArabic}
                  key={scope ?? "all"}
                  onOpenEntry={setEntryId}
                />
              ) : (
                <JournalsTab
                  branchId={scope}
                  initial={journalFilters}
                  isArabic={isArabic}
                  key={`${scope ?? "all"}:${asked}`}
                  layout={layout}
                  onChanged={changed}
                  onOpenEntry={setEntryId}
                  onOpenLedger={openLedger}
                  options={options}
                />
              )}
            </TabPanel>
          </div>
        )}
        {current === "accounts" && (
          <AccountsTab
            branchId={scope}
            canManage={auth.hasPermission("accounting.accounts.manage")}
            isArabic={isArabic}
            onChanged={changed}
            onOpenLedger={openLedger}
          />
        )}
        {current === "ledger" && (
          <LedgerTab
            account={account}
            branchId={scope}
            canExport={canExport}
            isArabic={isArabic}
            onAccount={setAccount}
            onOpenEntry={setEntryId}
            onRange={setChosen}
            range={range}
            today={today}
          />
        )}
        {current === "statements" && (
          <StatementsTab
            branchId={scope}
            canExport={canExport}
            isArabic={isArabic}
            onOpenLedger={openLedger}
            onRange={setChosen}
            onStatement={setStatement}
            range={range}
            statement={statement}
            today={today}
          />
        )}
        {current === "income" && (
          <IncomeTab
            branchId={scope}
            initialSearch={incomeSearch}
            isArabic={isArabic}
            key={`${scope ?? "all"}:${asked}`}
            layout={layout}
            onChanged={changed}
            onOpenEntry={setEntryId}
            options={options}
          />
        )}
        {current === "months" &&
          (branchId ? (
            <MonthsTab
              branchId={branchId}
              isArabic={isArabic}
              key={branchId}
              onChanged={changed}
              onOpenWaiting={openWaiting}
              today={today}
            />
          ) : (
            <EmptyState
              description={p(
                "كل فرع يغلق أشهره وحده.",
                "Each branch closes its own months.",
              )}
              icon={<AppIcon name="branches" variant="tile" />}
              title={p("اختر فرعاً أولاً", "Choose a branch first")}
            />
          ))}
      </TabPanel>
      {entryId && (
        <EntryWindow
          entryId={entryId}
          isArabic={isArabic}
          key={entryId}
          onClose={() => setEntryId(null)}
          onOpenEntry={setEntryId}
          onOpenLedger={openLedger}
          onOpenTab={(kind, search) => {
            if (kind === "journals") {
              openJournals({ q: search, status: "" });
              return;
            }
            setEntryId(null);
            setIncomeSearch(search);
            setAsked((count) => count + 1);
            setTab("income");
          }}
        />
      )}
    </div>
  );
}
