import { useState } from "react";
import { apiRequest } from "../../api/client";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { Panel } from "../../shared/ui/Primitives";
import { SearchField } from "../../shared/ui/SearchField";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import { say } from "../targets/targetsShared";
import AccountForm from "./AccountForm";
import {
  AccountButton,
  Amount,
  Answer,
  type OpenLedger,
} from "./AccountingParts";
import {
  ACCOUNT_TYPES,
  TYPE_ORDER,
  accountText,
  accountingError,
  type Account,
} from "./accountingShared";
import { useAccounting } from "./useAccounting";

// ACC-02: the chart of accounts, one for the whole club, each account with its balance now. An account is switched off,
// never deleted, and the ones the app posts to by itself stay as they are.
type Props = {
  branchId?: string;
  isArabic: boolean;
  canManage: boolean;
  onChanged: () => void;
  onOpenLedger: OpenLedger;
};

/** Each heading, then what stands under it, however deep. */
export function inOrder(
  accounts: readonly Account[],
  parentCode: string | null = null,
  depth = 0,
): { account: Account; depth: number }[] {
  return accounts
    .filter((account) => account.parentCode === parentCode)
    .flatMap((account) => [
      { account, depth },
      ...inOrder(accounts, account.code, depth + 1),
    ]);
}

export default function AccountsTab({
  branchId,
  isArabic,
  canManage,
  onChanged,
  onOpenLedger,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Account | "new" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const read = useAccounting<Account[]>({
    group: `accounts:${branchId ?? "all"}`,
    path: `/accounting/accounts${query({ branchId })}`,
    isArabic,
    fallback: p(
      "تعذر تحميل دليل الحسابات.",
      "Could not load the chart of accounts.",
    ),
    paused: editing !== null || busy !== null,
  });

  async function turn(account: Account, isActive: boolean) {
    if (!isActive) {
      const yes = await askConfirm({
        title: p(
          `إيقاف حساب «${account.nameAr}»؟`,
          `Switch off "${account.nameEn}"?`,
        ),
        message: p(
          "لا يُسجَّل فيه شيء جديد، وتبقى قيوده السابقة في التقارير.",
          "Nothing new is posted to it, and its earlier entries stay in the reports.",
        ),
        confirmLabel: p("إيقاف", "Switch off"),
      });
      if (!yes) return;
    }
    setBusy(account.code);
    try {
      await apiRequest<Account>(
        `/accounting/accounts/${encodeURIComponent(account.code)}`,
        { method: "PATCH", body: { isActive } },
      );
      onChanged();
    } catch (reason) {
      notify(
        accountingError(
          reason,
          isArabic,
          p("تعذر تعديل الحساب.", "Could not change the account."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusy(null);
      await read.reload();
    }
  }

  const wanted = q.trim().toLowerCase();
  const matches = (account: Account) =>
    wanted === "" ||
    [account.code, account.nameAr, account.nameEn].some((text) =>
      text.toLowerCase().includes(wanted),
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SearchField
          className="min-w-64 flex-1"
          clearLabel={p("مسح البحث", "Clear search")}
          label={p("ابحث برقم الحساب أو اسمه", "Search by number or name")}
          onChange={setQ}
          value={q}
        />
        {canManage && (
          <Button onClick={() => setEditing("new")}>
            {p("حساب جديد", "New account")}
          </Button>
        )}
      </div>
      <Answer isArabic={isArabic} read={read}>
        {(accounts) => {
          const groups = TYPE_ORDER.map((type) => ({
            type,
            rows: inOrder(accounts.filter((one) => one.type === type)).filter(
              ({ account }) => matches(account),
            ),
          })).filter((group) => group.rows.length > 0);
          return (
            <div className="space-y-4">
              {groups.length === 0 && (
                <p className="text-sm text-slate-500" role="status">
                  {p(
                    "لا حساب بهذا الاسم أو الرقم.",
                    "No account has this name or number.",
                  )}
                </p>
              )}
              {groups.map(({ type, rows }) => (
                <Panel key={type}>
                  <h2 className="mb-2 font-extrabold">
                    {say(ACCOUNT_TYPES[type], isArabic)}
                  </h2>
                  <ul className="divide-y divide-slate-100">
                    {rows
                      // The main heading says what the panel's title says.
                      .filter(({ account }) => account.parentCode !== null)
                      .map(({ account, depth }) => (
                        <li
                          className="gap-3 py-2 sm:flex sm:items-center sm:justify-between"
                          key={account.code}
                          style={{
                            paddingInlineStart: `${Math.max(0, depth - 1)}rem`,
                          }}
                        >
                          <div className="min-w-0">
                            <AccountButton
                              account={account}
                              isArabic={isArabic}
                              onOpen={
                                account.isHeading
                                  ? undefined
                                  : () => onOpenLedger(account.code)
                              }
                            />
                            <span className="flex flex-wrap gap-1.5">
                              {account.isHeading && (
                                <StatusBadge>
                                  {p("عنوان", "Heading")}
                                </StatusBadge>
                              )}
                              {account.isCash && (
                                <StatusBadge tone="info">
                                  {p("نقد أو بنك", "Cash or bank")}
                                </StatusBadge>
                              )}
                              {!account.isActive && (
                                <StatusBadge status="INACTIVE">
                                  {p("متوقف", "Off")}
                                </StatusBadge>
                              )}
                            </span>
                          </div>
                          <div className="flex min-h-11 items-center justify-between gap-3 sm:justify-end">
                            <span className="me-auto font-bold sm:me-0 sm:text-end">
                              {account.balances.map((balance) => (
                                <span className="block" key={balance.currency}>
                                  <Amount
                                    currency={balance.currency}
                                    isArabic={isArabic}
                                    value={balance.amount}
                                  />
                                </span>
                              ))}
                            </span>
                            {canManage && (
                              <Button
                                onClick={() => setEditing(account)}
                                size="sm"
                                variant="tertiary"
                              >
                                {p("تعديل", "Edit")}
                              </Button>
                            )}
                            {canManage && !account.isSystem && (
                              <input
                                aria-label={p(
                                  `تشغيل ${account.nameAr}`,
                                  `Switch ${accountText(account, false)}`,
                                )}
                                checked={account.isActive}
                                className="kit-switch"
                                disabled={busy !== null}
                                onChange={(event) =>
                                  void turn(account, event.target.checked)
                                }
                                role="switch"
                                type="checkbox"
                              />
                            )}
                          </div>
                        </li>
                      ))}
                  </ul>
                </Panel>
              ))}
              {editing && (
                <AccountForm
                  account={editing === "new" ? null : editing}
                  accounts={accounts}
                  isArabic={isArabic}
                  onClose={() => setEditing(null)}
                  onSaved={() => {
                    setEditing(null);
                    notify(p("حُفظ الحساب.", "Account saved."), {
                      tone: "success",
                    });
                    onChanged();
                    void read.reload();
                  }}
                />
              )}
            </div>
          );
        }}
      </Answer>
    </div>
  );
}
