import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { BackChevron, ForwardChevron } from "../../shared/ui/DirectionIcons";
import Modal from "../../shared/ui/Modal";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  PageHeader,
  Panel,
} from "../../shared/ui/Primitives";
import { Monogram } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import {
  TARGET_READERS,
  branchWords,
  goToTargets,
  money,
  monthText,
  say,
  shiftMonth,
} from "../targets/targetsShared";
import { goToSalesTeam } from "../salesTeam/salesTeamLinks";
import {
  TRAINER_TARGET_READERS,
  goToTrainerTargets,
} from "../trainerTargets/trainerTargetsShared";
import CommissionDetails from "./CommissionDetails";
import CommissionPanel from "./CommissionPanel";
import CommissionRatesForm from "./CommissionRatesForm";
import {
  KINDS,
  REASONS,
  STATES,
  STATE_KEYS,
  commissionError,
  commissionsCsv,
  needsSomebody,
  rateWords,
  type CommissionPerson,
  type CommissionTotals,
  type Commissions,
} from "./commissionsShared";

// COMM-01: Human resources → Commissions. What each seller and trainer earned on the money collected in a month. A person
// sees their own; everybody's and the rates need their own permissions. Payroll puts it on the payslip and pays it; this
// page only shows it. Settings → Staff → Customise commissions hides any part.
type Props = { isArabic: boolean; onOpenSettings?: () => void };
/** How far back the arrows go. */
const MONTHS_BACK = 24;
/** One row of the table: a person, and one currency of theirs. */
type Line = { person: CommissionPerson; totals: CommissionTotals };

export default function CommissionsPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("commissions");
  const kinds = isShown(layout, "columns", "kinds");
  const states = isShown(layout, "columns", "states");
  const details = isShown(layout, "columns", "details");

  // Null is the branch's current month, whose name the server knows.
  const [month, setMonth] = useState<string | null>(null);
  const [data, setData] = useState<Commissions | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [person, setPerson] = useState<CommissionPerson | null>(null);
  const version = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      if (!branchId) {
        setLoading(false);
        return;
      }
      const mine = quiet ? version.current : ++version.current;
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      try {
        const answer = await apiRequest<Commissions>(
          `/commissions${query({ branchId, month: month ?? undefined })}`,
        );
        if (mine !== version.current) return;
        setData(answer);
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine !== version.current) return;
        setError(
          commissionError(
            reason,
            isArabic,
            isArabic
              ? "تعذر تحميل العمولات."
              : "Could not load the commissions.",
          ),
        );
      } finally {
        if (!quiet && mine === version.current) setLoading(false);
      }
    },
    [branchId, month, isArabic],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(() => load(true), { enabled: !loading && !writing });

  const thisMonth = data?.today.slice(0, 7);
  const shownMonth = month ?? data?.month;
  const first = thisMonth && shiftMonth(thisMonth, -MONTHS_BACK);
  const step = (by: number) => {
    if (shownMonth) setMonth(shiftMonth(shownMonth, by));
  };

  // Whoever sees the whole list finds their own line in it.
  const mine = data && !data.can.seeAll ? data.mine : null;
  const lines: Line[] =
    data?.people.flatMap((one) =>
      one.totals.map((totals) => ({ person: one, totals })),
    ) ?? [];
  // What nobody will be paid until somebody does something about it.
  const stuck =
    data?.people.filter(
      (one) => one.waitingFor !== null && needsSomebody(one.waitingFor),
    ) ?? [];
  const notStarted =
    data && (data.startsOn === null || data.month < data.startsOn);
  const nothing = data && lines.length === 0 && !mine?.totals.length;

  const columns: DataTableColumn<Line>[] = [
    {
      key: "person",
      header: p("الموظف", "Staff member"),
      cell: ({ person: one }) => (
        <span className="person-name font-bold">
          <Monogram id={one.user.id} name={one.user.name ?? "?"} />
          {one.user.name ?? p("بلا اسم", "No name")}
        </span>
      ),
      sortValue: (line) => line.person.user.name,
    },
    {
      key: "total",
      header: p("العمولة", "Commission"),
      cell: ({ totals }) => (
        <bdi className="whitespace-nowrap font-bold tabular-nums">
          {money(totals.total, totals.currency, isArabic)}
        </bdi>
      ),
      sortValue: (line) => Number(line.totals.total),
    },
    {
      key: "kinds",
      header: p("من أين", "From"),
      hidden: !kinds,
      cell: ({ totals }) => (
        <ul className="space-y-1 text-xs">
          {(Object.keys(KINDS) as (keyof typeof KINDS)[])
            .filter((kind) => Number(totals.kinds[kind]) !== 0)
            .map((kind) => (
              <li key={kind}>
                <span className="text-slate-500">
                  {say(KINDS[kind], isArabic)}{" "}
                </span>
                <bdi className="whitespace-nowrap tabular-nums">
                  {money(totals.kinds[kind], totals.currency, isArabic)}
                </bdi>
              </li>
            ))}
        </ul>
      ),
    },
    {
      key: "states",
      header: p("الحالة", "State"),
      hidden: !states,
      cell: ({ person: one, totals }) => (
        <span className="flex flex-col items-start gap-1">
          {STATE_KEYS.filter((state) => Number(totals.states[state]) !== 0).map(
            (state) => (
              <StatusBadge
                key={state}
                status={STATES[state].key}
                tone={STATES[state].tone}
              >
                {say(STATES[state], isArabic)}
              </StatusBadge>
            ),
          )}
          {one.waitingFor && Number(totals.states.WAITING) !== 0 && (
            <span className="text-xs text-slate-500">
              {say(REASONS[one.waitingFor], isArabic)}
            </span>
          )}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      hidden: !details,
      cell: (line) => (
        <Button
          onClick={() => setPerson(line.person)}
          size="sm"
          variant="secondary"
        >
          {p("التفاصيل", "Details")}
        </Button>
      ),
    },
  ];

  const canRates =
    Boolean(data?.can.manage) && isShown(layout, "buttons", "rates");
  const actions = (onOpenSettings || canRates) && (
    <>
      {onOpenSettings && (
        <Button onClick={onOpenSettings} variant="secondary">
          {p("تخصيص الصفحة", "Customise the page")}
        </Button>
      )}
      {canRates && (
        <Button onClick={() => setWriting(true)}>
          {p("نسب العمولة", "Commission rates")}
        </Button>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        actions={actions}
        description={p(
          "عمولة كل موظف على ما حُصّل من مبيعاته وعلى جلساته، وتُدفع مع الراتب.",
          "What each person earns on the money collected from their sales and on their sessions, paid with the salary.",
        )}
        eyebrow={p("الموارد البشرية", "Human resources")}
        icon="commissions"
        title={p("العمولات", "Commissions")}
      />
      {!branchId ? (
        <EmptyState
          description={p("لكل فرع نسبه.", "Each branch has its own rates.")}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              aria-label={p("الشهر", "Month")}
              className="flex items-center gap-2"
              role="group"
            >
              <button
                aria-label={p("الشهر السابق", "Month before")}
                className="icon-button"
                disabled={!shownMonth || !first || shownMonth <= first}
                onClick={() => step(-1)}
                type="button"
              >
                <BackChevron />
              </button>
              <span
                aria-live="polite"
                className="min-w-32 text-center font-bold"
              >
                {shownMonth ? monthText(shownMonth, isArabic) : "—"}
              </span>
              <button
                aria-label={p("الشهر التالي", "Month after")}
                className="icon-button"
                disabled={!shownMonth || !thisMonth || shownMonth >= thisMonth}
                onClick={() => step(1)}
                type="button"
              >
                <ForwardChevron />
              </button>
              {thisMonth && shownMonth !== thisMonth && (
                <Button
                  onClick={() => setMonth(null)}
                  size="sm"
                  variant="tertiary"
                >
                  {p("هذا الشهر", "This month")}
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {auth.hasPermission("hr.payroll.read") && (
                <Button
                  onClick={() => {
                    window.location.hash = "#/hr/payroll";
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {p("كشف الرواتب", "Payroll")}
                </Button>
              )}
              {TARGET_READERS.some((code) => auth.hasPermission(code)) && (
                <Button onClick={goToTargets} size="sm" variant="secondary">
                  {p("أهداف المبيعات", "Sales targets")}
                </Button>
              )}
              {auth.hasPermission("sales.team.read") && (
                <Button onClick={goToSalesTeam} size="sm" variant="secondary">
                  {p("فريق المبيعات", "Sales team")}
                </Button>
              )}
              {TRAINER_TARGET_READERS.some((code) => auth.hasPermission(code)) && (
                <Button onClick={goToTrainerTargets} size="sm" variant="secondary">
                  {p("أهداف المدربين", "Trainers' targets")}
                </Button>
              )}
              {data?.can.seeAll &&
                lines.length > 0 &&
                isShown(layout, "buttons", "export") && (
                  <Button
                    onClick={() =>
                      downloadText(
                        `commissions-${data.month}.csv`,
                        commissionsCsv(data, isArabic),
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

          {error ? (
            <InlineAlert
              action={
                <Button
                  onClick={() => void load()}
                  size="sm"
                  variant="secondary"
                >
                  {p("إعادة المحاولة", "Try again")}
                </Button>
              }
              message={error}
            />
          ) : !data || (loading && data.month !== shownMonth) ? (
            <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
          ) : notStarted && nothing ? (
            <EmptyState
              action={
                canRates && (
                  <Button onClick={() => setWriting(true)}>
                    {p("تحديد النسب", "Set the rates")}
                  </Button>
                )
              }
              description={
                data.startsOn !== null
                  ? p(
                      `تبدأ العمولات في هذا الفرع من ${monthText(data.startsOn, true)}.`,
                      `Commissions start at this branch in ${monthText(data.startsOn, false)}.`,
                    )
                  : data.can.manage
                    ? p(
                        "اكتب نسبة ما يُحصّل من المبيعات ومبلغ كل جلسة، فتُحسب من أول الشهر الذي تختاره.",
                        "Write a percentage of what is collected and an amount for each session, and they count from the month you choose.",
                      )
                    : p(
                        "تظهر عمولتك هنا بعد أن تحدد الإدارة النسب.",
                        "Your commission shows here once the management sets the rates.",
                      )
              }
              icon={<AppIcon name="commissions" variant="tile" />}
              title={p("لم تبدأ العمولات", "Commissions have not started")}
            />
          ) : (
            <>
              {!data.active && (
                <p
                  className="rounded-2xl bg-slate-50 p-3 text-sm"
                  role="status"
                >
                  {p(
                    "العمولات متوقفة في هذا الشهر، ويبقى ما يُسترد من أشهر سابقة.",
                    "Commissions are off in this month; only what is taken back from earlier months counts.",
                  )}
                </p>
              )}
              {mine && (
                <CommissionPanel
                  currency={data.currency}
                  isArabic={isArabic}
                  kinds={kinds}
                  rates={
                    isShown(layout, "columns", "myRates") ? mine.rates : null
                  }
                  states={states}
                  title={p("عمولتي", "My commission")}
                  totals={mine.totals}
                  waitingFor={mine.waitingFor}
                />
              )}
              {mine && details && mine.totals.length > 0 && (
                <Panel>
                  <h2 className="mb-3 text-lg font-black">
                    {p("من أين جاءت", "What it is made of")}
                  </h2>
                  <CommissionDetails
                    branchId={data.branchId}
                    isArabic={isArabic}
                    month={data.month}
                    states={states}
                    userId={mine.user.id}
                  />
                </Panel>
              )}
              {data.can.seeAll && (
                <CommissionPanel
                  currency={data.currency}
                  isArabic={isArabic}
                  kinds={kinds}
                  states={states}
                  title={p(
                    `عمولات ${branchWords(data.branchName, true)}`,
                    `${branchWords(data.branchName, false)} commissions`,
                  )}
                  totals={data.totals}
                />
              )}
              {isShown(layout, "columns", "waiting") && stuck.length > 0 && (
                <Panel>
                  <section
                    aria-label={p(
                      "عمولات لن تُدفع حتى تكمل شيئاً",
                      "Commissions that wait for you",
                    )}
                    className="space-y-3"
                  >
                    <h2 className="text-lg font-black">
                      {p(
                        "عمولات لن تُدفع حتى تكمل شيئاً",
                        "Commissions that wait for you",
                      )}
                    </h2>
                    <ul className="space-y-3">
                      {stuck.map((one) => (
                        <li
                          className="flex items-start gap-3"
                          key={one.user.id}
                        >
                          <Monogram
                            id={one.user.id}
                            name={one.user.name ?? "?"}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-bold">
                              {one.user.name ?? p("بلا اسم", "No name")}
                              {one.totals
                                .filter(
                                  (sum) => Number(sum.states.WAITING) !== 0,
                                )
                                .map((sum) => (
                                  <span className="ms-2" key={sum.currency}>
                                    <bdi className="whitespace-nowrap tabular-nums">
                                      {money(
                                        sum.states.WAITING,
                                        sum.currency,
                                        isArabic,
                                      )}
                                    </bdi>
                                  </span>
                                ))}
                            </p>
                            {one.waitingFor && (
                              <p className="text-sm text-slate-600">
                                {say(REASONS[one.waitingFor], isArabic)}
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                </Panel>
              )}
              {data.can.seeAll && (
                <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
                  <DataTable
                    columns={columns}
                    empty={
                      <EmptyState
                        description={p(
                          "تظهر العمولة هنا حين يُحصّل مبلغ أو تتم جلسة.",
                          "A commission shows here once money is collected or a session is done.",
                        )}
                        icon={<AppIcon name="commissions" variant="tile" />}
                        title={p(
                          "لا عمولات في هذا الشهر",
                          "No commissions this month",
                        )}
                      />
                    }
                    isArabic={isArabic}
                    label={p("عمولات الموظفين", "Everybody's commissions")}
                    rowKey={(line) =>
                      `${line.person.user.id}:${line.totals.currency}`
                    }
                    rows={lines}
                  />
                </div>
              )}
            </>
          )}
        </>
      )}
      {data && writing && (
        <CommissionRatesForm
          branchId={data.branchId}
          branchName={data.branchName}
          isArabic={isArabic}
          me={auth.user?.id ?? null}
          month={thisMonth && data.month < thisMonth ? thisMonth : data.month}
          onClose={() => setWriting(false)}
          onSaved={() => {
            setWriting(false);
            notify(p("حُفظت النسب.", "Rates saved."), { tone: "success" });
            void load();
          }}
        />
      )}
      {data && person && (
        <Modal
          asksBeforeLosing={false}
          closeLabel={p("إغلاق", "Close")}
          onClose={() => setPerson(null)}
          title={person.user.name ?? p("بلا اسم", "No name")}
          wide
        >
          {person.rates && isShown(layout, "columns", "myRates") && (
            <p className="mb-3 text-sm text-slate-600">
              {person.rates.own
                ? p("نسب خاصة: ", "Rates of their own: ")
                : p("نسب الفرع: ", "The branch's rates: ")}
              {rateWords(person.rates, isArabic)
                .map((one) => one.text)
                .join(isArabic ? "، " : ", ")}
            </p>
          )}
          <CommissionDetails
            branchId={data.branchId}
            isArabic={isArabic}
            month={data.month}
            states={states}
            userId={person.user.id}
          />
        </Modal>
      )}
    </div>
  );
}
