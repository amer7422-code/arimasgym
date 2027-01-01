import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import {
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { askConfirm, askText } from "../../shared/ui/ConfirmDialog";
import { Button, SelectField, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, InlineAlert, Panel } from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { Monogram } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import { money, monthText } from "../targets/targetsShared";
import AllowanceFormModal from "./AllowanceFormModal";
import {
  ALLOWANCE_WORDS,
  monthsText,
  payExtraError,
  type Allowance,
  type AllowanceState,
  type Allowances,
} from "./payExtrasShared";
import StopAllowanceModal from "./StopAllowanceModal";

// PAY-EXTRAS-01: the branch's fixed monthly allowances, for whoever writes or approves them. One person writes an
// allowance and another approves it; payroll then puts it on every payslip until its last month.

type Props = {
  isArabic: boolean;
  branchId: string;
  layout: ScreenLayout;
  /** The branch's rules. */
  onOpenRules?: () => void;
  onChanged: () => void;
};

const STATES = Object.keys(ALLOWANCE_WORDS) as AllowanceState[];

export default function AllowancesTab({
  isArabic,
  branchId,
  layout,
  onOpenRules,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [data, setData] = useState<Allowances | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [state, setState] = useState<AllowanceState | "">("");
  const [writing, setWriting] = useState(false);
  const [stopping, setStopping] = useState<Allowance | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const version = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      const mine = quiet ? version.current : ++version.current;
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      try {
        const answer = await apiRequest<Allowances>(
          `/allowances${query({ branchId })}`,
        );
        if (mine !== version.current) return;
        setData(answer);
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine === version.current)
          setError(
            payExtraError(
              reason,
              isArabic,
              isArabic
                ? "تعذر تحميل البدلات."
                : "Could not load the allowances.",
            ),
          );
      } finally {
        if (!quiet && mine === version.current) setLoading(false);
      }
    },
    [branchId, isArabic],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(() => load(true), {
    enabled: !loading && !writing && stopping === null && busy === null,
  });

  async function changed(done: string) {
    notify(done, { tone: "success" });
    onChanged();
    await load();
  }

  async function act(
    allowance: Allowance,
    step: "approve" | "reject" | "withdraw",
  ) {
    const named = p(
      `${allowance.name} لـ ${allowance.employee.name}`,
      `${allowance.name} for ${allowance.employee.name}`,
    );
    let body: Record<string, string> = {};
    if (step === "reject") {
      const note = await askText({
        title: p(`رفض ${named}؟`, `Reject ${named}?`),
        label: p("السبب", "Reason"),
        required: true,
        maxLength: 500,
        tone: "danger",
        confirmLabel: p("رفض", "Reject"),
      });
      if (note === null) return;
      if (note.trim().length < 3) {
        notify(
          p(
            "اكتب السبب في ثلاثة أحرف على الأقل.",
            "Write a reason of at least three letters.",
          ),
          { tone: "error" },
        );
        return;
      }
      body = { note: note.trim() };
    } else {
      const approves = step === "approve";
      const yes = await askConfirm({
        title: approves
          ? p(`الموافقة على ${named}؟`, `Approve ${named}?`)
          : p(`سحب ${named}؟`, `Withdraw ${named}?`),
        ...(approves
          ? {
              message: p(
                `${money(allowance.amount, allowance.currency, true)} كل شهر، ${monthsText(allowance, true)}. يدخل كشف الراتب بنفسه.`,
                `${money(allowance.amount, allowance.currency, false)} each month. ${monthsText(allowance, false)}. It joins the payslip by itself.`,
              ),
            }
          : { tone: "danger" as const }),
        confirmLabel: approves
          ? p("موافقة", "Approve")
          : p("سحب البدل", "Withdraw"),
      });
      if (!yes) return;
    }
    setBusy(allowance.id);
    try {
      await apiRequest<Allowance>(
        `/allowances/${encodeURIComponent(allowance.id)}/${step}`,
        { method: "POST", body },
      );
      const done = {
        approve: p("تمت الموافقة على البدل.", "Allowance approved."),
        reject: p("رُفض البدل.", "Allowance rejected."),
        withdraw: p("سُحب البدل.", "Allowance withdrawn."),
      };
      await changed(done[step]);
    } catch (reason) {
      notify(
        payExtraError(
          reason,
          isArabic,
          p("تعذر تنفيذ العملية.", "Could not do that."),
        ),
        { tone: "error" },
      );
      await load();
    } finally {
      setBusy(null);
    }
  }

  const unknown = p("غير معروف", "Unknown");
  const columns: DataTableColumn<Allowance>[] = [
    {
      key: "employee",
      header: p("الموظف", "Employee"),
      cell: (row) => (
        <div className="min-w-0 space-y-1">
          <span className="person-name font-bold">
            <Monogram id={row.employee.id} name={row.employee.name} />
            {row.employee.name}
          </span>
          {row.decisionNote && (
            <p
              className={`text-xs ${row.state === "REJECTED" ? "text-rose-700" : "text-slate-500"}`}
            >
              {row.decisionNote}
            </p>
          )}
        </div>
      ),
      sortValue: (row) => row.employee.name,
    },
    {
      key: "name",
      header: p("البدل", "Allowance"),
      cell: (row) => (
        <div className="space-y-1">
          <p className="font-bold">{row.name}</p>
          <p className="text-xs text-slate-500">{monthsText(row, isArabic)}</p>
        </div>
      ),
      sortValue: (row) => row.name,
    },
    {
      key: "amount",
      header: p("كل شهر", "Each month"),
      cell: (row) => (
        <span className="whitespace-nowrap font-bold tabular-nums">
          {money(row.amount, row.currency, isArabic)}
        </span>
      ),
      sortValue: (row) => Number(row.amount),
    },
    {
      key: "state",
      header: p("الحالة", "Status"),
      cell: (row) => {
        const words = ALLOWANCE_WORDS[row.state];
        return (
          <div className="space-y-1">
            <StatusBadge status={words.symbol} tone={words.tone}>
              {words[isArabic ? "ar" : "en"]}
            </StatusBadge>
            {isShown(layout, "columns", "decided") && (
              <ul className="space-y-1 text-xs text-slate-500">
                <li>
                  {p("كتبه ", "Written by ")}
                  {row.requestedBy.name ?? unknown}
                </li>
                {row.decidedBy && row.status !== "PENDING" && (
                  <li>
                    {row.status === "CANCELLED" && !row.stoppedBy
                      ? p("سحبه ", "Withdrawn by ")
                      : p("القرار من ", "Decided by ")}
                    {row.decidedBy.name ?? unknown}
                  </li>
                )}
                {row.stoppedBy && (
                  <li>
                    {p("أوقفه ", "Stopped by ")}
                    {row.stoppedBy.name ?? unknown}
                  </li>
                )}
              </ul>
            )}
          </div>
        );
      },
    },
    {
      key: "actions",
      header: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => {
        const running = busy === row.id;
        return (
          <div className="flex flex-wrap justify-end gap-2">
            {row.actions.approve && (
              <Button
                loading={running}
                onClick={() => void act(row, "approve")}
                size="sm"
              >
                {p("موافقة", "Approve")}
              </Button>
            )}
            {row.actions.reject && !row.actions.withdraw && (
              <Button
                disabled={running}
                onClick={() => void act(row, "reject")}
                size="sm"
                variant="secondary"
              >
                {p("رفض", "Reject")}
              </Button>
            )}
            {row.actions.withdraw && (
              <Button
                disabled={running}
                onClick={() => void act(row, "withdraw")}
                size="sm"
                variant="tertiary"
              >
                {p("سحب", "Withdraw")}
              </Button>
            )}
            {row.actions.stop && (
              <Button
                disabled={running}
                onClick={() => setStopping(row)}
                size="sm"
                variant="tertiary"
              >
                {p("إيقاف", "Stop")}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const words = q.trim().toLowerCase();
  const rows = (data?.items ?? []).filter(
    (row) =>
      (state === "" || row.state === state) &&
      (words === "" ||
        row.employee.name.toLowerCase().includes(words) ||
        row.name.toLowerCase().includes(words)),
  );
  const filters = (words ? 1 : 0) + (state ? 1 : 0);
  const clear = () => {
    setQ("");
    setState("");
  };
  const write = data?.enabled &&
    auth.hasPermission("allowance.record") &&
    isShown(layout, "buttons", "record") && (
      <Button onClick={() => setWriting(true)}>
        {p("بدل جديد", "New allowance")}
      </Button>
    );

  return (
    <div className="space-y-5">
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
      {data && !data.enabled && (
        <EmptyState
          action={
            onOpenRules && (
              <Button onClick={onOpenRules} variant="secondary">
                {p("فتح الإعدادات", "Open settings")}
              </Button>
            )
          }
          description={p(
            "لا يدخل بدل كشف الراتب حتى تُشغَّل. يمكن إضافة بدل شهر واحد من كشف الراتب نفسه.",
            "No allowance joins a payslip until they are switched on. One for a single month can be added on the payslip itself.",
          )}
          icon={<AppIcon name="payExtras" variant="tile" />}
          title={p(
            "البدلات الثابتة متوقفة في هذا الفرع",
            "Fixed allowances are off at this branch",
          )}
        />
      )}
      {data && isShown(layout, "columns", "figures") && (
        <Panel>
          <dl className="flex flex-wrap gap-x-10 gap-y-4">
            <div>
              <dt className="text-sm text-slate-500">
                {p(
                  `بدلات ${monthText(data.month, true)}`,
                  `Allowances of ${monthText(data.month, false)}`,
                )}
              </dt>
              <dd className="text-xl font-black tabular-nums">
                {money(data.monthTotal, data.currency, isArabic)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-slate-500">
                {p("تنتظر الموافقة", "Waiting for approval")}
              </dt>
              <dd className="text-xl font-black tabular-nums">
                {data.waiting}
              </dd>
            </div>
          </dl>
        </Panel>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <FilterBar
          activeCount={filters}
          label={p("تصفية البدلات", "Filter the allowances")}
          onReset={clear}
          resetLabel={p("مسح التصفية", "Clear filters")}
        >
          <SearchField
            clearLabel={p("مسح البحث", "Clear search")}
            label={p("ابحث باسم الموظف أو البدل", "Search by employee or name")}
            onChange={setQ}
            value={q}
          />
          <SelectField
            label={p("الحالة", "Status")}
            onChange={(event) =>
              setState(event.target.value as AllowanceState | "")
            }
            value={state}
          >
            <option value="">{p("كل الحالات", "Every status")}</option>
            {STATES.map((one) => (
              <option key={one} value={one}>
                {ALLOWANCE_WORDS[one][isArabic ? "ar" : "en"]}
              </option>
            ))}
          </SelectField>
        </FilterBar>
        {write}
      </div>
      {/* After a failed load the message above says it all: nothing is known to be missing. */}
      {(data || loading) && (
        <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
          <DataTable
            columns={columns}
            empty={
              <EmptyState
                action={filters === 0 ? write || undefined : undefined}
                description={
                  filters > 0
                    ? p(
                        "غيّر التصفية أو امسحها.",
                        "Change the filters or clear them.",
                      )
                    : p(
                        "البدل الثابت مبلغ شهري باسم، مثل المواصلات أو السكن، يدخل كشف الراتب بنفسه.",
                        "A fixed allowance is a named monthly amount, such as transport or housing, that joins the payslip by itself.",
                      )
                }
                icon={<AppIcon name="payExtras" variant="tile" />}
                title={p("لا توجد بدلات", "No allowances")}
              />
            }
            isArabic={isArabic}
            label={p("البدلات الثابتة", "Fixed allowances")}
            loading={loading}
            rowKey={(row) => row.id}
            rows={rows}
          />
        </div>
      )}

      {writing && data && (
        <AllowanceFormModal
          branchId={branchId}
          currency={data.currency}
          isArabic={isArabic}
          month={data.month}
          onClose={() => setWriting(false)}
          onSaved={() => {
            setWriting(false);
            void changed(
              p("أُرسل البدل للموافقة.", "The allowance was sent for approval."),
            );
          }}
        />
      )}
      {stopping && data && (
        <StopAllowanceModal
          allowance={stopping}
          isArabic={isArabic}
          month={data.month}
          onClose={() => setStopping(null)}
          onSaved={() => {
            setStopping(null);
            void changed(p("تحدد آخر شهر للبدل.", "The last month is set."));
          }}
        />
      )}
    </div>
  );
}
