import { useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  fieldShown,
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { askConfirm, askText } from "../../shared/ui/ConfirmDialog";
import { Button, SelectField, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import Modal from "../../shared/ui/Modal";
import { EmptyState } from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { notify } from "../../shared/ui/Toast";
import { newIdempotencyKey, query } from "../hr/hrShared";
import { money, say } from "../targets/targetsShared";
import {
  AccountButton,
  Amount,
  Answer,
  type OpenLedger,
} from "./AccountingParts";
import JournalForm from "./JournalForm";
import {
  JOURNAL_STATUS,
  JOURNAL_STATUSES,
  accountingError,
  dayText,
  isZero,
  personText,
  type AccountingOptions,
  type Journal,
  type JournalKind,
  type JournalPage,
  type JournalStatus,
} from "./accountingShared";
import { useAccounting } from "./useAccounting";

// ACC-02: the entries people write. Whoever approves them decides here, in the approvals center or from the bell; nobody
// decides their own, and a posted one is taken back by the opposite entry.
export type JournalFilters = { q: string; status: JournalStatus | "" };
type Props = {
  branchId?: string;
  options: AccountingOptions | null;
  layout: ScreenLayout;
  isArabic: boolean;
  /** What another part of the page asked to see here. */
  initial: JournalFilters;
  /** Something was posted or taken back: the forms' facts are read again. */
  onChanged: () => void;
  onOpenEntry: (id: string) => void;
  onOpenLedger: OpenLedger;
};
type Step = "approve" | "reject" | "withdraw" | "reverse";
const NO_FILTERS: JournalFilters = { q: "", status: "" };
const PAGE_SIZE = 25;

export default function JournalsTab({
  branchId,
  options,
  layout,
  isArabic,
  initial,
  onChanged,
  onOpenEntry,
  onOpenLedger,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [draft, setDraft] = useState(initial);
  const [filters, setFilters] = useState(initial);
  const [page, setPage] = useState(1);
  const [writing, setWriting] = useState<JournalKind | null>(null);
  const [shown, setShown] = useState<Journal | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const keys = useRef(new Map<string, string>());
  const read = useAccounting<JournalPage>({
    group: `journals:${branchId ?? "all"}`,
    path: `/accounting/journals${query({
      branchId,
      q: filters.q.trim(),
      status: filters.status,
      page: String(page),
      pageSize: String(PAGE_SIZE),
    })}`,
    isArabic,
    fallback: p(
      "تعذر تحميل القيود اليدوية.",
      "Could not load the manual journals.",
    ),
    paused: writing !== null || busyId !== null,
  });

  function apply(next: JournalFilters) {
    setDraft(next);
    setFilters(next);
    setPage(1);
  }

  async function act(journal: Journal, step: Step) {
    const name = `${journal.journalNo} · ${money(journal.total, journal.currency, isArabic)}`;
    let body: Record<string, string> = {};
    if (step === "approve") {
      const yes = await askConfirm({
        title: p(`ترحيل ${name}؟`, `Post ${name}?`),
        message: p(
          `يدخل القيد في الحسابات بتاريخ ${dayText(journal.entryDate, true)}.`,
          `It enters the accounts dated ${dayText(journal.entryDate, false)}.`,
        ),
        confirmLabel: p("موافقة وترحيل", "Approve and post"),
      });
      if (!yes) return;
    } else if (step === "withdraw") {
      const yes = await askConfirm({
        title: p(`سحب ${name}؟`, `Withdraw ${name}?`),
        confirmLabel: p("سحب القيد", "Withdraw"),
        tone: "danger",
      });
      if (!yes) return;
    } else {
      const reject = step === "reject";
      const text = await askText({
        title: reject
          ? p(`رفض ${name}؟`, `Reject ${name}?`)
          : p(`إلغاء ${name}؟`, `Reverse ${name}?`),
        ...(reject
          ? {}
          : {
              message: p(
                "يُرحَّل قيد عكسي بالمبالغ نفسها، ويبقى الاثنان في السجل.",
                "An opposite entry of the same amounts is posted, and both stay in the record.",
              ),
            }),
        label: p("السبب", "Reason"),
        required: true,
        maxLength: 500,
        tone: "danger",
        confirmLabel: reject ? p("رفض", "Reject") : p("إلغاء القيد", "Reverse"),
      });
      if (text === null) return;
      if (text.trim().length < 3) {
        notify(
          p(
            "اكتب السبب في ثلاثة أحرف على الأقل.",
            "Write a reason of at least three letters.",
          ),
          { tone: "error" },
        );
        return;
      }
      body = reject ? { note: text.trim() } : { reason: text.trim() };
    }

    const scope = `${step}:${journal.id}:${JSON.stringify(body)}`;
    const key = keys.current.get(scope) ?? newIdempotencyKey();
    keys.current.set(scope, key);
    setBusyId(journal.id);
    try {
      await apiRequest<Journal>(
        `/accounting/journals/${encodeURIComponent(journal.id)}/${step}`,
        {
          method: "POST",
          body,
          ...(step === "approve" || step === "reverse"
            ? { headers: { "Idempotency-Key": key } }
            : {}),
        },
      );
      const done: Record<Step, string> = {
        approve: p("رُحِّل القيد إلى الحسابات.", "Journal posted."),
        reject: p("رُفض القيد.", "Journal rejected."),
        withdraw: p("سُحب القيد.", "Journal withdrawn."),
        reverse: p("أُلغي القيد بقيد عكسي.", "Journal reversed."),
      };
      notify(done[step], { tone: "success" });
      setShown(null);
      onChanged();
    } catch (reason) {
      notify(
        accountingError(
          reason,
          isArabic,
          p("تعذر تنفيذ العملية.", "Could not do that."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusyId(null);
      await read.reload();
    }
  }

  const steps = (row: Journal) => {
    const busy = busyId === row.id;
    return (
      <>
        {row.actions.approve && (
          <Button
            loading={busy}
            onClick={() => void act(row, "approve")}
            size="sm"
          >
            {p("موافقة", "Approve")}
          </Button>
        )}
        {row.actions.reject && (
          <Button
            disabled={busy}
            onClick={() => void act(row, "reject")}
            size="sm"
            variant="secondary"
          >
            {p("رفض", "Reject")}
          </Button>
        )}
        {row.actions.withdraw && (
          <Button
            disabled={busy}
            onClick={() => void act(row, "withdraw")}
            size="sm"
            variant="tertiary"
          >
            {p("سحب القيد", "Withdraw")}
          </Button>
        )}
      </>
    );
  };

  const badge = (row: Journal) => (
    <StatusBadge status={row.status} tone={JOURNAL_STATUS[row.status].tone}>
      {say(JOURNAL_STATUS[row.status], isArabic)}
    </StatusBadge>
  );

  const columns: DataTableColumn<Journal>[] = [
    {
      key: "journal",
      header: p("القيد", "Journal"),
      cell: (row) => (
        <div className="min-w-0 space-y-0.5">
          <p className="font-bold text-slate-900">{row.memo}</p>
          <p className="text-xs text-slate-500">
            <span className="tabular-nums" dir="ltr">
              {row.journalNo}
            </span>
            {row.kind === "OPENING" &&
              ` · ${p("أرصدة افتتاحية", "Opening balances")}`}
            {!branchId && ` · ${row.branchName}`}
          </p>
        </div>
      ),
    },
    {
      key: "amount",
      header: p("المبلغ", "Amount"),
      align: "end",
      cell: (row) => (
        <Amount
          className="font-bold"
          currency={row.currency}
          isArabic={isArabic}
          value={row.total}
        />
      ),
    },
    {
      key: "date",
      header: p("التاريخ", "Date"),
      cell: (row) => (
        <span className="tabular-nums">{dayText(row.entryDate, isArabic)}</span>
      ),
    },
    {
      key: "by",
      header: p("كتبه", "Written by"),
      cell: (row) => personText(row.requestedBy, isArabic),
    },
    { key: "status", header: p("الحالة", "Status"), cell: badge },
    {
      key: "actions",
      header: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-2">
          {steps(row)}
          <Button onClick={() => setShown(row)} size="sm" variant="secondary">
            {p("التفاصيل", "Details")}
          </Button>
        </div>
      ),
    },
  ];

  const canWrite = options?.can.createJournal ?? false;
  const canOpen =
    canWrite &&
    options !== null &&
    !options.hasOpeningBalances &&
    isShown(layout, "buttons", "openingBalances");

  return (
    <div className="space-y-4">
      {(canWrite || canOpen) && (
        <div className="flex flex-wrap justify-end gap-2">
          {canOpen && (
            <Button onClick={() => setWriting("OPENING")} variant="secondary">
              {p("الأرصدة الافتتاحية", "Opening balances")}
            </Button>
          )}
          <Button onClick={() => setWriting("GENERAL")}>
            {p("قيد يدوي جديد", "New journal")}
          </Button>
        </div>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          apply(draft);
        }}
      >
        <FilterBar
          activeCount={
            Object.values(filters).filter((value) => value.trim() !== "").length
          }
          label={p("تصفية القيود اليدوية", "Filter manual journals")}
          onReset={() => apply(NO_FILTERS)}
          resetLabel={p("مسح التصفية", "Clear filters")}
        >
          <SearchField
            clearLabel={p("مسح البحث", "Clear search")}
            label={p("ابحث بالرقم أو البيان", "Search by number or note")}
            onChange={(q) => setDraft((d) => ({ ...d, q }))}
            value={draft.q}
          />
          <SelectField
            label={p("الحالة", "Status")}
            onChange={(event) =>
              setDraft((d) => ({
                ...d,
                status: event.target.value as JournalStatus | "",
              }))
            }
            value={draft.status}
          >
            <option value="">{p("كل الحالات", "Every status")}</option>
            {JOURNAL_STATUSES.map((status) => (
              <option key={status} value={status}>
                {say(JOURNAL_STATUS[status], isArabic)}
              </option>
            ))}
          </SelectField>
          <Button type="submit" variant="secondary">
            {p("تطبيق", "Apply")}
          </Button>
        </FilterBar>
      </form>
      <Answer isArabic={isArabic} read={read}>
        {(data) => (
          <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
            <DataTable
              columns={columns}
              empty={
                <EmptyState
                  action={
                    canWrite && (
                      <Button onClick={() => setWriting("GENERAL")}>
                        {p("قيد يدوي جديد", "New journal")}
                      </Button>
                    )
                  }
                  description={p(
                    "البيع والدفع والمصروفات والرواتب تُسجَّل وحدها. القيد اليدوي لما عداها، مثل إيداع رأس مال أو سداد قرض.",
                    "Sales, payments, expenses and salaries record themselves. A manual journal is for the rest, such as capital paid in or a loan paid back.",
                  )}
                  icon={<AppIcon name="accounting" variant="tile" />}
                  title={p("لا قيود يدوية هنا", "No manual journals here")}
                />
              }
              isArabic={isArabic}
              label={p("القيود اليدوية", "Manual journals")}
              loading={read.loading}
              pagination={{
                page: data.page,
                pages: Math.max(1, Math.ceil(data.total / data.pageSize)),
                total: data.total,
                onPage: setPage,
              }}
              rowKey={(row) => row.id}
              rows={data.items}
            />
          </div>
        )}
      </Answer>

      {writing && options && (
        <JournalForm
          isArabic={isArabic}
          kind={writing}
          layout={layout}
          onClose={() => setWriting(null)}
          onSaved={(journal) => {
            setWriting(null);
            notify(
              journal.status === "POSTED"
                ? p("رُحِّل القيد إلى الحسابات.", "Journal posted.")
                : p(
                    "حُفظ القيد وينتظر الموافقة.",
                    "Journal saved. It waits for approval.",
                  ),
              { tone: "success" },
            );
            onChanged();
            void read.reload();
          }}
          options={options}
        />
      )}
      {shown && (
        <Modal
          asksBeforeLosing={false}
          closeLabel={p("إغلاق", "Close")}
          onClose={() => setShown(null)}
          title={shown.memo}
          wide
        >
          <div className="space-y-5">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              {[
                {
                  label: p("رقم القيد", "Journal number"),
                  value: <bdi dir="ltr">{shown.journalNo}</bdi>,
                },
                { label: p("الحالة", "Status"), value: badge(shown) },
                {
                  label: p("التاريخ", "Date"),
                  value: dayText(shown.entryDate, isArabic),
                },
                {
                  label: p("كتبه", "Written by"),
                  value: personText(shown.requestedBy, isArabic),
                },
                ...(shown.decidedBy && shown.status !== "CANCELLED"
                  ? [
                      {
                        label: p("القرار", "Decided by"),
                        value: personText(shown.decidedBy, isArabic),
                      },
                    ]
                  : []),
                ...(shown.decisionNote
                  ? [
                      {
                        label: p("ملاحظة القرار", "Decision note"),
                        value: shown.decisionNote,
                      },
                    ]
                  : []),
                ...(shown.reversalReason
                  ? [
                      {
                        label: p("سبب الإلغاء", "Why it was reversed"),
                        value: shown.reversalReason,
                      },
                    ]
                  : []),
              ].map((fact) => (
                <div key={fact.label}>
                  <dt className="text-xs text-slate-500">{fact.label}</dt>
                  <dd className="font-bold">{fact.value}</dd>
                </div>
              ))}
            </dl>
            <DataTable
              columns={[
                {
                  key: "account",
                  header: p("الحساب", "Account"),
                  cell: (line) => (
                    <div>
                      <AccountButton
                        account={line}
                        isArabic={isArabic}
                        onOpen={() => {
                          setShown(null);
                          onOpenLedger(line.code);
                        }}
                      />
                      {line.description &&
                        fieldShown(layout, "lineDescription") && (
                          <p className="text-xs text-slate-500">
                            {line.description}
                          </p>
                        )}
                    </div>
                  ),
                },
                {
                  key: "debit",
                  header: p("مدين", "Debit"),
                  align: "end",
                  cell: (line) =>
                    isZero(line.debit) ? (
                      "—"
                    ) : (
                      <Amount
                        currency={shown.currency}
                        isArabic={isArabic}
                        value={line.debit}
                      />
                    ),
                },
                {
                  key: "credit",
                  header: p("دائن", "Credit"),
                  align: "end",
                  cell: (line) =>
                    isZero(line.credit) ? (
                      "—"
                    ) : (
                      <Amount
                        currency={shown.currency}
                        isArabic={isArabic}
                        value={line.credit}
                      />
                    ),
                },
              ]}
              isArabic={isArabic}
              label={p("أسطر القيد", "The journal's lines")}
              pageSize={0}
              rowKey={(line) => String(shown.lines.indexOf(line))}
              rows={shown.lines}
            />
            <div className="flex flex-wrap gap-2">
              {steps(shown)}
              {shown.entryId && (
                <Button
                  onClick={() => {
                    const id = shown.entryId;
                    setShown(null);
                    if (id) onOpenEntry(id);
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {p("القيد في الحسابات", "Its entry in the accounts")}
                </Button>
              )}
              {shown.actions.reverse && (
                <Button
                  disabled={busyId === shown.id}
                  onClick={() => void act(shown, "reverse")}
                  size="sm"
                  variant="danger"
                >
                  {p("إلغاء القيد", "Reverse")}
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
