import { useEffect, useState } from "react";
import { ApiError, apiRequest } from "../../api/client";
import { formatDate } from "../../shared/formatters";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import {
  Button,
  SelectField,
  StatusBadge,
  TextField,
} from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, InlineAlert, Panel } from "../../shared/ui/Primitives";
import { SearchField } from "../../shared/ui/SearchField";
import { Monogram } from "../../shared/ui/Shapes";
import { Users } from "../../shared/ui/solidGlyphs";
import { query } from "../hr/hrShared";
import {
  MEMBER_STATUS,
  MOVE_LIMIT,
  findMembers,
  isOverCapacity,
  type MembersAnswer,
  type TrainerLoad,
  type TrainerMember,
} from "./trainersDesk";

// TRN-TEAM-01: one trainer's members in this branch (or those with trainer sessions and no trainer), and moving the
// ticked ones to another trainer. Going past the most members a trainer takes is asked about first.

type Props = {
  isArabic: boolean;
  branchId: string;
  /** Null for the members who have no trainer. */
  trainerId: string | null;
  trainer: TrainerLoad | null;
  /** The trainers members can move to. */
  trainers: TrainerLoad[];
  capacity: number;
  canMove: boolean;
  onMoved: () => void;
};

export default function TrainerMembersPanel({
  isArabic,
  branchId,
  trainerId,
  trainer,
  trainers,
  capacity,
  canMove,
  onMoved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  // Kept from the start: a trainer who left the club drops off the list once their last member is moved.
  const [name] = useState(trainer?.name ?? "");
  const [answer, setAnswer] = useState<MembersAnswer | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [words, setWords] = useState("");
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    let active = true;
    apiRequest<MembersAnswer>(
      `/trainers/members${query({ branchId, trainerId: trainerId ?? undefined })}`,
    )
      .then((loaded) => {
        if (active) setAnswer(loaded);
      })
      .catch((reasonGiven) => {
        if (active)
          setError(
            reasonGiven instanceof ApiError
              ? reasonGiven.message
              : p("تعذر تحميل الأعضاء.", "Could not load the members."),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, trainerId, turn]);

  const rows = findMembers(answer?.rows ?? [], words);
  const free = rows.filter((row) => !row.locked).slice(0, MOVE_LIMIT);
  const allTicked =
    free.length > 0 && free.every((row) => ticked.has(row.subscriptionId));
  const to = trainers.find((row) => row.id === target);

  function tick(id: string) {
    setTicked((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function send(overCapacity: boolean) {
    return apiRequest<{ moved: number; skipped: number }>("/trainers/move", {
      method: "POST",
      body: {
        branchId,
        fromTrainerId: trainerId ?? undefined,
        toTrainerId: target,
        subscriptionIds: [...ticked],
        reason: reason.trim() || undefined,
        overCapacity: overCapacity || undefined,
      },
    });
  }

  async function move() {
    if (!to || ticked.size === 0) return;
    const sure = await askConfirm({
      title: p(
        `نقل ${ticked.size} اشتراك إلى ${to.name}؟`,
        `Move ${ticked.size} subscriptions to ${to.name}?`,
      ),
      message: p(
        "يتغير المدرب فقط. الرصيد والتواريخ والسعر كما هي.",
        "Only the trainer changes. Balances, dates and prices stay the same.",
      ),
      confirmLabel: p("نقل", "Move"),
    });
    if (!sure) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      let result: { moved: number; skipped: number };
      try {
        result = await send(false);
      } catch (refusal) {
        if (!isOverCapacity(refusal)) throw refusal;
        const past = await askConfirm({
          title: p(
            `${to.name} سيتجاوز الحد الأقصى`,
            `${to.name} will go past the limit`,
          ),
          message: p(
            `الحد الأقصى لكل مدرب ${capacity} عضواً. هل تنقلهم رغم ذلك؟`,
            `The most for one trainer is ${capacity} members. Move them anyway?`,
          ),
          confirmLabel: p("نقل رغم ذلك", "Move anyway"),
        });
        if (!past) return;
        result = await send(true);
      }
      setNotice(
        result.skipped > 0
          ? p(
              `نُقل ${result.moved} اشتراك. لم يُنقل ${result.skipped} لأنه تغيّر أو انتهى.`,
              `${result.moved} subscriptions moved. ${result.skipped} did not, because they changed or ended.`,
            )
          : p(
              `نُقل ${result.moved} اشتراك إلى ${to.name}.`,
              `${result.moved} subscriptions moved to ${to.name}.`,
            ),
      );
      setTicked(new Set());
      setReason("");
      setTurn((current) => current + 1);
      onMoved();
    } catch (refusal) {
      setError(
        refusal instanceof ApiError
          ? refusal.message
          : p("تعذر النقل.", "Could not move them."),
      );
    } finally {
      setBusy(false);
    }
  }

  const columns: DataTableColumn<TrainerMember>[] = [
    {
      key: "tick",
      header: "",
      label: p("اختيار", "Choose"),
      cell: (row) => (
        <input
          aria-label={p(
            `اختيار ${row.member.fullName}`,
            `Choose ${row.member.fullName}`,
          )}
          checked={ticked.has(row.subscriptionId)}
          disabled={
            busy ||
            row.locked ||
            (ticked.size >= MOVE_LIMIT && !ticked.has(row.subscriptionId))
          }
          onChange={() => tick(row.subscriptionId)}
          type="checkbox"
        />
      ),
      hidden: !canMove,
    },
    {
      key: "member",
      header: p("العضو", "Member"),
      cell: (row) => (
        <span className="person-name">
          <Monogram id={row.member.id} name={row.member.fullName} />
          <a
            className="font-bold text-indigo-700 underline"
            href={`#/members/${encodeURIComponent(row.member.id)}`}
          >
            {row.member.fullName}
          </a>
        </span>
      ),
      sortValue: (row) => row.member.fullName,
    },
    {
      key: "plan",
      header: p("الباقة", "Package"),
      cell: (row) => (
        <span>
          {row.plan}
          {row.locked && (
            <span className="block text-xs text-slate-500">
              {p(
                "مقفل لأنه ناتج عن تغيير باقة",
                "Locked: made by a package change",
              )}
            </span>
          )}
        </span>
      ),
      sortValue: (row) => row.plan,
    },
    {
      key: "sessions",
      header: p("جلسات متبقية", "Sessions left"),
      cell: (row) => (
        <span className="tabular-nums">{row.sessionsLeft ?? "—"}</span>
      ),
      sortValue: (row) => row.sessionsLeft,
    },
    {
      key: "end",
      header: p("ينتهي", "Ends"),
      cell: (row) => (
        <span className="whitespace-nowrap">
          {formatDate(row.endDate, locale)}
        </span>
      ),
      sortValue: (row) => row.endDate,
    },
    {
      key: "status",
      header: p("الحالة", "Status"),
      cell: (row) => (
        <StatusBadge status={row.status} tone={MEMBER_STATUS[row.status].tone}>
          {isArabic
            ? MEMBER_STATUS[row.status].ar
            : MEMBER_STATUS[row.status].en}
        </StatusBadge>
      ),
      sortValue: (row) => row.status,
    },
  ];

  const title = trainerId
    ? p(`أعضاء ${name}`, `${name}: members`)
    : p("اشتراكات بلا مدرب", "Subscriptions with no trainer");

  return (
    <Panel className="space-y-4">
      <h2 className="text-lg font-black">{title}</h2>
      {error && <InlineAlert message={error} />}
      {notice && (
        <p
          className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"
          role="status"
        >
          {notice}
        </p>
      )}
      <SearchField
        clearLabel={p("مسح البحث", "Clear search")}
        label={p("ابحث بالاسم أو الرقم", "Search by name or number")}
        onChange={setWords}
        value={words}
      />
      {canMove && (
        <div className="flex flex-wrap items-end gap-3">
          <Button
            disabled={busy || free.length === 0}
            onClick={() =>
              setTicked(
                allTicked
                  ? new Set()
                  : new Set(free.map((row) => row.subscriptionId)),
              )
            }
            variant="secondary"
          >
            {allTicked
              ? p("إلغاء الاختيار", "Clear the choice")
              : p("اختيار الكل", "Choose all")}
          </Button>
          <SelectField
            disabled={busy}
            label={p("نقل إلى", "Move to")}
            onChange={(event) => setTarget(event.target.value)}
            value={target}
          >
            <option value="">{p("اختر المدرب", "Choose the trainer")}</option>
            {trainers.map((row) => (
              <option key={row.id} value={row.id}>
                {p(
                  `${row.name} (${row.activeMembers} من ${capacity})`,
                  `${row.name} (${row.activeMembers} of ${capacity})`,
                )}
              </option>
            ))}
          </SelectField>
          <TextField
            disabled={busy}
            label={p("السبب (اختياري)", "Reason (optional)")}
            maxLength={300}
            onChange={(event) => setReason(event.target.value)}
            value={reason}
          />
          <Button
            disabled={
              !to ||
              ticked.size === 0 ||
              (reason.trim().length > 0 && reason.trim().length < 3)
            }
            loading={busy}
            onClick={() => void move()}
          >
            {p(
              `نقل المختارين (${ticked.size})`,
              `Move chosen (${ticked.size})`,
            )}
          </Button>
        </div>
      )}
      <DataTable
        columns={columns}
        empty={
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title={p("لا أعضاء هنا", "No members here")}
          />
        }
        isArabic={isArabic}
        label={title}
        loading={!answer && !error}
        rowKey={(row) => row.subscriptionId}
        rows={rows}
      />
      {answer?.truncated && (
        <p
          className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
          role="status"
        >
          {p(
            `يظهر ${answer.rows.length} من ${answer.count}. انقل هؤلاء أولاً لتظهر البقية.`,
            `${answer.rows.length} of ${answer.count} show. Move these first and the rest appear.`,
          )}
        </p>
      )}
    </Panel>
  );
}
