import { useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, PageHeader, Panel } from "../../shared/ui/Primitives";
import { Amount, Answer } from "../accounting/AccountingParts";
import {
  accountText,
  dayText,
  isZero,
  personText,
} from "../accounting/accountingShared";
import { useAccounting } from "../accounting/useAccounting";
import { query } from "../hr/hrShared";
import StatementForm from "./StatementForm";
import StatementView from "./StatementView";
import type {
  BankAccount,
  BankOptions,
  Statement,
  StatementPage,
} from "./bankShared";

// FIN-PAGES-01: Finance → Bank matching (bank.read). What the bank, the card company and the wallets say, beside what the books say.
// A statement is opened for some days of one account, its lines are tied to the entries that made them, and it closes once nothing is
// left. Nothing is counted twice: only what the bank kept for itself is posted, as a bank charge. The drawer is counted on the cash
// page. Settings → Finance → Customise bank matching hides any part.
type Props = { isArabic: boolean; onOpenSettings?: () => void };
const PAGE_SIZE = 25;

export default function BankPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId ?? undefined;
  const layout = useScreenLayout("bank");
  const [account, setAccount] = useState("");
  const [page, setPage] = useState(1);
  const [writing, setWriting] = useState<BankAccount | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const facts = useAccounting<BankOptions>({
    group: `bank-options:${branchId ?? "none"}`,
    path: branchId ? `/bank/options${query({ branchId })}` : null,
    isArabic,
    fallback: p("تعذر تحميل الحسابات.", "Could not load the accounts."),
    paused: writing !== null,
  });
  const read = useAccounting<StatementPage>({
    group: `bank-statements:${branchId ?? "none"}:${account}`,
    path: branchId
      ? `/bank/statements${query({
          branchId,
          account,
          page: String(page),
          pageSize: String(PAGE_SIZE),
        })}`
      : null,
    isArabic,
    fallback: p("تعذر تحميل الكشوف.", "Could not load the statements."),
    paused: writing !== null || openId !== null,
  });

  const columns: DataTableColumn<Statement>[] = [
    {
      key: "account",
      header: p("الحساب", "Account"),
      cell: (row) => (
        <div>
          <p className="font-bold text-slate-900">
            {accountText(row.account, isArabic)}
          </p>
          {row.note && <p className="text-xs text-slate-500">{row.note}</p>}
        </div>
      ),
    },
    {
      key: "days",
      header: p("الأيام", "Days"),
      cell: (row) => (
        <span className="tabular-nums">
          {dayText(row.startsOn, isArabic)} – {dayText(row.endsOn, isArabic)}
        </span>
      ),
    },
    {
      key: "closing",
      header: p("الرصيد في نهايته", "Closing balance"),
      cell: (row) => (
        <Amount
          className="font-bold"
          currency={row.currency}
          isArabic={isArabic}
          value={row.closingBalance}
        />
      ),
    },
    {
      key: "lines",
      header: p("الأسطر المربوطة", "Lines tied"),
      cell: (row) => (
        <span className="tabular-nums">
          {p(
            `${row.matchedCount} من ${row.lineCount}`,
            `${row.matchedCount} of ${row.lineCount}`,
          )}
        </span>
      ),
    },
    {
      key: "status",
      header: p("الحالة", "Status"),
      cell: (row) =>
        row.status === "OPEN" ? (
          <StatusBadge status="IN_PROGRESS" tone="warning">
            {p("مفتوح", "Open")}
          </StatusBadge>
        ) : (
          <div className="space-y-1">
            <StatusBadge status="CLOSED" tone="success">
              {p("مغلق", "Closed")}
            </StatusBadge>
            {row.difference && !isZero(row.difference) && (
              <p className="text-xs text-slate-500">
                {p("بقي فرق", "Left apart")}{" "}
                <Amount
                  currency={row.currency}
                  isArabic={isArabic}
                  value={row.difference}
                />
              </p>
            )}
            {row.closedBy && (
              <p className="text-xs text-slate-500">
                {personText(row.closedBy, isArabic)}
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
        <Button
          onClick={() => setOpenId(row.id)}
          size="sm"
          variant={row.status === "OPEN" ? "primary" : "secondary"}
        >
          {row.status === "OPEN"
            ? p("إكمال المطابقة", "Go on matching")
            : p("عرض الكشف", "See the statement")}
        </Button>
      ),
    },
  ];

  const header = (
    <PageHeader
      actions={
        onOpenSettings && (
          <Button onClick={onOpenSettings} variant="secondary">
            {p("تخصيص الصفحة", "Customise the page")}
          </Button>
        )
      }
      description={p(
        "قارن كشف البنك والبطاقات والمحافظ بما في الدفاتر، واعرف ما ينقص أحدهما.",
        "Compare the statements of the bank, cards and wallets with the books, and see what either one is missing.",
      )}
      eyebrow={p("الإدارة المالية", "Finance")}
      icon="bank"
      title={p("مطابقة البنك", "Bank matching")}
    />
  );

  if (!branchId)
    return (
      <div className="flex flex-col gap-5">
        {header}
        <EmptyState
          description={p(
            "لكل فرع حساباته وكشوفه.",
            "Each branch has its own accounts and statements.",
          )}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      </div>
    );

  if (openId)
    return (
      <div className="flex flex-col gap-5">
        {header}
        <StatementView
          id={openId}
          isArabic={isArabic}
          key={openId}
          layout={layout}
          onBack={() => {
            setOpenId(null);
            void read.reload();
            void facts.reload();
          }}
        />
      </div>
    );

  return (
    <div className="flex flex-col gap-5">
      {header}
      <Answer isArabic={isArabic} read={facts}>
        {(options) =>
          options.accounts.length === 0 ? (
            <EmptyState
              description={p(
                "أضف حساب البنك من دليل الحسابات في المحاسبة، وعلّمه حساباً نقدياً أو بنكياً.",
                "Add the bank account in Accounting, under Accounts, marked as cash or bank.",
              )}
              icon={<AppIcon name="bank" variant="tile" />}
              title={p("لا حسابات للمطابقة", "No accounts to match")}
            />
          ) : (
            <ul
              aria-label={p("الحسابات", "Accounts")}
              className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
            >
              {options.accounts.map((one) => (
                <li key={one.code}>
                  <Panel className="flex h-full flex-col gap-3">
                    <div>
                      <h2 className="font-extrabold text-slate-900">
                        {accountText(one, isArabic)}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {one.last
                          ? one.last.status === "OPEN"
                            ? p("كشفه مفتوح الآن", "Its statement is open now")
                            : p(
                                `طوبق حتى ${dayText(one.last.endsOn, isArabic)}`,
                                `Matched up to ${dayText(one.last.endsOn, isArabic)}`,
                              )
                          : p("لم يُطابق بعد", "Not matched yet")}
                      </p>
                    </div>
                    {isShown(layout, "columns", "balances") && (
                      <p className="text-lg font-black">
                        <Amount
                          currency={options.currency}
                          isArabic={isArabic}
                          value={one.balance}
                        />
                        <span className="ms-2 text-xs font-normal text-slate-500">
                          {p("في الدفاتر الآن", "in the books now")}
                        </span>
                      </p>
                    )}
                    <div className="mt-auto flex flex-wrap gap-2">
                      {one.last?.status === "OPEN" ? (
                        <Button
                          onClick={() => setOpenId(one.last?.id ?? null)}
                          size="sm"
                        >
                          {p("إكمال المطابقة", "Go on matching")}
                        </Button>
                      ) : (
                        options.can.reconcile && (
                          <Button onClick={() => setWriting(one)} size="sm">
                            {p("كشف جديد", "New statement")}
                          </Button>
                        )
                      )}
                      <Button
                        aria-pressed={account === one.code}
                        onClick={() => {
                          setAccount(account === one.code ? "" : one.code);
                          setPage(1);
                        }}
                        size="sm"
                        variant="tertiary"
                      >
                        {account === one.code
                          ? p("كل الكشوف", "Every statement")
                          : p("كشوفه فقط", "Only its statements")}
                      </Button>
                    </div>
                  </Panel>
                </li>
              ))}
            </ul>
          )
        }
      </Answer>
      <Answer isArabic={isArabic} read={read}>
        {(data) => (
          <DataTable
            columns={columns}
            empty={
              <EmptyState
                description={p(
                  "اختر حساباً وابدأ بكشفه الأول.",
                  "Choose an account and begin with its first statement.",
                )}
                icon={<AppIcon name="bank" variant="tile" />}
                title={p("لا كشوف بعد", "No statements yet")}
              />
            }
            isArabic={isArabic}
            label={p("كشوف الحسابات", "Statements")}
            pagination={{
              page: data.page,
              pages: Math.max(1, Math.ceil(data.total / data.pageSize)),
              total: data.total,
              onPage: setPage,
            }}
            rowKey={(row) => row.id}
            rows={data.items}
          />
        )}
      </Answer>
      {writing && facts.data && (
        <StatementForm
          account={writing}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setWriting(null)}
          onSaved={(saved) => {
            setWriting(null);
            setOpenId(saved.id);
          }}
          options={facts.data}
        />
      )}
    </div>
  );
}
