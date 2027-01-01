import { formatDate } from "../../shared/formatters";
import type { ScreenLayout } from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { EmptyState } from "../../shared/ui/Primitives";
import { DateTile } from "../../shared/ui/Shapes";
import {
  PermitCard,
  SwapCard,
  type PermitAction,
  type SwapAction,
} from "./RequestCards";
import {
  dayText,
  localeOf,
  PERMIT_KINDS,
  PERMIT_STATUSES,
  permitKindsShown,
  permitText,
  say,
  swapKindsShown,
  timesText,
  type MyShift,
  type MyShiftRequests,
  type Permit,
  type Swap,
} from "./shiftRequestsShared";

// SHIFT-SWAP-01: the reader's own side: what a colleague asks of them, their shifts with a button to swap one or ask for a
// permit in it, and what they asked before.
const RECENT = 10;

type Props = {
  mine: MyShiftRequests;
  layout: ScreenLayout;
  isArabic: boolean;
  busyId: string | null;
  now: number;
  /** The reader's own account, so a card can say "you". */
  userId: string | null;
  onSwap: (shift: MyShift) => void;
  onPermit: (shift: MyShift) => void;
  onSwapAct: (swap: Swap, action: SwapAction) => void;
  onPermitAct: (permit: Permit, action: PermitAction) => void;
};

export default function MyShiftsPanel({
  mine,
  layout,
  isArabic,
  busyId,
  now,
  userId,
  onSwap,
  onPermit,
  onSwapAct,
  onPermitAct,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const showBranch = mine.branches.length > 1;
  const canSwap = swapKindsShown(layout).length > 0;
  const canPermit = permitKindsShown(layout).length > 0;
  const toAnswer = mine.asked.filter((swap) => swap.can.accept);
  const answered = mine.asked.filter(
    (swap) => swap.status === "WAITING_MANAGER",
  );
  const started = (shift: MyShift) => Date.parse(shift.startsAt) <= now;
  // Past shifts are here only for a permit that was not asked for in time, the latest first and after the coming ones.
  const coming = mine.shifts.filter((shift) => Date.parse(shift.endsAt) > now);
  const past = mine.shifts
    .filter((shift) => Date.parse(shift.endsAt) <= now)
    .reverse();
  const requests = [
    ...mine.swaps.map((swap) => ({ at: swap.createdAt, swap })),
    ...mine.permits.map((permit) => ({ at: permit.createdAt, permit })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, RECENT);

  const row = (shift: MyShift) => {
    const branch = mine.branches.find((one) => one.id === shift.branchId);
    const zone = branch?.timeZone ?? "UTC";
    const notice = (branch?.swapNoticeHours ?? 0) * 3_600_000;
    const swappable =
      canSwap &&
      !shift.onLeave &&
      !shift.openSwapId &&
      Date.parse(shift.startsAt) - now > notice;
    return (
      <li
        className="flex flex-wrap items-center justify-between gap-3 py-3"
        key={shift.id}
      >
        <span className="person-name">
          <DateTile date={shift.workDate} locale={localeOf(isArabic)} />
          <span>
            <span className="block font-bold">
              {shift.name}
              {showBranch && branch ? ` · ${branch.name}` : ""}
            </span>
            <span className="block text-sm text-slate-500">
              {/* The tile beside it shows the date, so only a screen reader hears it here. */}
              <span aria-hidden="true">
                {formatDate(`${shift.workDate}T00:00:00Z`, localeOf(isArabic), {
                  weekday: "long",
                  timeZone: "UTC",
                })}
              </span>
              <span className="sr-only">
                {dayText(shift.workDate, isArabic)}
              </span>
              {isArabic ? "، " : ", "}
              {timesText(shift.startsAt, shift.endsAt, zone, isArabic)}
            </span>
            {shift.permits.map((permit) => (
              <span className="block text-xs text-slate-600" key={permit.id}>
                {`${say(PERMIT_KINDS[permit.kind], isArabic)}: ${permitText(permit, zone, isArabic)} (${say(PERMIT_STATUSES[permit.status], isArabic)})`}
              </span>
            ))}
          </span>
        </span>
        <span className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {shift.onLeave && (
            <StatusBadge status="ON_LEAVE" tone="info">
              {p("إجازة", "On leave")}
            </StatusBadge>
          )}
          {shift.openSwapId && (
            <StatusBadge status="PENDING" tone="warning">
              {p("في طلب تبديل", "In a swap request")}
            </StatusBadge>
          )}
          {swappable && (
            <Button onClick={() => onSwap(shift)} size="sm" variant="secondary">
              {p("تبديل", "Swap")}
            </Button>
          )}
          {canPermit && !shift.onLeave && (
            <Button
              onClick={() => onPermit(shift)}
              size="sm"
              variant="secondary"
            >
              {p("إذن", "Permit")}
            </Button>
          )}
          {started(shift) && Date.parse(shift.endsAt) > now && (
            <StatusBadge status="IN_PROGRESS" tone="info">
              {p("الآن", "Now")}
            </StatusBadge>
          )}
        </span>
      </li>
    );
  };

  return (
    <div className="space-y-6">
      {toAnswer.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-extrabold">
            {p("زملاء ينتظرون ردك", "Colleagues waiting for your answer")}
          </h2>
          <ul className="grid gap-3 lg:grid-cols-2">
            {toAnswer.map((swap) => (
              <SwapCard
                busy={busyId === swap.id}
                isArabic={isArabic}
                key={swap.id}
                onAct={onSwapAct}
                showBranch={showBranch}
                userId={userId}
                swap={swap}
              />
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="font-extrabold">
          {p("وردياتي القادمة", "My coming shifts")}
        </h2>
        {coming.length === 0 ? (
          <p className="py-3 text-sm text-slate-500">
            {p(
              "لا ورديات لك في الأسابيع الأربعة القادمة.",
              "You have no shifts in the next four weeks.",
            )}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">{coming.map(row)}</ul>
        )}
        {canPermit && past.length > 0 && (
          <details className="border-t border-slate-100 pt-3">
            <summary className="cursor-pointer text-sm font-semibold text-slate-600">
              {p(
                "ورديات آخر 7 أيام، لإذن لم تطلبه في وقته",
                "Shifts of the last 7 days, for a permit you did not ask for in time",
              )}
            </summary>
            <ul className="divide-y divide-slate-100">{past.map(row)}</ul>
          </details>
        )}
      </section>

      {answered.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-extrabold">
            {p(
              "وافقت عليها وتنتظر المدير",
              "You agreed, waiting for a manager",
            )}
          </h2>
          <ul className="grid gap-3 lg:grid-cols-2">
            {answered.map((swap) => (
              <SwapCard
                busy={busyId === swap.id}
                isArabic={isArabic}
                key={swap.id}
                onAct={onSwapAct}
                showBranch={showBranch}
                userId={userId}
                swap={swap}
              />
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-extrabold">{p("طلباتي", "My requests")}</h2>
        {requests.length === 0 ? (
          <EmptyState
            description={
              canSwap || canPermit
                ? p(
                    "اختر وردية من القائمة لتبديلها أو لطلب إذن فيها.",
                    "Choose a shift from the list to swap it or to ask for a permit in it.",
                  )
                : p(
                    "الطلبات موقوفة من الإعدادات.",
                    "Requests are switched off in Settings.",
                  )
            }
            icon={<AppIcon name="shiftRequests" variant="tile" />}
            title={p("لم تطلب شيئاً بعد", "You have asked for nothing yet")}
          />
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {requests.map((one) =>
              "swap" in one ? (
                <SwapCard
                  busy={busyId === one.swap.id}
                  isArabic={isArabic}
                  key={one.swap.id}
                  onAct={onSwapAct}
                  showBranch={showBranch}
                  userId={userId}
                  swap={one.swap}
                />
              ) : (
                <PermitCard
                  busy={busyId === one.permit.id}
                  isArabic={isArabic}
                  key={one.permit.id}
                  onAct={onPermitAct}
                  permit={one.permit}
                  showBranch={showBranch}
                />
              ),
            )}
          </ul>
        )}
      </section>
    </div>
  );
}
