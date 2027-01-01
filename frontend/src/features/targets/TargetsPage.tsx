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
import { LevelBar, Monogram } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import { rememberReportList } from "../reports/reportListChoice";
import {
  COMMISSION_READERS,
  goToCommissions,
} from "../commissions/commissionsShared";
import {
  TRAINER_TARGET_READERS,
  goToTrainerTargets,
} from "../trainerTargets/trainerTargetsShared";
import { SALES_TEAM_READERS, goToSalesTeam } from "../salesTeam/salesTeamLinks";
import TargetHistoryChart from "./TargetHistoryChart";
import TargetPanel from "./TargetPanel";
import TargetsForm from "./TargetsForm";
import {
  BONUS_STATES,
  COUNTS,
  branchWords,
  money,
  monthText,
  percentText,
  say,
  shiftMonth,
  statusWords,
  targetBonusText,
  targetError,
  targetsCsv,
  type TargetRow,
  type Targets,
} from "./targetsShared";

// TARGETS-01: Reports and analytics → Sales targets. A monthly target for the branch and for each seller, beside what was
// sold, counted exactly as the sellers report counts it. Commissions are a page of their own (COMM-01). A seller sees their
// own target and its bonus (SALES-TEAM-01); the branch's and everybody's need their own permissions, and the bonuses the one
// that writes them. Settings → Finance → Customise sales targets hides any part.
type Props = { isArabic: boolean; onOpenSettings?: () => void };
/** How far back the arrows go. */
const MONTHS_BACK = 24;
const MONTHS_AHEAD = 12;

export default function TargetsPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("targets");
  const pace = isShown(layout, "columns", "pace");
  const parts = isShown(layout, "columns", "parts");
  const history = isShown(layout, "columns", "history");
  const canReport =
    auth.hasPermission("report.view") &&
    (auth.hasPermission("report.sales.own") ||
      auth.hasPermission("report.sales.all"));

  // Null is the branch's current month, whose name the server knows.
  const [month, setMonth] = useState<string | null>(null);
  const [data, setData] = useState<Targets | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [copying, setCopying] = useState(false);
  const [person, setPerson] = useState<TargetRow | null>(null);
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
        const answer = await apiRequest<Targets>(
          `/targets${query({ branchId, month: month ?? undefined })}`,
        );
        if (mine !== version.current) return;
        setData(answer);
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine !== version.current) return;
        setError(
          targetError(
            reason,
            isArabic,
            isArabic
              ? "تعذر تحميل أهداف المبيعات."
              : "Could not load the sales targets.",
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

  async function copy() {
    if (!data || copying) return;
    setCopying(true);
    try {
      const done = await apiRequest<{ copied: number; skipped: number }>(
        "/targets/copy",
        { method: "POST", body: { branchId: data.branchId, month: data.month } },
      );
      notify(
        done.copied === 0
          ? p(
              "لم يُنسخ شيء: أصحاب الأهداف السابقة لا يبيعون هنا الآن.",
              "Nothing was copied: whoever had a target does not sell here now.",
            )
          : p(
              `نُسخ من الشهر السابق: ${done.copied}.`,
              `Copied from the month before: ${done.copied}.`,
            ),
        { tone: done.copied === 0 ? "info" : "success" },
      );
      await load();
    } catch (reason) {
      notify(
        targetError(
          reason,
          isArabic,
          p("تعذر نسخ الأهداف.", "Could not copy the targets."),
        ),
        { tone: "error" },
      );
    } finally {
      setCopying(false);
    }
  }

  const thisMonth = data?.today.slice(0, 7);
  const shownMonth = month ?? data?.month;
  const step = (by: number) => {
    if (shownMonth) setMonth(shiftMonth(shownMonth, by));
  };
  const first = thisMonth && shiftMonth(thisMonth, -MONTHS_BACK);
  const last =
    thisMonth &&
    (auth.hasPermission("target.manage")
      ? shiftMonth(thisMonth, MONTHS_AHEAD)
      : thisMonth);

  const sellers =
    data?.sellers.filter(
      (row) => row.target || isShown(layout, "columns", "withoutTarget"),
    ) ?? [];
  // Whoever sees the whole list finds their own line in it.
  const mine = data && !data.can.seeSellers ? data.mine : null;
  const nothing =
    data &&
    !data.branch?.target &&
    !mine?.target &&
    !data.sellers.some((row) => row.target);
  // Nothing written and nothing sold, as in a month to come: rows of zeros would say nothing more.
  const blank =
    nothing &&
    [data.branch, mine, ...data.sellers].every(
      (row) => !row || Number(row.sold.total) === 0,
    );

  const cash = (amount: string, row: TargetRow) => (
    <bdi className="whitespace-nowrap tabular-nums">
      {money(amount, row.currency, isArabic)}
    </bdi>
  );
  const columns: DataTableColumn<TargetRow>[] = [
    {
      key: "seller",
      header: p("البائع", "Seller"),
      cell: (row) => (
        <span className="person-name font-bold">
          <Monogram id={row.seller?.id} name={row.seller?.name ?? "?"} />
          {row.seller?.name ?? p("بلا اسم", "No name")}
        </span>
      ),
      sortValue: (row) => row.seller?.name,
    },
    {
      key: "target",
      header: p("الهدف", "Target"),
      cell: (row) =>
        row.target ? (
          <span>
            {cash(row.target.amount, row)}
            {row.target.counts !== "ALL" && (
              <span className="block text-xs text-slate-500">
                {say(COUNTS[row.target.counts], isArabic)}
              </span>
            )}
          </span>
        ) : (
          <span className="text-slate-500">{p("بلا هدف", "No target")}</span>
        ),
      sortValue: (row) => (row.target ? Number(row.target.amount) : null),
    },
    {
      key: "sold",
      header: p("المحقق", "Sold"),
      cell: (row) => cash(row.sold.counted, row),
      sortValue: (row) => Number(row.sold.counted),
    },
    {
      key: "percent",
      header: p("النسبة", "Share"),
      cell: (row) =>
        row.progress ? (
          <span className="block min-w-20">
            <span className="tabular-nums">
              {percentText(row.progress.percent, isArabic)}
            </span>
            <LevelBar kind="compare" max={100} value={row.progress.percent} />
          </span>
        ) : (
          "—"
        ),
      sortValue: (row) => row.progress?.percent ?? null,
    },
    {
      key: "remaining",
      header: p("المتبقي", "Remaining"),
      cell: (row) =>
        row.progress && row.progress.status !== "REACHED"
          ? cash(row.progress.remaining, row)
          : "—",
    },
    {
      key: "status",
      header: p("الحالة", "State"),
      cell: (row) => {
        if (!row.progress) return "—";
        const words = statusWords(row.progress.status, pace);
        return (
          <StatusBadge status={words.key} tone={words.tone}>
            {say(words, isArabic)}
          </StatusBadge>
        );
      },
    },
    {
      key: "bonus",
      header: p("المكافأة", "Bonus"),
      hidden:
        !data?.can.seeBonuses || !data.sellers.some((row) => row.bonus !== null),
      cell: (row) =>
        row.bonus ? (
          <span>
            <bdi className="whitespace-nowrap tabular-nums">
              {targetBonusText(row, isArabic)}
            </bdi>
            <span className="block text-xs text-slate-500">
              {row.bonus.noEmployeeFile
                ? p("لا يوجد ملف موظف", "No employee file")
                : say(BONUS_STATES[row.bonus.state], isArabic)}
            </span>
          </span>
        ) : (
          "—"
        ),
      sortValue: (row) => (row.target?.bonus ? Number(row.target.bonus) : null),
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      hidden: !history,
      cell: (row) => (
        <Button onClick={() => setPerson(row)} size="sm" variant="secondary">
          {p("الأشهر السابقة", "Months before")}
        </Button>
      ),
    },
  ];

  const actions = (onOpenSettings || data?.can.manage) && (
    <>
      {onOpenSettings && (
        <Button onClick={onOpenSettings} variant="secondary">
          {p("تخصيص الصفحة", "Customise the page")}
        </Button>
      )}
      {data?.can.manage && (
        <Button onClick={() => setWriting(true)}>
          {p("تحديد الأهداف", "Set the targets")}
        </Button>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        actions={actions}
        description={p(
          "هدف الشهر للفرع ولكل بائع، وما بيع منه حتى الآن.",
          "The month's target for the branch and each seller, and what is sold of it so far.",
        )}
        eyebrow={p("التقارير والتحليلات", "Reports & analytics")}
        icon="targets"
        title={p("أهداف المبيعات", "Sales targets")}
      />
      {!branchId ? (
        <EmptyState
          description={p(
            "لكل فرع أهدافه.",
            "Each branch has its own targets.",
          )}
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
              <span aria-live="polite" className="min-w-32 text-center font-bold">
                {shownMonth ? monthText(shownMonth, isArabic) : "—"}
              </span>
              <button
                aria-label={p("الشهر التالي", "Month after")}
                className="icon-button"
                disabled={!shownMonth || !last || shownMonth >= last}
                onClick={() => step(1)}
                type="button"
              >
                <ForwardChevron />
              </button>
              {thisMonth && shownMonth !== thisMonth && (
                <Button onClick={() => setMonth(null)} size="sm" variant="tertiary">
                  {p("هذا الشهر", "This month")}
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {data?.can.copy && isShown(layout, "buttons", "copy") && (
                <Button
                  loading={copying}
                  onClick={() => void copy()}
                  size="sm"
                  variant="secondary"
                >
                  {p("نسخ أهداف الشهر السابق", "Copy the month before")}
                </Button>
              )}
              {canReport && (
                <Button
                  onClick={() => {
                    rememberReportList("sellers");
                    window.location.hash = "#/reports/lists";
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {p("مقارنة البائعين", "Compare the sellers")}
                </Button>
              )}
              {SALES_TEAM_READERS.some((code) => auth.hasPermission(code)) && (
                <Button onClick={goToSalesTeam} size="sm" variant="secondary">
                  {p("فريق المبيعات", "Sales team")}
                </Button>
              )}
              {COMMISSION_READERS.some((code) => auth.hasPermission(code)) && (
                <Button onClick={goToCommissions} size="sm" variant="secondary">
                  {p("العمولات", "Commissions")}
                </Button>
              )}
              {TRAINER_TARGET_READERS.some((code) => auth.hasPermission(code)) && (
                <Button onClick={goToTrainerTargets} size="sm" variant="secondary">
                  {p("أهداف المدربين", "Trainers' targets")}
                </Button>
              )}
              {data?.can.seeSellers && isShown(layout, "buttons", "export") && (
                <Button
                  onClick={() =>
                    downloadText(
                      `targets-${data.month}.csv`,
                      targetsCsv(data, isArabic),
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
                <Button onClick={() => void load()} size="sm" variant="secondary">
                  {p("إعادة المحاولة", "Try again")}
                </Button>
              }
              message={error}
            />
          ) : !data || (loading && data.month !== shownMonth) ? (
            <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
          ) : (
            <>
              {nothing && (
                <EmptyState
                  action={
                    data.can.manage && (
                      <Button onClick={() => setWriting(true)}>
                        {p("تحديد الأهداف", "Set the targets")}
                      </Button>
                    )
                  }
                  description={
                    data.can.manage
                      ? data.can.copy && isShown(layout, "buttons", "copy")
                        ? p(
                            "اكتب هدف الفرع ثم هدف كل بائع، أو انسخ أهداف الشهر السابق.",
                            "Write the branch's target, then each seller's, or copy the month before.",
                          )
                        : p(
                            "اكتب هدف الفرع ثم هدف كل بائع.",
                            "Write the branch's target, then each seller's.",
                          )
                      : p(
                          "يظهر الهدف هنا بعد أن تكتبه الإدارة.",
                          "The target shows here once the management writes it.",
                        )
                  }
                  icon={<AppIcon name="targets" variant="tile" />}
                  title={p("لا أهداف لهذا الشهر", "No targets for this month")}
                />
              )}
              {mine && !blank && (
                <TargetPanel
                  daysLeft={data.daysLeft}
                  isArabic={isArabic}
                  pace={pace}
                  parts={parts}
                  row={mine}
                  title={p("هدفي", "My target")}
                />
              )}
              {data.branch && !blank && (
                <TargetPanel
                  daysLeft={data.daysLeft}
                  isArabic={isArabic}
                  pace={pace}
                  parts={parts}
                  row={data.branch}
                  title={p(
                    `هدف ${branchWords(data.branchName, true)}`,
                    `${branchWords(data.branchName, false)} target`,
                  )}
                />
              )}
              {data.can.seeSellers && !blank && (
                <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
                  {data.branch?.target && Number(data.sellersTarget) > 0 && (
                    <p className="px-2 pb-3 text-sm text-slate-500">
                      {p("أهداف البائعين معاً ", "The sellers' targets together: ")}
                      <bdi className="font-bold tabular-nums">
                        {money(data.sellersTarget ?? "0.00", data.currency, isArabic)}
                      </bdi>
                      {p("، وهدف الفرع ", ", the branch's: ")}
                      <bdi className="font-bold tabular-nums">
                        {money(
                          data.branch.target.amount,
                          data.branch.currency,
                          isArabic,
                        )}
                      </bdi>
                    </p>
                  )}
                  <DataTable
                    columns={columns}
                    empty={
                      <EmptyState
                        description={p(
                          "يظهر هنا من له هدف أو باع شيئاً في هذا الشهر.",
                          "Whoever has a target or sold something this month shows here.",
                        )}
                        icon={<AppIcon name="targets" variant="tile" />}
                        title={p("لا أحد في القائمة", "Nobody to show")}
                      />
                    }
                    isArabic={isArabic}
                    label={p("أهداف البائعين", "The sellers' targets")}
                    rowKey={(row) => row.seller?.id ?? "branch"}
                    rows={sellers}
                  />
                </div>
              )}
              {history && (data.branch || mine) && (
                <Panel>
                  <h2 className="mb-3 text-lg font-black">
                    {data.branch
                      ? p("الفرع في آخر ستة أشهر", "The branch over six months")
                      : p("مبيعاتي في آخر ستة أشهر", "My sales over six months")}
                  </h2>
                  <TargetHistoryChart
                    branchId={data.branchId}
                    empty={p(
                      "لا مبيعات في آخر ستة أشهر.",
                      "No sales in the last six months.",
                    )}
                    isArabic={isArabic}
                    sellerId={
                      data.branch ? null : (mine?.seller?.id ?? null)
                    }
                  />
                </Panel>
              )}
            </>
          )}
        </>
      )}
      {data && writing && (
        <TargetsForm
          data={data}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setWriting(false)}
          onSaved={(answer) => {
            setWriting(false);
            setData(answer);
            notify(p("حُفظت الأهداف.", "Targets saved."), { tone: "success" });
          }}
        />
      )}
      {data && person?.seller && (
        <Modal
          asksBeforeLosing={false}
          closeLabel={p("إغلاق", "Close")}
          onClose={() => setPerson(null)}
          title={person.seller.name ?? p("بلا اسم", "No name")}
        >
          <TargetHistoryChart
            branchId={data.branchId}
            empty={p(
              "لا مبيعات في آخر ستة أشهر.",
              "No sales in the last six months.",
            )}
            isArabic={isArabic}
            sellerId={person.seller.id}
          />
        </Modal>
      )}
    </div>
  );
}
