import { useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import { Button } from "../../shared/ui/Controls";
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
import { notify } from "../../shared/ui/Toast";
import { useLoaded } from "../followUp/useLoaded";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import MonthStepper from "../payExtras/MonthStepper";
import { goToReviews, REVIEW_READERS } from "../reviews/reviewsShared";
import { goToTargets, say, TARGET_READERS } from "../targets/targetsShared";
import BadgeMarks from "./BadgeMarks";
import GiveBadgeForm from "./GiveBadgeForm";
import PointRulesForm from "./PointRulesForm";
import PointsDetail from "./PointsDetail";
import {
  BADGES,
  badgeName,
  countText,
  EARNED_BADGES,
  GIVEN_BADGES,
  pointsCsv,
  pointsError,
  pointsText,
  SOURCES,
  SOURCE_WORDS,
  type Badge,
  type PointAward,
  type PointsPlace,
  type PointsRow,
  type StaffPoints,
} from "./staffPointsShared";

// POINTS-01: Staff → Points and badges. What each person's month is worth in points, counted from attendance, tasks, targets
// and reviews, with the badges a month earns and the ones a manager gives. Points are never money. An employee sees their
// own; the role decides the rest, and Settings → Staff → Customise points and badges hides any part.

type Tab = "team" | "places" | "mine" | "badges";
type Props = { isArabic: boolean; onOpenSettings?: () => void };

export default function StaffPointsPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("staffPoints");
  const showsBadges = isShown(layout, "columns", "badges");
  const showsHistory = isShown(layout, "columns", "history");
  const [chosen, setChosen] = useState<Tab | null>(null);
  // Null is the branch's current month, whose name the server knows.
  const [month, setMonth] = useState<string | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);
  const [form, setForm] = useState<"give" | "rules" | null>(null);
  const loaded = useLoaded<StaffPoints>(
    branchId
      ? `/hr/points${query({ branchId, month: month ?? undefined })}`
      : null,
    isArabic,
    p("تعذر تحميل النقاط.", "Could not load the points."),
    pointsError,
  );
  const thisMonth = loaded.data?.today.slice(0, 7);
  const shownMonth = month ?? thisMonth;
  // The answer for the month before stays until the next one comes, so it is not shown as this one.
  const data = loaded.data?.month === shownMonth ? loaded.data : null;
  const values = data?.values ?? null;
  const person = data?.people.find(
    (row) => row.employee.employeeProfileId === personId,
  );

  const tabs: { id: Tab; label: string; open: boolean }[] = [
    {
      id: "team",
      label: p("نقاط الفريق", "Team points"),
      open: Boolean(data?.can.seeAll),
    },
    { id: "mine", label: p("نقاطي", "My points"), open: Boolean(data?.mine) },
    {
      id: "places",
      label: p("الترتيب", "Ranking"),
      open: Boolean(data && data.places.length > 1),
    },
    { id: "badges", label: p("الشارات", "Badges"), open: showsBadges },
  ];
  const open = tabs.filter((one) => one.open);
  const tab = open.find((one) => one.id === chosen)?.id ?? open[0]?.id;
  const opens = (readers: readonly string[]) =>
    readers.some((code) => auth.hasPermission(code));

  async function cancel(award: PointAward) {
    const sure = await askConfirm({
      title: p("سحب الشارة؟", "Take the badge back?"),
      message: p(
        "تُلغى معها نقاطها، ويبقى ما حدث في السجل.",
        "Its points go with it. The activity log keeps what happened.",
      ),
      tone: "danger",
      confirmLabel: p("سحب الشارة", "Take it back"),
    });
    if (!sure) return;
    try {
      await apiRequest<StaffPoints>(
        `/hr/points/awards/${encodeURIComponent(award.id)}/cancel`,
        { method: "POST" },
      );
      notify(p("سُحبت الشارة.", "Badge taken back."), { tone: "success" });
      await loaded.reload();
    } catch (reason) {
      notify(
        pointsError(
          reason,
          isArabic,
          p("تعذر سحب الشارة.", "Could not take the badge back."),
        ),
        { tone: "error" },
      );
    }
  }

  const columns: DataTableColumn<PointsRow>[] = [
    {
      key: "rank",
      header: p("الترتيب", "Place"),
      cell: (row) => (
        <span className="font-black tabular-nums">
          {countText(row.rank, isArabic)}
        </span>
      ),
      sortValue: (row) => row.rank,
    },
    {
      key: "employee",
      header: p("الموظف", "Employee"),
      cell: (row) => (
        <span className="person-name font-bold">
          <Monogram
            id={row.employee.employeeProfileId}
            name={row.employee.fullName}
          />
          <span>
            {row.employee.fullName}
            {row.employee.title && (
              <span className="block text-xs font-normal text-slate-500">
                {row.employee.title}
              </span>
            )}
          </span>
        </span>
      ),
      sortValue: (row) => row.employee.fullName,
    },
    {
      key: "total",
      header: p("المجموع", "Total"),
      cell: (row) => (
        <span className="grid min-w-20 justify-items-start gap-1 font-bold tabular-nums">
          {countText(row.total, isArabic)}
          <LevelBar
            kind="compare"
            max={Math.max(1, ...(data?.people.map((one) => one.total) ?? []))}
            value={row.total}
          />
        </span>
      ),
      sortValue: (row) => row.total,
    },
    ...SOURCES.map(
      (source): DataTableColumn<PointsRow> => ({
        key: source,
        header: say(SOURCE_WORDS[source], isArabic),
        hidden: !values || values[source] === 0,
        cell: (row) => (
          <span className="tabular-nums">
            {countText(row.parts[source], isArabic)}
          </span>
        ),
        sortValue: (row) => row.parts[source],
      }),
    ),
    {
      key: "badges",
      header: p("الشارات", "Badges"),
      hidden: !showsBadges,
      cell: (row) => <BadgeMarks badges={row.badges} isArabic={isArabic} />,
      sortValue: (row) => row.badges.length,
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => (
        <Button
          onClick={() => setPersonId(row.employee.employeeProfileId)}
          size="sm"
          variant="secondary"
        >
          {p("التفاصيل", "Details")}
          <span className="sr-only">{row.employee.fullName}</span>
        </Button>
      ),
    },
  ];
  const detail = (row: PointsRow) =>
    branchId && data && values ? (
      <PointsDetail
        branchId={branchId}
        isArabic={isArabic}
        month={data.month}
        onCancel={(award) => void cancel(award)}
        over={data.over}
        row={row}
        showsBadges={showsBadges}
        showsHistory={showsHistory}
        values={values}
      />
    ) : null;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        actions={
          <>
            {data?.can.rules && (
              <Button onClick={() => setForm("rules")} variant="secondary">
                {p("قواعد النقاط", "Point rules")}
              </Button>
            )}
            {onOpenSettings && (
              <Button onClick={onOpenSettings} variant="secondary">
                {p("تخصيص الصفحة", "Customise the page")}
              </Button>
            )}
          </>
        }
        description={p(
          "تقدير شهري للالتزام والإنجاز، لا يغيّر الراتب.",
          "A monthly thank-you for being on time and getting things done. It changes no pay.",
        )}
        icon="staffPoints"
        title={p("النقاط والشارات", "Points and badges")}
      />
      {!branchId ? (
        <EmptyState
          description={p(
            "لكل فرع فريقه ونقاطه.",
            "Each branch has its own team and points.",
          )}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <MonthStepper
              isArabic={isArabic}
              month={shownMonth}
              onChange={setMonth}
              thisMonth={thisMonth}
            />
            <div className="flex flex-wrap gap-2">
              {opens(REVIEW_READERS) && (
                <Button onClick={goToReviews} size="sm" variant="secondary">
                  {p("تقييمات الفريق", "Team reviews")}
                </Button>
              )}
              {opens(TARGET_READERS) && (
                <Button onClick={goToTargets} size="sm" variant="secondary">
                  {p("أهداف المبيعات", "Sales targets")}
                </Button>
              )}
              {data &&
                data.people.length > 0 &&
                isShown(layout, "buttons", "export") && (
                  <Button
                    onClick={() =>
                      downloadText(
                        `points-${data.month}.csv`,
                        pointsCsv(data, isArabic),
                      )
                    }
                    size="sm"
                    variant="secondary"
                  >
                    {p("تنزيل", "Download")}
                  </Button>
                )}
              {data?.can.give && isShown(layout, "buttons", "give") && (
                <Button onClick={() => setForm("give")} size="sm">
                  {p("منح شارة", "Give a badge")}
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
          ) : !values ? (
            <EmptyState
              action={
                data.can.rules && !data.over ? (
                  <Button onClick={() => setForm("rules")}>
                    {p("تشغيل النقاط", "Start the points")}
                  </Button>
                ) : undefined
              }
              description={
                data.over
                  ? p(
                      "لم تكن النقاط تعمل في هذا الشهر.",
                      "The points were not on in this month.",
                    )
                  : data.can.rules
                    ? p(
                        "حدد نقاط كل بند، ثم تُحسب من الحضور والمهام والأهداف والتقييمات وحدها.",
                        "Say what each thing is worth. They are then counted from attendance, tasks, targets and reviews by themselves.",
                      )
                    : p(
                        "تظهر هنا عندما يشغلها مالك النادي.",
                        "They show here once the club's owner starts them.",
                      )
              }
              icon={<AppIcon name="staffPoints" variant="tile" />}
              title={p("النقاط متوقفة", "The points are off")}
            />
          ) : !tab ? (
            <EmptyState
              description={p(
                "تُحسب النقاط لمن يعمل في هذا الفرع وله ملف موظف.",
                "Points are counted for whoever works at this branch and has an employee file.",
              )}
              icon={<AppIcon name="staffPoints" variant="tile" />}
              title={p("لا نقاط لك في هذا الشهر", "No points for you this month")}
            />
          ) : (
            <Panel className="flex flex-col gap-5">
              <Tabs
                idBase="staff-points"
                items={open}
                label={p("أجزاء النقاط والشارات", "Parts of points and badges")}
                onChange={setChosen}
                value={tab}
              />
              <TabPanel idBase="staff-points" value={tab}>
                {tab === "team" && (
                  <DataTable
                    columns={columns}
                    empty={
                      <EmptyState
                        description={p(
                          "يظهر هنا من يعمل في هذا الفرع خلال الشهر.",
                          "Whoever works at this branch in the month shows here.",
                        )}
                        icon={<AppIcon name="staffUsers" variant="tile" />}
                        title={p(
                          "لا موظفين في هذا الفرع",
                          "Nobody works at this branch",
                        )}
                      />
                    }
                    isArabic={isArabic}
                    label={p("نقاط الفريق", "Team points")}
                    rowKey={(row) => row.employee.employeeProfileId}
                    rows={data.people}
                  />
                )}
                {tab === "mine" && data.mine && detail(data.mine)}
                {tab === "places" && (
                  <Places
                    isArabic={isArabic}
                    me={data.mine?.employee.employeeProfileId}
                    places={data.places}
                    showsBadges={showsBadges}
                  />
                )}
                {tab === "badges" && (
                  <BadgeWall data={data} isArabic={isArabic} />
                )}
              </TabPanel>
            </Panel>
          )}
        </>
      )}
      {person && (
        <Modal
          asksBeforeLosing={false}
          closeLabel={p("إغلاق", "Close")}
          onClose={() => setPersonId(null)}
          title={person.employee.fullName}
        >
          {detail(person)}
        </Modal>
      )}
      {form === "give" && branchId && data && (
        <GiveBadgeForm
          branchId={branchId}
          isArabic={isArabic}
          onClose={() => setForm(null)}
          onGiven={() => {
            setForm(null);
            notify(p("مُنحت الشارة.", "Badge given."), { tone: "success" });
            void loaded.reload();
          }}
          people={data.people}
        />
      )}
      {form === "rules" && (
        <PointRulesForm
          isArabic={isArabic}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            notify(p("حُفظت قواعد النقاط.", "Point rules saved."), {
              tone: "success",
            });
            void loaded.reload();
          }}
        />
      )}
    </div>
  );
}

/** Where everybody stands, for the staff: the total and the badges, never what they came from. */
function Places({
  places,
  me,
  showsBadges,
  isArabic,
}: {
  places: readonly PointsPlace[];
  me: string | undefined;
  showsBadges: boolean;
  isArabic: boolean;
}) {
  return (
    <ol className="space-y-1">
      {places.map((one) => {
        const mine = one.employeeProfileId === me;
        return (
          <li
            aria-current={mine ? "true" : undefined}
            className={`flex flex-wrap items-center gap-3 rounded-2xl p-2 ${mine ? "bg-slate-100 font-bold" : ""}`}
            key={one.employeeProfileId}
          >
            <span className="w-6 shrink-0 text-center font-black tabular-nums">
              {countText(one.rank, isArabic)}
            </span>
            <span className="person-name min-w-0 flex-1">
              <Monogram id={one.employeeProfileId} name={one.fullName} />
              <span className="truncate">
                {one.fullName}
                {mine && (isArabic ? " (أنت)" : " (you)")}
              </span>
            </span>
            {/* On a phone the badges take a line of their own, so a name is never cut to make room for them. */}
            {showsBadges && one.badges.length > 0 && (
              <div className="order-last basis-full ps-9 sm:order-none sm:basis-auto sm:ps-0">
                <BadgeMarks badges={one.badges} isArabic={isArabic} />
              </div>
            )}
            <span className="shrink-0 tabular-nums">
              {pointsText(one.total, isArabic)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Every badge, how it is earned, and who holds it in the month as far as the reader may see. */
function BadgeWall({
  data,
  isArabic,
}: {
  data: StaffPoints;
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const holders = (badge: Badge): string[] =>
    (data.can.seeAll
      ? data.people.map((row) => ({
          name: row.employee.fullName,
          badges: row.badges,
        }))
      : data.places.length > 0
        ? data.places.map((row) => ({ name: row.fullName, badges: row.badges }))
        : data.mine
          ? [{ name: p("أنت", "You"), badges: data.mine.badges }]
          : []
    )
      .filter((row) => row.badges.includes(badge))
      .map((row) => row.name);
  const part = (title: string, note: string, badges: readonly Badge[]) => (
    <section aria-label={title}>
      <h2 className="font-bold">{title}</h2>
      <p className="mb-3 text-xs text-slate-500">{note}</p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {badges.map((badge) => {
          const names = holders(badge);
          return (
            <li
              className="flex gap-3 rounded-2xl border border-slate-200 p-3 text-sm"
              key={badge}
            >
              <AppIcon
                className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl"
                iconClassName="h-6 w-6"
                name={BADGES[badge].icon}
                variant="tile"
              />
              <div className="min-w-0">
                <h3 className="font-bold">{badgeName(badge, isArabic)}</h3>
                <p className="text-slate-500">
                  {say(BADGES[badge].how, isArabic)}
                </p>
                {names.length > 0 && (
                  <p className="mt-1 font-semibold">
                    {names.join(p("، ", ", "))}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
  return (
    <div className="space-y-6">
      {part(
        p("تُكتسب وحدها", "Earned by themselves"),
        data.over
          ? p("حُسبت بعد نهاية الشهر.", "Decided when the month was over.")
          : p(
              "تُحسب بعد نهاية الشهر.",
              "They are decided once the month is over.",
            ),
        EARNED_BADGES,
      )}
      {part(
        p("يمنحها المدير", "Given by a manager"),
        p(
          "مع سبب مكتوب، ومرة واحدة لكل شارة في الشهر.",
          "With a written reason, and each badge once in a month.",
        ),
        GIVEN_BADGES,
      )}
    </div>
  );
}
