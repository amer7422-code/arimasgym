import { useState } from "react";
import {
  fieldShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button, SelectField, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
} from "../../shared/ui/Primitives";
import {
  ContactChannelMark,
  Monogram,
  ProgressRing,
} from "../../shared/ui/Shapes";
import { PhoneCall } from "../../shared/ui/solidGlyphs";
import { query } from "../hr/hrShared";
import PeriodFields, { isWhole, thisMonth } from "./PeriodFields";
import {
  AUDIENCES,
  CHANNELS,
  CHANNEL_KEYS,
  RESULTS,
  countText,
  momentText,
  say,
  shownResults,
  type ContactLogPage,
  type ContactRow,
} from "./followUpShared";
import { useLoaded } from "./useLoaded";

// FOLLOW-UP-01: every contact with a lead or a member, newest first, with what came of it. Whoever may not see everybody's
// gets their own; the server decides.

type Props = { isArabic: boolean; branchId: string };
const PAGE_SIZE = 50;

export default function ContactLog({ isArabic, branchId }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const layout = useScreenLayout("followUp");
  const [period, setPeriod] = useState(thisMonth);
  const [kind, setKind] = useState("");
  const [channel, setChannel] = useState("");
  const [result, setResult] = useState("");
  const [staffId, setStaffId] = useState("");
  const [page, setPage] = useState(1);
  const { data, error, reload } = useLoaded<ContactLogPage>(
    isWhole(period)
      ? `/follow-up/contacts${query({
          branchId,
          ...period,
          kind,
          channel,
          result,
          staffId,
          page: String(page),
          pageSize: String(PAGE_SIZE),
        })}`
      : null,
    isArabic,
    p("تعذر تحميل السجل.", "Could not load the log."),
  );
  /** Another filter starts from the first page. */
  const narrow = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };

  const columns: DataTableColumn<ContactRow>[] = [
    {
      key: "person",
      header: p("مع من", "With"),
      cell: (row) => (
        <span className="person-name">
          <Monogram id={row.person.id} name={row.person.name} />
          <span>
            {row.kind === "MEMBER" ? (
              <a
                className="font-bold text-indigo-700 underline"
                href={`#/members/${encodeURIComponent(row.person.id)}`}
              >
                {row.person.name}
              </a>
            ) : (
              <span className="font-bold">{row.person.name}</span>
            )}
            <span className="block text-xs text-slate-500">
              {row.kind === "MEMBER"
                ? p(
                    `عضو #${row.person.memberNo ?? ""}`,
                    `Member #${row.person.memberNo ?? ""}`,
                  )
                : p("عميل محتمل", "Lead")}
            </span>
          </span>
        </span>
      ),
    },
    {
      key: "at",
      header: p("الوقت", "When"),
      cell: (row) => momentText(row.at, isArabic),
    },
    {
      key: "channel",
      header: p("الطريقة", "How"),
      cell: (row) =>
        row.channel ? (
          <ContactChannelMark
            channel={row.channel}
            name={say(CHANNELS[row.channel], isArabic)}
          />
        ) : (
          "—"
        ),
    },
    {
      key: "result",
      header: p("النتيجة", "Result"),
      cell: (row) =>
        row.result ? (
          <StatusBadge
            status={RESULTS[row.result].status}
            tone={RESULTS[row.result].tone}
          >
            {say(RESULTS[row.result], isArabic)}
          </StatusBadge>
        ) : (
          "—"
        ),
    },
    {
      key: "note",
      header: p("الملاحظة", "Note"),
      cell: (row) => (
        <span className="whitespace-pre-line text-slate-600">
          {row.note ?? "—"}
        </span>
      ),
      className: "max-w-sm",
    },
    {
      key: "staff",
      header: p("الموظف", "Staff member"),
      cell: (row) => row.staff?.name ?? "—",
      hidden: !data?.staff.length,
    },
  ];

  const results = data?.summary.results ?? [];
  return (
    <div className="space-y-5">
      <PeriodFields
        isArabic={isArabic}
        onChange={(next) => {
          setPeriod(next);
          setPage(1);
        }}
        value={period}
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SelectField
          label={p("مع", "With")}
          onChange={(event) => narrow(setKind)(event.target.value)}
          value={kind}
        >
          <option value="">{p("الجميع", "Everybody")}</option>
          <option value="LEAD">{say(AUDIENCES.LEAD, isArabic)}</option>
          <option value="MEMBER">{say(AUDIENCES.MEMBER, isArabic)}</option>
        </SelectField>
        {fieldShown(layout, "channel") && (
          <SelectField
            label={p("الطريقة", "How")}
            onChange={(event) => narrow(setChannel)(event.target.value)}
            value={channel}
          >
            <option value="">{p("كل الطرق", "Every way")}</option>
            {CHANNEL_KEYS.map((key) => (
              <option key={key} value={key}>
                {say(CHANNELS[key], isArabic)}
              </option>
            ))}
          </SelectField>
        )}
        {fieldShown(layout, "result") && (
          <SelectField
            label={p("النتيجة", "Result")}
            onChange={(event) => narrow(setResult)(event.target.value)}
            value={result}
          >
            <option value="">{p("كل النتائج", "Every result")}</option>
            {shownResults(layout).map((key) => (
              <option key={key} value={key}>
                {say(RESULTS[key], isArabic)}
              </option>
            ))}
          </SelectField>
        )}
        {Boolean(data?.staff.length) && (
          <SelectField
            label={p("الموظف", "Staff member")}
            onChange={(event) => narrow(setStaffId)(event.target.value)}
            value={staffId}
          >
            <option value="">{p("كل الموظفين", "Every staff member")}</option>
            {data?.staff.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
              </option>
            ))}
          </SelectField>
        )}
      </div>

      {error && (
        <InlineAlert
          action={
            <Button onClick={() => void reload()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Retry")}
            </Button>
          }
          message={error}
        />
      )}
      {!data && !error && (
        <LoadingState label={p("جارٍ تحميل السجل…", "Loading the log…")} />
      )}
      {data && data.summary.withResult > 0 && (
        <div className="flex flex-wrap items-center gap-4">
          <ProgressRing
            centre={`${Math.round((data.summary.reached * 100) / data.summary.withResult)}%`}
            label={p(
              `تم الوصول إلى ${countText(data.summary.reached, true)} من ${countText(data.summary.withResult, true)} لها نتيجة مسجلة`,
              `${data.summary.reached} of ${data.summary.withResult} with a result were reached`,
            )}
            max={data.summary.withResult}
            value={data.summary.reached}
          />
          <div className="min-w-0 space-y-2">
            <p className="text-sm font-semibold text-slate-800">
              {p(
                `تم الحديث مع ${countText(data.summary.reached, true)} من ${countText(data.summary.withResult, true)}`,
                `Spoke with ${data.summary.reached} of ${data.summary.withResult}`,
              )}
            </p>
            <ul className="flex flex-wrap gap-2">
              {results.map((one) => (
                <li key={one.result}>
                  <StatusBadge
                    status={RESULTS[one.result].status}
                    tone={RESULTS[one.result].tone}
                  >
                    {say(RESULTS[one.result], isArabic)}{" "}
                    {countText(one.count, isArabic)}
                  </StatusBadge>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {data && (
        <DataTable
          columns={columns}
          empty={
            <EmptyState
              description={p(
                "سجّل التواصل من العملاء المحتملين أو من ملف العضو، ويظهر هنا بنتيجته.",
                "Record a contact on the leads or in a member's file, and it shows here with what came of it.",
              )}
              icon={<PhoneCall className="h-6 w-6" />}
              title={p(
                "لا تواصل مسجل في هذه الفترة",
                "No contacts in this period",
              )}
            />
          }
          isArabic={isArabic}
          label={p("سجل المكالمات والرسائل", "Log of calls and messages")}
          pagination={{
            page: data.page,
            pages: Math.max(1, Math.ceil(data.total / data.pageSize)),
            total: data.total,
            onPage: setPage,
          }}
          rowKey={(row) => `${row.kind}-${row.id}`}
          rows={data.items}
        />
      )}
    </div>
  );
}
