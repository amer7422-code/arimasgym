import type { ReactNode } from "react";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge, TextField } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, Panel } from "../../shared/ui/Primitives";
import { FilterBar } from "../../shared/ui/SearchField";
import { Tabs } from "../../shared/ui/Tabs";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import { cents, fromCents, say } from "../targets/targetsShared";
import {
  AccountButton,
  Amount,
  Answer,
  RangeFields,
  type OpenLedger,
} from "./AccountingParts";
import {
  ACCOUNT_TYPES,
  CASH_CLOSING,
  CASH_OPENING,
  CASH_PARTS,
  EARLIER_RESULT,
  STATEMENTS,
  STATEMENT_KEYS,
  YEAR_RESULT,
  dayText,
  isZero,
  statementCsv,
  type AccountName,
  type BalanceSheet,
  type CashFlow,
  type IncomeStatement,
  type Range,
  type Statement,
  type StatementData,
  type TrialBalance,
  type TrialRow,
} from "./accountingShared";
import { useAccounting } from "./useAccounting";

// ACC-02: the four statements, each currency on its own. Every line opens the ledger behind it, so a figure can always be
// followed down to the sale or the expense that made it.
type Props = {
  branchId?: string;
  isArabic: boolean;
  today: string;
  statement: Statement;
  range: Range;
  canExport: boolean;
  onStatement: (statement: Statement) => void;
  onRange: (range: Range) => void;
  onOpenLedger: OpenLedger;
};
const ROUTES: Record<Statement, string> = {
  income: "income",
  balance: "balance-sheet",
  trial: "trial-balance",
  cashFlow: "cash-flow",
};

export default function StatementsTab({
  branchId,
  isArabic,
  today,
  statement,
  range,
  canExport,
  onStatement,
  onRange,
  onOpenLedger,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const asOf = statement === "balance";
  const read = useAccounting<StatementData["data"]>({
    group: `${statement}:${branchId ?? "all"}`,
    path: `/accounting/statements/${ROUTES[statement]}${query(
      asOf
        ? { branchId, asOf: range.to }
        : { branchId, from: range.from, to: range.to },
    )}`,
    isArabic,
    fallback: p("تعذر تحميل القائمة.", "Could not load the statement."),
  });
  // The answer is of the statement asked for: the read keeps nothing of another one.
  const answer = read.data
    ? ({ kind: statement, data: read.data } as StatementData)
    : null;
  // The balance sheet counts from the first of January, so its lines open that year's ledger.
  const days = asOf
    ? { from: `${range.to.slice(0, 4)}-01-01`, to: range.to }
    : range;
  const open = (account: string) => onOpenLedger(account, days);

  return (
    <div className="space-y-4">
      <Tabs
        idBase="accounting-statement"
        items={STATEMENT_KEYS.map((id) => ({
          id,
          label: say(STATEMENTS[id], isArabic),
        }))}
        label={p("القوائم المالية", "Statements")}
        onChange={onStatement}
        value={statement}
        variant="pill"
      />
      <FilterBar label={p("فترة القائمة", "The statement's period")}>
        {asOf ? (
          <TextField
            label={p("في نهاية يوم", "At the end of")}
            onChange={(event) => {
              const to = event.target.value;
              if (to) onRange({ from: to < range.from ? to : range.from, to });
            }}
            type="date"
            value={range.to}
          />
        ) : (
          <RangeFields
            isArabic={isArabic}
            onChange={onRange}
            range={range}
            today={today}
          />
        )}
      </FilterBar>
      <div
        aria-labelledby={`accounting-statement-tab-${statement}`}
        id="accounting-statement-panel"
        role="tabpanel"
      >
        <Answer isArabic={isArabic} read={read}>
          {() =>
            answer === null ? null : answer.data.currencies.length === 0 ? (
              <EmptyState
                description={p(
                  "اختر فترة أخرى، أو ابدأ بالأرصدة الافتتاحية من القيود.",
                  "Choose another period, or start with the opening balances under entries.",
                )}
                icon={<AppIcon name="accounting" variant="tile" />}
                title={p("لا أرقام في هذه الفترة", "No figures in this period")}
              />
            ) : (
              <div className="space-y-4">
                {canExport && (
                  <div className="flex justify-end">
                    <Button
                      onClick={() =>
                        downloadText(
                          `${ROUTES[statement]}-${range.to}.csv`,
                          statementCsv(answer, isArabic),
                        )
                      }
                      size="sm"
                      variant="secondary"
                    >
                      {p("تنزيل", "Download")}
                    </Button>
                  </div>
                )}
                {answer.kind === "income" && (
                  <IncomeView
                    data={answer.data}
                    isArabic={isArabic}
                    onOpen={open}
                  />
                )}
                {answer.kind === "balance" && (
                  <BalanceView
                    data={answer.data}
                    isArabic={isArabic}
                    onOpen={open}
                  />
                )}
                {answer.kind === "trial" && (
                  <TrialView
                    data={answer.data}
                    isArabic={isArabic}
                    onOpen={open}
                  />
                )}
                {answer.kind === "cashFlow" && (
                  <CashView
                    data={answer.data}
                    isArabic={isArabic}
                    onOpen={open}
                  />
                )}
              </div>
            )
          }
        </Answer>
      </div>
    </div>
  );
}

// ---------- One statement as a table ----------

type Line = {
  key: string;
  /** Null for a line with no account behind it. */
  account: AccountName | null;
  text?: string;
  amounts: string[];
};
type Block = { title: string; lines: Line[]; total: string[] };

function StatementTable({
  label,
  heads,
  blocks,
  result,
  currency,
  isArabic,
  onOpen,
}: {
  label: string;
  /** The names of the amount columns. */
  heads: string[];
  blocks: Block[];
  result: { text: string; amounts: string[] };
  currency: string;
  isArabic: boolean;
  onOpen: (account: string) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const figures = (amounts: string[], bold = false): ReactNode =>
    amounts.map((value, index) => (
      <td className="p-2 text-end" key={index}>
        <Amount
          className={bold ? "font-black" : ""}
          currency={currency}
          isArabic={isArabic}
          value={value}
        />
      </td>
    ));
  return (
    <div className="overflow-x-auto">
      <table aria-label={label} className="kit-table w-full text-sm">
        <thead className="text-xs text-slate-500">
          <tr>
            <th className="p-2 text-start font-bold" scope="col">
              {p("الحساب", "Account")}
            </th>
            {heads.map((head) => (
              <th className="p-2 text-end font-bold" key={head} scope="col">
                {head}
              </th>
            ))}
          </tr>
        </thead>
        {blocks.map((block) => (
          <tbody key={block.title}>
            <tr className="border-t border-slate-200">
              <th
                className="p-2 pt-4 text-start font-extrabold"
                colSpan={heads.length + 1}
                scope="colgroup"
              >
                {block.title}
              </th>
            </tr>
            {block.lines.map((line) => (
              <tr className="border-t border-slate-100" key={line.key}>
                <td className="p-2">
                  {line.account ? (
                    <AccountButton
                      account={line.account}
                      isArabic={isArabic}
                      onOpen={() => onOpen(line.key)}
                    />
                  ) : (
                    line.text
                  )}
                </td>
                {figures(line.amounts)}
              </tr>
            ))}
            {block.lines.length === 0 && (
              <tr className="border-t border-slate-100">
                <td className="p-2 text-slate-500" colSpan={heads.length + 1}>
                  {p("لا شيء في هذه الفترة", "Nothing in this period")}
                </td>
              </tr>
            )}
            <tr className="border-t border-slate-200">
              <td className="p-2 font-bold">{p("المجموع", "Total")}</td>
              {figures(block.total, true)}
            </tr>
          </tbody>
        ))}
        <tfoot>
          <tr className="border-t-2 border-slate-300">
            <td className="p-2 font-black">{result.text}</td>
            {figures(result.amounts, true)}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

const line = (row: AccountName & { amount: string }): Line => ({
  key: row.code,
  account: row,
  amounts: [row.amount],
});

type ViewProps<T> = {
  data: T;
  isArabic: boolean;
  onOpen: (account: string) => void;
};

function IncomeView({ data, isArabic, onOpen }: ViewProps<IncomeStatement>) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return data.currencies.map((one) => (
    <Panel key={one.currency}>
      <StatementTable
        blocks={(["revenue", "expenses"] as const).map((side) => ({
          title: say(
            ACCOUNT_TYPES[side === "revenue" ? "REVENUE" : "EXPENSE"],
            isArabic,
          ),
          lines: one[side].map((row) => ({
            key: row.code,
            account: row,
            amounts: [row.amount, row.previous],
          })),
          total: [one.totals[side], one.previous[side]],
        }))}
        currency={one.currency}
        heads={[
          p("الفترة المختارة", "Chosen period"),
          p(
            `من ${dayText(data.previousFrom, true)} إلى ${dayText(data.previousTo, true)}`,
            `${dayText(data.previousFrom, false)} to ${dayText(data.previousTo, false)}`,
          ),
        ]}
        isArabic={isArabic}
        label={say(STATEMENTS.income, isArabic)}
        onOpen={onOpen}
        result={{
          text: one.totals.net.startsWith("-")
            ? p("صافي الخسارة", "Net loss")
            : p("صافي الربح", "Net profit"),
          amounts: [one.totals.net, one.previous.net],
        }}
      />
    </Panel>
  ));
}

function Balanced({ ok, isArabic }: { ok: boolean; isArabic: boolean }) {
  return (
    <StatusBadge tone={ok ? "success" : "danger"}>
      {ok
        ? isArabic
          ? "الطرفان متساويان"
          : "Both sides are equal"
        : isArabic
          ? "الطرفان غير متساويين، راجع القيود"
          : "The sides differ: check the entries"}
    </StatusBadge>
  );
}

function BalanceView({ data, isArabic, onOpen }: ViewProps<BalanceSheet>) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return data.currencies.map((one) => (
    <Panel className="space-y-3" key={one.currency}>
      <Balanced isArabic={isArabic} ok={one.balanced} />
      <StatementTable
        blocks={[
          {
            title: say(ACCOUNT_TYPES.ASSET, isArabic),
            lines: one.assets.map(line),
            total: [one.totals.assets],
          },
          {
            title: say(ACCOUNT_TYPES.LIABILITY, isArabic),
            lines: one.liabilities.map(line),
            total: [one.totals.liabilities],
          },
          {
            title: say(ACCOUNT_TYPES.EQUITY, isArabic),
            lines: [
              ...one.equity.map(line),
              {
                key: "earlier",
                account: null,
                text: say(EARLIER_RESULT, isArabic),
                amounts: [one.earlierResult],
              },
              {
                key: "year",
                account: null,
                text: say(YEAR_RESULT, isArabic),
                amounts: [one.yearResult],
              },
            ],
            total: [one.totals.equity],
          },
        ]}
        currency={one.currency}
        heads={[p("الرصيد", "Balance")]}
        isArabic={isArabic}
        label={say(STATEMENTS.balance, isArabic)}
        onOpen={onOpen}
        result={{
          text: p(
            "الالتزامات وحقوق الملكية معاً",
            "Liabilities and equity together",
          ),
          amounts: [
            fromCents(
              cents(one.totals.liabilities) + cents(one.totals.equity),
            ),
          ],
        }}
      />
    </Panel>
  ));
}

function CashView({ data, isArabic, onOpen }: ViewProps<CashFlow>) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return data.currencies.map((one) => (
    <Panel className="space-y-3" key={one.currency}>
      <p className="text-sm">
        {say(CASH_OPENING, isArabic)}{" "}
        <Amount
          className="font-black"
          currency={one.currency}
          isArabic={isArabic}
          value={one.opening}
        />
      </p>
      <StatementTable
        blocks={CASH_PARTS.map(({ key, ...words }) => ({
          title: say(words, isArabic),
          lines: one[key].map(line),
          total: [one.totals[key]],
        }))}
        currency={one.currency}
        heads={[p("دخل أو خرج", "In or out")]}
        isArabic={isArabic}
        label={say(STATEMENTS.cashFlow, isArabic)}
        onOpen={onOpen}
        result={{
          text: say(CASH_CLOSING, isArabic),
          amounts: [one.closing],
        }}
      />
    </Panel>
  ));
}

function TrialView({ data, isArabic, onOpen }: ViewProps<TrialBalance>) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const sides = [
    { key: "openingDebit", head: p("أول المدة مدين", "Opening debit") },
    { key: "openingCredit", head: p("أول المدة دائن", "Opening credit") },
    { key: "debit", head: p("مدين", "Debit") },
    { key: "credit", head: p("دائن", "Credit") },
    { key: "closingDebit", head: p("آخر المدة مدين", "Closing debit") },
    { key: "closingCredit", head: p("آخر المدة دائن", "Closing credit") },
  ] as const;
  return data.currencies.map((one) => {
    const total = { ...one.totals, code: "" };
    const rows: (TrialRow | typeof total)[] = [...one.rows, total];
    const columns: DataTableColumn<TrialRow | typeof total>[] = [
      {
        key: "account",
        header: p("الحساب", "Account"),
        cell: (row) =>
          "nameAr" in row ? (
            <AccountButton
              account={row}
              isArabic={isArabic}
              onOpen={() => onOpen(row.code)}
            />
          ) : (
            <span className="font-black">{p("المجموع", "Total")}</span>
          ),
      },
      ...sides.map(
        ({ key, head }): DataTableColumn<TrialRow | typeof total> => ({
          key,
          header: head,
          align: "end",
          cell: (row) =>
            isZero(row[key]) ? (
              "—"
            ) : (
              <Amount
                className={"nameAr" in row ? "" : "font-black"}
                currency={one.currency}
                isArabic={isArabic}
                value={row[key]}
              />
            ),
        }),
      ),
    ];
    return (
      <Panel className="space-y-3" key={one.currency}>
        <Balanced isArabic={isArabic} ok={one.balanced} />
        <DataTable
          columns={columns}
          isArabic={isArabic}
          label={say(STATEMENTS.trial, isArabic)}
          pageSize={0}
          rowKey={(row) => row.code || "total"}
          rows={rows}
        />
      </Panel>
    );
  });
}
