import type { ReactNode } from "react";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { Monogram } from "../../shared/ui/Shapes";
import { durationText } from "../hr/hrShared";
import {
  PERMIT_KINDS,
  PERMIT_STATUSES,
  permitText,
  say,
  shiftText,
  shortDate,
  SWAP_KINDS,
  swapState,
  type Permit,
  type Swap,
} from "./shiftRequestsShared";

// SHIFT-SWAP-01: one request as a card, the same for whoever asked, the colleague and the manager. The server says which
// buttons each reader has (can).

export type SwapAction = "accept" | "decline" | "approve" | "reject" | "cancel";
export type PermitAction = "approve" | "reject" | "cancel";

type Common = {
  isArabic: boolean;
  busy: boolean;
  /** The branch's name, where the list holds more than one branch. */
  showBranch?: boolean;
};

function Card({
  person,
  kind,
  badge,
  children,
  notes,
  actions,
}: {
  person: { id: string; name: string };
  kind: string;
  badge: ReactNode;
  children: ReactNode;
  notes: { label: string; text: string }[];
  actions: ReactNode[];
}) {
  return (
    <li className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <span className="person-name min-w-0">
          <Monogram id={person.id} name={person.name} />
          <span>
            <span className="block font-bold">{person.name}</span>
            <span className="block text-xs text-slate-500">{kind}</span>
          </span>
        </span>
        <span className="shrink-0">{badge}</span>
      </div>
      {children}
      {notes.map((note) => (
        <p className="text-sm text-slate-600" key={note.label}>
          <span className="font-semibold">{note.label}</span> {note.text}
        </p>
      ))}
      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2">{actions}</div>
      )}
    </li>
  );
}

// The day it was written, said in words: the card also shows the day of the shift.
const askedOn = (
  one: { createdAt: string; timeZone: string },
  isArabic: boolean,
) =>
  `${isArabic ? "سُجّل\u00a0في" : "recorded"}\u00a0${shortDate(one.createdAt, one.timeZone, isArabic)}`;

const note = (label: string, text: string | null) =>
  text ? [{ label, text }] : [];

export function SwapCard({
  swap,
  isArabic,
  busy,
  showBranch,
  userId,
  onAct,
}: Common & {
  swap: Swap;
  /** The reader's own account, so the card can say "you". */
  userId?: string | null;
  onAct: (swap: Swap, action: SwapAction) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const state = swapState(swap);
  const takes = (person: Swap["requester"]) =>
    userId && person.userId === userId
      ? p("تنتقل إليك", "You take")
      : p(`تنتقل إلى ${person.fullName}`, `${person.fullName} takes`);
  const labels: [SwapAction, string, "primary" | "secondary" | "tertiary"][] = [
    ["accept", p("أوافق", "I agree"), "primary"],
    ["decline", p("أعتذر", "I decline"), "secondary"],
    ["approve", p("موافقة", "Approve"), "primary"],
    ["reject", p("رفض", "Refuse"), "secondary"],
    ["cancel", p("سحب الطلب", "Withdraw"), "tertiary"],
  ];
  return (
    <Card
      actions={labels
        .filter(([action]) => swap.can[action])
        .map(([action, label, variant]) => (
          <Button
            disabled={busy}
            key={action}
            onClick={() => onAct(swap, action)}
            size="sm"
            variant={variant}
          >
            {label}
          </Button>
        ))}
      badge={
        <StatusBadge status={state.symbol} tone={state.tone}>
          {say(state, isArabic)}
        </StatusBadge>
      }
      kind={[
        say(SWAP_KINDS[swap.kind], isArabic),
        ...(showBranch ? [swap.branchName] : []),
        askedOn(swap, isArabic),
      ].join(" · ")}
      notes={[
        ...note(p("السبب:", "Reason:"), swap.reason),
        ...note(
          p(
            `رد ${swap.colleague.fullName}:`,
            `${swap.colleague.fullName} answered:`,
          ),
          swap.answerNote,
        ),
        ...note(
          p(
            `قرار ${swap.decidedByName ?? "المدير"}:`,
            `${swap.decidedByName ?? "The manager"} decided:`,
          ),
          swap.decisionNote,
        ),
      ]}
      person={{
        id: swap.requester.employeeProfileId,
        name: swap.requester.fullName,
      }}
    >
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div className="rounded-xl bg-slate-50 p-3">
          <dt className="text-xs text-slate-500">
            {takes(swap.colleague)}
          </dt>
          <dd className="font-semibold">
            {shiftText(swap.shift, swap.timeZone, isArabic)}
          </dd>
        </div>
        {swap.colleagueShift && (
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">
              {takes(swap.requester)}
            </dt>
            <dd className="font-semibold">
              {shiftText(swap.colleagueShift, swap.timeZone, isArabic)}
            </dd>
          </div>
        )}
      </dl>
    </Card>
  );
}

export function PermitCard({
  permit,
  isArabic,
  busy,
  showBranch,
  onAct,
}: Common & {
  permit: Permit;
  onAct: (permit: Permit, action: PermitAction) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const status = PERMIT_STATUSES[permit.status];
  const labels: [PermitAction, string, "primary" | "secondary" | "tertiary"][] =
    [
      ["approve", p("موافقة", "Approve"), "primary"],
      ["reject", p("رفض", "Refuse"), "secondary"],
      [
        "cancel",
        permit.status === "PENDING"
          ? p("سحب الطلب", "Withdraw")
          : p("إلغاء الإذن", "Cancel the permit"),
        "tertiary",
      ],
    ];
  return (
    <Card
      actions={labels
        .filter(([action]) => permit.can[action])
        .map(([action, label, variant]) => (
          <Button
            disabled={busy}
            key={action}
            onClick={() => onAct(permit, action)}
            size="sm"
            variant={variant}
          >
            {label}
          </Button>
        ))}
      badge={
        <StatusBadge status={permit.status} tone={status.tone}>
          {say(status, isArabic)}
        </StatusBadge>
      }
      kind={[
        say(PERMIT_KINDS[permit.kind], isArabic),
        ...(showBranch ? [permit.branchName] : []),
        askedOn(permit, isArabic),
      ].join(" · ")}
      notes={[
        ...note(p("السبب:", "Reason:"), permit.reason),
        ...note(
          p(
            `قرار ${permit.decidedByName ?? "المدير"}:`,
            `${permit.decidedByName ?? "The manager"} decided:`,
          ),
          permit.decisionNote,
        ),
      ]}
      person={{
        id: permit.employee.employeeProfileId,
        name: permit.employee.fullName,
      }}
    >
      <p className="rounded-xl bg-slate-50 p-3 text-sm">
        <span className="block font-semibold">
          {permitText(permit, permit.timeZone, isArabic)}
          {" · "}
          {durationText(permit.minutes, isArabic)}
        </span>
        <span className="block text-xs text-slate-500">
          {shiftText(permit.shift, permit.timeZone, isArabic)}
        </span>
      </p>
    </Card>
  );
}
