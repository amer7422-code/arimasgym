import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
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
import { notify } from "../../shared/ui/Toast";
import {
  COMMISSION_READERS,
  goToCommissions,
} from "../commissions/commissionsShared";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import MonthStepper from "../payExtras/MonthStepper";
import {
  BONUS_STATES,
  percentText,
  say,
  shiftMonth,
  statusWords,
} from "../targets/targetsShared";
import { trainerFileHash } from "../trainers/trainerFile";
import TrainerRanking from "./TrainerRanking";
import TrainerTargetChart from "./TrainerTargetChart";
import TrainerTargetPanel from "./TrainerTargetPanel";
import TrainerTargetsForm from "./TrainerTargetsForm";
import {
  bonusText,
  countText,
  renewalText,
  trainerTargetError,
  trainerTargetsCsv,
  type TrainerTargetRow,
  type TrainerTargets,
} from "./trainerTargetsShared";

// TRN-TARGETS-01: Human resources → Trainers' targets. A monthly target for each trainer, beside the sessions they gave and
// the members who renewed, counted exactly as the trainer's monthly report counts them. A trainer sees their own target and
// bonus; a manager every trainer's, and the bonuses only with the permission to write them. Settings → Staff → Customise
// the trainers' targets hides any part.
type Props = { isArabic: boolean; onOpenSettings?: () => void };
/** How far ahead a target can be written. */
const MONTHS_AHEAD = 12;

export default function TrainerTargetsPage({
  isArabic,
  onOpenSettings,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const me = auth.user?.id;
  const layout = useScreenLayout("trainerTargets");
  const pace = isShown(layout, "columns", "pace");
  const history = isShown(layout, "columns", "history");
  const seesTrainers =
    auth.hasPermission("subscription.edit") &&
    auth.hasPermission("member.read");

  // Null is the branch's current month, whose name the server knows.
  const [month, setMonth] = useState<string | null>(null);
  const [data, setData] = useState<TrainerTargets | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [copying, setCopying] = useState(false);
  const [person, setPerson] = useState<TrainerTargetRow | null>(null);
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
        const answer = await apiRequest<TrainerTargets>(
          `/trainer-targets${query({ branchId, month: month ?? undefined })}`,
        );
        if (mine !== version.current) return;
        setData(answer);
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine !== version.current) return;
        setError(
          trainerTargetError(
            reason,
            isArabic,
            isArabic
              ? "تعذر تحميل أهداف المدربين."
              : "Could not load the trainers' targets.",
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
        "/trainer-targets/copy",
        {
          method: "POST",
          body: { branchId: data.branchId, month: data.month },
        },
      );
      notify(
        done.copied === 0
          ? p(
              "لم يُنسخ شيء: أصحاب الأهداف السابقة ليسوا مدربين هنا الآن.",
              "Nothing was copied: whoever had a target is no trainer here now.",
            )
          : p(
              `نُسخ من الشهر السابق مع المكافآت: ${done.copied}.`,
              `Copied from the month before, bonuses included: ${done.copied}.`,
            ),
        { tone: done.copied === 0 ? "info" : "success" },
      );
      await load();
    } catch (reason) {
      notify(
        trainerTargetError(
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
  const canCopy = data?.can.copy && isShown(layout, "buttons", "copy");
  const trainers =
    data?.trainers.filter(
      (row) => row.target || isShown(layout, "columns", "withoutTarget"),
    ) ?? [];
  const nothing =
    data && !data.mine?.target && !data.trainers.some((row) => row.target);
  const rankOf = new Map<string, number>(
    (data?.ranking ?? []).map((one) => [one.trainer.id, one.rank]),
  );
  const name = (row: TrainerTargetRow) =>
    row.trainer.name ?? p("بلا اسم", "No name");

  const columns: DataTableColumn<TrainerTargetRow>[] = [
    {
      key: "rank",
      header: p("الترتيب", "Place"),
      hidden: !isShown(layout, "columns", "ranking"),
      cell: (row) => {
        const rank = rankOf.get(row.trainer.id);
        return rank === undefined ? (
          "—"
        ) : (
          <span className="font-black tabular-nums">
            {countText(rank, isArabic)}
          </span>
        );
      },
      sortValue: (row) => rankOf.get(row.trainer.id) ?? null,
    },
    {
      key: "trainer",
      header: p("المدرب", "Trainer"),
      cell: (row) => (
        <span className="person-name font-bold">
          <Monogram id={row.trainer.id} name={name(row)} />
          {seesTrainers ? (
            <a
              className="text-indigo-700 underline"
              href={trainerFileHash(row.trainer.id)}
            >
              {name(row)}
            </a>
          ) : (
            name(row)
          )}
        </span>
      ),
      sortValue: (row) => row.trainer.name,
    },
    {
      key: "sessions",
      header: p("الجلسات", "Sessions"),
      cell: (row) => (
        <span className="tabular-nums">
          {row.target
            ? p(
                `${countText(row.done.sessions, true)} من ${countText(row.target.sessions, true)}`,
                `${countText(row.done.sessions, false)} of ${countText(row.target.sessions, false)}`,
              )
            : countText(row.done.sessions, isArabic)}
          {!row.target && (
            <span className="block text-xs text-slate-500">
              {p("بلا هدف", "No target")}
            </span>
          )}
        </span>
      ),
      sortValue: (row) => row.done.sessions,
    },
    {
      key: "renewal",
      header: p("التجديد", "Renewed"),
      cell: (row) => (
        <span className="tabular-nums">
          {row.done.renewalShare === null
            ? "—"
            : percentText(row.done.renewalShare, isArabic)}
          {row.target && row.target.renewalPercent !== null && (
            <span className="text-slate-500">
              {p(
                ` من هدف ${percentText(row.target.renewalPercent, true)}`,
                ` of a target of ${percentText(row.target.renewalPercent, false)}`,
              )}
            </span>
          )}
          <span className="block text-xs text-slate-500">
            {renewalText(row.done, isArabic)}
          </span>
        </span>
      ),
      sortValue: (row) => row.done.renewalShare,
    },
    {
      key: "percent",
      header: p("الإنجاز", "Progress"),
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
      hidden: !data?.can.seeBonuses,
      cell: (row) =>
        row.bonus ? (
          <span>
            <bdi className="whitespace-nowrap font-bold tabular-nums">
              {bonusText(row, isArabic)}
            </bdi>
            <span className="block text-xs text-slate-500">
              {row.bonus.noEmployeeFile
                ? p(
                    "استُحقت، ولا ملف موظف لصرفها",
                    "Earned, with no employee file to pay it through",
                  )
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
          "هدف الشهر لكل مدرب من الجلسات والتجديد، وما أنجزه منه حتى الآن.",
          "Each trainer's target of sessions and renewals for the month, and what is done of it so far.",
        )}
        eyebrow={p("الموارد البشرية", "Human resources")}
        icon="trainerTargets"
        title={p("أهداف المدربين", "Trainers' targets")}
      />
      {!branchId ? (
        <EmptyState
          description={p("لكل فرع أهدافه.", "Each branch has its own targets.")}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <MonthStepper
              isArabic={isArabic}
              last={
                thisMonth && auth.hasPermission("trainer.target.manage")
                  ? shiftMonth(thisMonth, MONTHS_AHEAD)
                  : undefined
              }
              month={shownMonth}
              onChange={setMonth}
              thisMonth={thisMonth}
            />
            <div className="flex flex-wrap gap-2">
              {canCopy && (
                <Button
                  loading={copying}
                  onClick={() => void copy()}
                  size="sm"
                  variant="secondary"
                >
                  {p("نسخ أهداف الشهر السابق", "Copy the month before")}
                </Button>
              )}
              {seesTrainers && (
                <Button
                  onClick={() => {
                    window.location.hash = "#/hr/trainers";
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {p("المدربون", "Trainers")}
                </Button>
              )}
              {COMMISSION_READERS.some((code) => auth.hasPermission(code)) && (
                <Button onClick={goToCommissions} size="sm" variant="secondary">
                  {p("العمولات", "Commissions")}
                </Button>
              )}
              {data?.can.seeAll && isShown(layout, "buttons", "export") && (
                <Button
                  onClick={() =>
                    downloadText(
                      `trainer-targets-${data.month}.csv`,
                      trainerTargetsCsv(data, isArabic),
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
                      ? canCopy
                        ? p(
                            "اكتب هدف كل مدرب، أو انسخ أهداف الشهر السابق.",
                            "Write each trainer's target, or copy the month before.",
                          )
                        : p(
                            "اكتب عدد الجلسات لكل مدرب، ونسبة التجديد والمكافأة إن أردت.",
                            "Write each trainer's sessions, with a renewal percentage and a bonus if you like.",
                          )
                      : p(
                          "يظهر الهدف هنا بعد أن تكتبه الإدارة.",
                          "The target shows here once the management writes it.",
                        )
                  }
                  icon={<AppIcon name="trainerTargets" variant="tile" />}
                  title={p("لا أهداف لهذا الشهر", "No targets for this month")}
                />
              )}
              {data.mine?.target && (
                <TrainerTargetPanel
                  daysLeft={data.daysLeft}
                  isArabic={isArabic}
                  pace={pace}
                  row={data.mine}
                  title={p("هدفي", "My target")}
                />
              )}
              {data.can.seeAll && !nothing && (
                <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
                  <DataTable
                    columns={columns}
                    empty={
                      <EmptyState
                        description={p(
                          "يظهر هنا مدربو الفرع ومن له هدف في هذا الشهر.",
                          "The branch's trainers and whoever has a target this month show here.",
                        )}
                        icon={<AppIcon name="trainerTargets" variant="tile" />}
                        title={p("لا أحد في القائمة", "Nobody to show")}
                      />
                    }
                    isArabic={isArabic}
                    label={p("أهداف المدربين", "The trainers' targets")}
                    rowKey={(row) => row.trainer.id}
                    rows={trainers}
                  />
                </div>
              )}
              {!data.can.seeAll && data.ranking.length > 1 && (
                <TrainerRanking
                  isArabic={isArabic}
                  me={me}
                  ranking={data.ranking}
                />
              )}
              {history && !data.can.seeAll && data.mine && (
                <Panel>
                  <h2 className="mb-3 text-lg font-black">
                    {p("جلساتي في آخر ستة أشهر", "My sessions over six months")}
                  </h2>
                  <TrainerTargetChart
                    branchId={data.branchId}
                    isArabic={isArabic}
                    trainerId={data.mine.trainer.id}
                  />
                </Panel>
              )}
            </>
          )}
        </>
      )}
      {data && writing && (
        <TrainerTargetsForm
          data={data}
          isArabic={isArabic}
          layout={layout}
          me={me}
          onClose={() => setWriting(false)}
          onSaved={(answer) => {
            // A refresh that is still on its way holds the targets from before.
            version.current += 1;
            setLoading(false);
            setWriting(false);
            setData(answer);
            notify(p("حُفظت الأهداف.", "Targets saved."), { tone: "success" });
          }}
        />
      )}
      {data && person && (
        <Modal
          asksBeforeLosing={false}
          closeLabel={p("إغلاق", "Close")}
          onClose={() => setPerson(null)}
          title={name(person)}
        >
          <TrainerTargetChart
            branchId={data.branchId}
            isArabic={isArabic}
            trainerId={person.trainer.id}
          />
        </Modal>
      )}
    </div>
  );
}
