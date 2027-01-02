import { useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import Modal from "../../shared/ui/Modal";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  PageHeader,
  Panel,
} from "../../shared/ui/Primitives";
import { LevelBar, Monogram } from "../../shared/ui/Shapes";
import { TabPanel, Tabs } from "../../shared/ui/Tabs";
import {
  COMMISSION_READERS,
  goToCommissions,
} from "../commissions/commissionsShared";
import { CALLS_READERS, goToCalls } from "../followUp/followUpShared";
import { useLoaded } from "../followUp/useLoaded";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import MonthStepper from "../payExtras/MonthStepper";
import {
  TARGET_READERS,
  goToTargets,
  money,
  percentText,
  say,
  statusWords,
} from "../targets/targetsShared";
import HandoverTab from "./HandoverTab";
import SalesCard from "./SalesCard";
import SellerRanking from "./SellerRanking";
import {
  countText,
  nameOf,
  reviewText,
  salesTeamError,
  teamCsv,
  type SalesPerson,
  type SalesTeam,
  type SalesTeamRow,
} from "./salesTeamShared";

// SALES-TEAM-01: Insights → Sales team. How each seller's month goes in one place, where each of them stands, one's own card,
// and giving a seller's customers to others. Every figure belongs to another page and is only gathered here. A seller sees
// their own card; the role decides the rest, and Settings → Finance → Customise the sales team hides any part.

type Tab = "team" | "ranking" | "card" | "handover";
type Props = { isArabic: boolean; onOpenSettings?: () => void };

export default function SalesTeamPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("salesTeam");
  const pace = isShown(useScreenLayout("targets"), "columns", "pace");
  const shows = (part: string) => isShown(layout, "columns", part);
  const [chosen, setChosen] = useState<Tab | null>(null);
  // Null is the branch's current month, whose name the server knows.
  const [month, setMonth] = useState<string | null>(null);
  const [person, setPerson] = useState<SalesPerson | null>(null);
  const loaded = useLoaded<SalesTeam>(
    branchId
      ? `/sales-team${query({ branchId, month: month ?? undefined })}`
      : null,
    isArabic,
    p("تعذر تحميل فريق المبيعات.", "Could not load the sales team."),
    salesTeamError,
  );
  const thisMonth = loaded.data?.today.slice(0, 7);
  const shownMonth = month ?? thisMonth;
  // The answer for the month before stays until the next one comes, so it is not shown as this one.
  const data = loaded.data?.month === shownMonth ? loaded.data : null;

  const tabs: { id: Tab; label: string; open: boolean }[] = [
    {
      id: "team",
      label: p("الفريق", "Team"),
      open: Boolean(data?.can.team),
    },
    {
      id: "ranking",
      label: p("الترتيب", "Ranking"),
      open:
        shows("ranking") &&
        Boolean(data && (data.can.team || data.ranking.length > 1)),
    },
    { id: "card", label: p("بطاقتي", "My card"), open: Boolean(data?.mine) },
    {
      id: "handover",
      label: p("نقل العملاء", "Hand over customers"),
      open:
        Boolean(data?.can.handover) && isShown(layout, "buttons", "handover"),
    },
  ];
  const open = tabs.filter((one) => one.open);
  const tab = open.find((one) => one.id === chosen)?.id ?? open[0]?.id;
  const sees = data?.sees;

  const number = (value: number, alarm = false) => (
    <span
      className={`tabular-nums ${alarm && value > 0 ? "font-bold text-rose-700" : ""}`}
    >
      {countText(value, isArabic)}
    </span>
  );
  const columns: DataTableColumn<SalesTeamRow>[] = [
    {
      key: "person",
      header: p("البائع", "Seller"),
      cell: (row) => (
        <span className="person-name font-bold">
          <Monogram id={row.person.id} name={nameOf(row.person, isArabic)} />
          <span>
            {nameOf(row.person, isArabic)}
            {!row.sells && (
              <span className="block text-xs font-normal text-slate-500">
                {p("بلا صلاحية بيع هنا الآن", "No longer sells here")}
              </span>
            )}
          </span>
        </span>
      ),
      sortValue: (row) => row.person.name,
    },
    {
      key: "target",
      header: p("من الهدف", "Of the target"),
      cell: (row) => {
        if (!row.target)
          return (
            <span className="text-slate-500">{p("بلا هدف", "No target")}</span>
          );
        const words = statusWords(row.target.status, pace);
        return (
          <span className="grid min-w-24 justify-items-start gap-1">
            <span className="font-bold tabular-nums">
              {percentText(row.target.percent, isArabic)}
            </span>
            <LevelBar kind="compare" max={100} value={row.target.percent} />
            <StatusBadge status={words.key} tone={words.tone}>
              {say(words, isArabic)}
            </StatusBadge>
          </span>
        );
      },
      sortValue: (row) => row.target?.percent ?? null,
    },
    {
      key: "sales",
      header: p("المبيعات", "Sales"),
      hidden: !sees?.sales || !shows("sales"),
      cell: (row) =>
        row.sales ? (
          <bdi className="whitespace-nowrap tabular-nums">
            {money(row.sales.sold, row.sales.currency, isArabic)}
          </bdi>
        ) : (
          "—"
        ),
      sortValue: (row) => (row.sales ? Number(row.sales.sold) : null),
    },
    {
      key: "contacts",
      header: p("التواصل", "Contacts"),
      hidden: !sees?.contacts || !shows("contacts"),
      cell: (row) =>
        row.contacts ? (
          <span>
            {number(row.contacts.total)}
            <span className="block text-xs text-slate-500">
              {p(
                `تم الوصول في ${countText(row.contacts.reached, true)}`,
                `${countText(row.contacts.reached, false)} reached`,
              )}
            </span>
          </span>
        ) : (
          "—"
        ),
      sortValue: (row) => row.contacts?.total ?? null,
    },
    {
      key: "onTime",
      header: p("في الموعد", "On time"),
      hidden: !sees?.onTime || !shows("onTime"),
      cell: (row) => {
        const percent = row.onTime?.percent ?? null;
        return percent === null ? (
          "—"
        ) : (
          <span className="tabular-nums">{percentText(percent, isArabic)}</span>
        );
      },
      sortValue: (row) => row.onTime?.percent ?? null,
    },
    {
      key: "leads",
      // A lead keeps no record of who had it before, so this is today's figure in every month.
      header: p("عملاء محتملون الآن", "Leads now"),
      hidden: !sees?.leads || !shows("leads"),
      cell: (row) =>
        row.leads ? (
          <span>
            {number(row.leads.open)}
            <span className="block text-xs text-slate-500">
              {p(
                `اشترك ${countText(row.leads.converted, true)}`,
                `${countText(row.leads.converted, false)} joined`,
              )}
            </span>
          </span>
        ) : (
          "—"
        ),
      sortValue: (row) => row.leads?.open ?? null,
    },
    {
      key: "tasks",
      header: p("مهام متأخرة", "Tasks overdue"),
      hidden: !sees?.tasks || !shows("tasks"),
      cell: (row) => (row.tasks ? number(row.tasks.overdue, true) : "—"),
      sortValue: (row) => row.tasks?.overdue ?? null,
    },
    {
      key: "review",
      header: p("التقييم", "Review"),
      hidden: !sees?.review || !shows("review"),
      cell: (row) => reviewText(row.review, isArabic),
      sortValue: (row) => row.review,
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => (
        <Button
          onClick={() => setPerson(row.person)}
          size="sm"
          variant="secondary"
        >
          {p("البطاقة", "Card")}
          <span className="sr-only">{nameOf(row.person, isArabic)}</span>
        </Button>
      ),
    },
  ];
  const opens = (readers: readonly string[]) =>
    readers.some((code) => auth.hasPermission(code));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        actions={
          onOpenSettings && (
            <Button onClick={onOpenSettings} variant="secondary">
              {p("تخصيص الصفحة", "Customise the page")}
            </Button>
          )
        }
        description={p(
          "شهر كل بائع في مكان واحد: الهدف والمتابعة والعملاء المحتملون والمهام.",
          "Each seller's month in one place: the target, the follow-up, the leads and the tasks.",
        )}
        icon="salesTeam"
        title={p("فريق المبيعات", "Sales team")}
      />
      {!branchId ? (
        <EmptyState
          description={p(
            "لكل فرع فريقه وأهدافه.",
            "Each branch has its own team and targets.",
          )}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {tab === "handover" ? (
              <span />
            ) : (
              <MonthStepper
                isArabic={isArabic}
                month={shownMonth}
                onChange={setMonth}
                thisMonth={thisMonth}
              />
            )}
            <div className="flex flex-wrap gap-2">
              {opens(TARGET_READERS) && (
                <Button onClick={goToTargets} size="sm" variant="secondary">
                  {p("أهداف المبيعات", "Sales targets")}
                </Button>
              )}
              {opens(CALLS_READERS) && (
                <Button onClick={goToCalls} size="sm" variant="secondary">
                  {p("المكالمات والمتابعة", "Calls and follow-up")}
                </Button>
              )}
              {opens(COMMISSION_READERS) && (
                <Button onClick={goToCommissions} size="sm" variant="secondary">
                  {p("العمولات", "Commissions")}
                </Button>
              )}
              {data &&
                tab === "team" &&
                data.rows.length > 0 &&
                isShown(layout, "buttons", "export") && (
                  <Button
                    onClick={() =>
                      downloadText(
                        `sales-team-${data.month}.csv`,
                        teamCsv(data, isArabic),
                      )
                    }
                    size="sm"
                    variant="secondary"
                  >
                    {p("تنزيل", "Download")}
                  </Button>
                )}
            </div>
          </div>
          {loaded.error ? (
            <InlineAlert
              action={
                <Button
                  onClick={() => void loaded.reload()}
                  size="sm"
                  variant="secondary"
                >
                  {p("إعادة المحاولة", "Try again")}
                </Button>
              }
              message={loaded.error}
            />
          ) : !data ? (
            <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
          ) : !tab ? (
            <EmptyState
              description={p(
                "تظهر البطاقة لمن يبيع في هذا الفرع، أو له هدف أو بيع في هذا الشهر.",
                "The card shows for whoever sells at this branch, or has a target or a sale in this month.",
              )}
              icon={<AppIcon name="salesTeam" variant="tile" />}
              title={p(
                "لا شيء لعرضه في هذا الشهر",
                "Nothing to show this month",
              )}
            />
          ) : (
            <Panel className="flex flex-col gap-5">
              <Tabs
                idBase="sales-team"
                items={open}
                label={p("أجزاء فريق المبيعات", "Parts of the sales team")}
                onChange={setChosen}
                value={tab}
              />
              <TabPanel idBase="sales-team" value={tab}>
                {tab === "team" && (
                  <DataTable
                    columns={columns}
                    empty={
                      <EmptyState
                        description={p(
                          "يظهر هنا من يستطيع البيع في هذا الفرع. تُعطى صلاحية البيع من الأدوار.",
                          "Whoever can sell at this branch shows here. Selling is allowed from Roles.",
                        )}
                        icon={<AppIcon name="salesTeam" variant="tile" />}
                        title={p(
                          "لا بائعين في هذا الفرع",
                          "Nobody sells at this branch",
                        )}
                      />
                    }
                    isArabic={isArabic}
                    label={p("فريق المبيعات", "The sales team")}
                    rowKey={(row) => row.person.id}
                    rows={data.rows}
                  />
                )}
                {tab === "ranking" &&
                  (data.ranking.length > 0 ? (
                    <SellerRanking
                      isArabic={isArabic}
                      me={auth.user?.id}
                      ranking={data.ranking}
                    />
                  ) : (
                    <EmptyState
                      action={
                        auth.hasPermission("target.manage") && (
                          <Button onClick={goToTargets}>
                            {p("تحديد الأهداف", "Set the targets")}
                          </Button>
                        )
                      }
                      description={p(
                        "يُرتب البائعون بنسبة ما تحقق من هدف كل منهم.",
                        "Sellers stand by how much of their own target they reached.",
                      )}
                      icon={<AppIcon name="targets" variant="tile" />}
                      title={p(
                        "لا أهداف لهذا الشهر",
                        "No targets for this month",
                      )}
                    />
                  ))}
                {tab === "card" && data.mine && (
                  <SalesCard
                    branchId={branchId}
                    isArabic={isArabic}
                    layout={layout}
                    month={data.month}
                    userId={data.mine.person.id}
                  />
                )}
                {tab === "handover" && (
                  <HandoverTab branchId={branchId} isArabic={isArabic} />
                )}
              </TabPanel>
            </Panel>
          )}
        </>
      )}
      {data && branchId && person && (
        <Modal
          asksBeforeLosing={false}
          closeLabel={p("إغلاق", "Close")}
          onClose={() => setPerson(null)}
          title={nameOf(person, isArabic)}
          wide
        >
          <SalesCard
            branchId={branchId}
            isArabic={isArabic}
            layout={layout}
            month={data.month}
            userId={person.id}
          />
        </Modal>
      )}
    </div>
  );
}
