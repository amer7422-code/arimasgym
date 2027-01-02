import { useState } from "react";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
} from "../../shared/ui/Primitives";
import { Monogram } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { momentText } from "../followUp/followUpShared";
import { useLoaded } from "../followUp/useLoaded";
import { query } from "../hr/hrShared";
import HandoverForm from "./HandoverForm";
import {
  countText,
  movedText,
  nameOf,
  salesTeamError,
  type HandoverHolder,
  type HandoverOptions,
  type HandoverPage,
  type HandoverRow,
  type SalesPerson,
} from "./salesTeamShared";

// SALES-TEAM-01: who has customers at the branch, whoever no longer sells here first, and what was handed over before.

type Props = { isArabic: boolean; branchId: string };
const PAGE_SIZE = 20;

export default function HandoverTab({ isArabic, branchId }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [page, setPage] = useState(1);
  const [holder, setHolder] = useState<HandoverHolder | null>(null);
  const options = useLoaded<HandoverOptions>(
    `/sales-team/handover${query({ branchId })}`,
    isArabic,
    p("تعذر تحميل البائعين وعملائهم.", "Could not load who has customers."),
    salesTeamError,
  );
  const before = useLoaded<HandoverPage>(
    `/sales-team/handovers${query({ branchId, page: String(page), pageSize: String(PAGE_SIZE) })}`,
    isArabic,
    p("تعذر تحميل ما نُقل سابقاً.", "Could not load what was handed over."),
    salesTeamError,
  );
  const failed = options.error ?? before.error;

  const personCell = (person: SalesPerson) => (
    <span className="person-name font-bold">
      <Monogram id={person.id} name={nameOf(person, isArabic)} />
      {nameOf(person, isArabic)}
    </span>
  );
  const number = (
    key: "members" | "subscriptions" | "openLeads" | "openFollowUps",
    header: string,
  ): DataTableColumn<HandoverHolder> => ({
    key,
    header,
    cell: (row) => (
      <span className="tabular-nums">{countText(row[key], isArabic)}</span>
    ),
    sortValue: (row) => row[key],
  });
  const holders: DataTableColumn<HandoverHolder>[] = [
    {
      key: "person",
      header: p("الموظف", "Staff member"),
      cell: (row) => (
        <span className="grid justify-items-start gap-1">
          {personCell(row.person)}
          {!row.sells && (
            <StatusBadge status="WAITING" tone="warning">
              {p("بلا صلاحية بيع هنا الآن", "No longer sells here")}
            </StatusBadge>
          )}
        </span>
      ),
      sortValue: (row) => row.person.name,
    },
    number("members", p("الأعضاء", "Members")),
    number("subscriptions", p("الاشتراكات", "Subscriptions")),
    number("openLeads", p("عملاء محتملون مفتوحون", "Open leads")),
    number("openFollowUps", p("متابعات مفتوحة", "Open follow-ups")),
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => (
        <Button onClick={() => setHolder(row)} size="sm" variant="secondary">
          {p("نقل العملاء", "Hand over")}
          <span className="sr-only">{nameOf(row.person, isArabic)}</span>
        </Button>
      ),
    },
  ];
  const moved: DataTableColumn<HandoverRow>[] = [
    {
      key: "at",
      header: p("الوقت", "When"),
      cell: (row) => momentText(row.at, isArabic),
    },
    {
      key: "from",
      header: p("من", "From"),
      cell: (row) => personCell(row.from),
    },
    { key: "to", header: p("إلى", "To"), cell: (row) => personCell(row.to) },
    {
      key: "moved",
      header: p("ما نُقل", "What moved"),
      cell: (row) => movedText(row, isArabic),
    },
    {
      key: "reason",
      header: p("السبب", "Reason"),
      cell: (row) => (
        <span className="whitespace-pre-line text-slate-600" dir="auto">
          {row.reason}
        </span>
      ),
      className: "max-w-sm",
    },
    {
      key: "by",
      header: p("بواسطة", "By"),
      cell: (row) => nameOf(row.by, isArabic),
    },
  ];

  return (
    <div className="space-y-6">
      {failed && (
        <InlineAlert
          action={
            <Button
              onClick={() => {
                void options.reload();
                void before.reload();
              }}
              size="sm"
              variant="secondary"
            >
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={failed}
        />
      )}
      {!options.data && !options.error && (
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
      )}
      {options.data && (
        <section>
          <h2 className="mb-3 text-lg font-black">
            {p("من لديه عملاء", "Who has customers")}
          </h2>
          <DataTable
            columns={holders}
            empty={
              <EmptyState
                description={p(
                  "يظهر هنا من باع اشتراكاً، أو أُعطي عملاء محتملين أو متابعات.",
                  "Whoever sold a subscription, or was given leads or follow-ups, shows here.",
                )}
                icon={<AppIcon name="salesTeam" variant="tile" />}
                title={p("لا عملاء مع أحد بعد", "Nobody has customers yet")}
              />
            }
            isArabic={isArabic}
            label={p("البائعون وعملاؤهم", "Sellers and their customers")}
            rowKey={(row) => row.person.id}
            rows={options.data.holders}
          />
        </section>
      )}
      {before.data && before.data.total > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-black">
            {p("ما نُقل سابقاً", "Handed over before")}
          </h2>
          <DataTable
            columns={moved}
            isArabic={isArabic}
            label={p("عمليات النقل السابقة", "Earlier handovers")}
            pagination={{
              page: before.data.page,
              pages: Math.max(
                1,
                Math.ceil(before.data.total / before.data.pageSize),
              ),
              total: before.data.total,
              onPage: setPage,
            }}
            rowKey={(row) => row.id}
            rows={before.data.items}
          />
        </section>
      )}
      {holder && options.data && (
        <HandoverForm
          branchId={branchId}
          holder={holder}
          isArabic={isArabic}
          onClose={() => setHolder(null)}
          onDone={() => {
            setHolder(null);
            setPage(1);
            notify(p("نُقل العملاء.", "Customers handed over."), {
              tone: "success",
            });
            void options.reload();
            void before.reload();
          }}
          receivers={options.data.receivers}
        />
      )}
    </div>
  );
}
