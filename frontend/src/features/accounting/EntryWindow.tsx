import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../shared/ui/Controls";
import { DataTable } from "../../shared/ui/DataTable";
import Modal from "../../shared/ui/Modal";
import { momentText } from "../people/peopleShared";
import {
  AccountButton,
  Amount,
  Answer,
  type OpenLedger,
} from "./AccountingParts";
import {
  entryRoute,
  isZero,
  personText,
  sourceText,
  type EntryDetail,
  type EntryLink,
} from "./accountingShared";
import { documentNo, memoText } from "./entryNotes";
import { useAccounting } from "./useAccounting";

// ACC-02: one entry in full: its lines, who recorded it, the document it came from, and the entry that took it back.
type Props = {
  entryId: string;
  isArabic: boolean;
  onClose: () => void;
  onOpenEntry: (id: string) => void;
  onOpenLedger: OpenLedger;
  /** The document is on another tab of this page. */
  onOpenTab: (kind: "journals" | "income", search: string) => void;
};

/** Whoever may open the document's own page. */
const PAGE_PERMISSIONS: Record<EntryLink["kind"], readonly string[]> = {
  member: ["member.read"],
  expenses: ["expense.read"],
  payroll: ["hr.payroll.read"],
  advances: ["advance.read"],
  cash: ["cash.session", "payment.collect"],
  invoices: ["invoice.read"],
  journals: ["accounting.read"],
  income: ["accounting.read"],
  assets: ["asset.read"],
  bank: ["bank.read"],
};

export default function EntryWindow({
  entryId,
  isArabic,
  onClose,
  onOpenEntry,
  onOpenLedger,
  onOpenTab,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const read = useAccounting<EntryDetail>({
    group: `entry:${entryId}`,
    path: `/accounting/entries/${encodeURIComponent(entryId)}`,
    isArabic,
    fallback: p("تعذر تحميل القيد.", "Could not load the entry."),
  });

  const linkWords: Record<EntryLink["kind"], string> = {
    member: p("فتح ملف العضو", "Open the member"),
    expenses: p("فتح المصروفات", "Open the expenses"),
    payroll: p("فتح الرواتب", "Open payroll"),
    advances: p("فتح السلف", "Open the advances"),
    cash: p("فتح الصندوق", "Open the cash page"),
    invoices: p("فتح الفواتير", "Open the invoices"),
    journals: p("فتح القيد اليدوي", "Open the journal"),
    income: p("فتح الإيراد", "Open the income"),
    assets: p("فتح الأصول", "Open the assets"),
    bank: p("فتح مطابقة البنك", "Open bank matching"),
  };

  function open(link: EntryLink, entry: EntryDetail) {
    const route = entryRoute(link);
    if (route) window.location.hash = route;
    else if (link.kind === "journals" || link.kind === "income")
      onOpenTab(link.kind, documentNo(entry.memo) ?? "");
  }

  return (
    <Modal
      asksBeforeLosing={false}
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={
        read.data
          ? sourceText(read.data.sourceType, isArabic)
          : p("القيد", "Entry")
      }
      wide
    >
      <Answer isArabic={isArabic} read={read}>
        {(entry) => {
          const link = entry.link;
          const canOpenLink =
            link &&
            PAGE_PERMISSIONS[link.kind].some((permission) =>
              auth.hasPermission(permission),
            );
          const facts = [
            {
              label: p("التاريخ", "Date"),
              value: momentText(entry.postedAt, isArabic),
            },
            { label: p("الفرع", "Branch"), value: entry.branchName },
            {
              label: p("سجّله", "Recorded by"),
              value: entry.createdBy
                ? personText(entry.createdBy, isArabic)
                : p("التطبيق", "The app"),
            },
            ...(memoText(entry.memo, isArabic)
              ? [
                  {
                    label: p("البيان", "Note"),
                    value: <bdi>{memoText(entry.memo, isArabic)}</bdi>,
                  },
                ]
              : []),
          ];
          return (
            <div className="space-y-5">
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                {facts.map((fact) => (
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
                          onOpen={() => onOpenLedger(line.code)}
                        />
                        {line.member?.name && (
                          <p className="text-xs text-slate-500">
                            {line.member.name}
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
                          currency={entry.currency}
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
                          currency={entry.currency}
                          isArabic={isArabic}
                          value={line.credit}
                        />
                      ),
                  },
                ]}
                isArabic={isArabic}
                label={p("أسطر القيد", "The entry's lines")}
                pageSize={0}
                rowKey={(line) => line.id}
                rows={entry.lines}
              />
              <div className="flex flex-wrap gap-2">
                {link && canOpenLink && (
                  <Button onClick={() => open(link, entry)} variant="secondary">
                    {linkWords[link.kind]}
                  </Button>
                )}
                {entry.reversedById && (
                  <Button
                    onClick={() => onOpenEntry(entry.reversedById ?? "")}
                    variant="secondary"
                  >
                    {p("القيد الذي ألغاه", "The entry that took it back")}
                  </Button>
                )}
                {entry.reversalOfId && (
                  <Button
                    onClick={() => onOpenEntry(entry.reversalOfId ?? "")}
                    variant="secondary"
                  >
                    {p("القيد الذي أُلغي", "The entry it takes back")}
                  </Button>
                )}
              </div>
            </div>
          );
        }}
      </Answer>
    </Modal>
  );
}
