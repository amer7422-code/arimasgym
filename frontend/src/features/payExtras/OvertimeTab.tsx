import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import {
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { askConfirm, askText } from "../../shared/ui/ConfirmDialog";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, InlineAlert, Panel } from "../../shared/ui/Primitives";
import { Monogram } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { durationText, query } from "../hr/hrShared";
import { money, monthText, shiftMonth } from "../targets/targetsShared";
import ApproveOvertimeModal from "./ApproveOvertimeModal";
import MonthStepper from "./MonthStepper";
import Notice from "./Notice";
import {
  OVERTIME_WORDS,
  clockText,
  dayNightText,
  payExtraError,
  payslipText,
  workDay,
  type Overtime,
  type OvertimeMonth,
} from "./payExtrasShared";

// PAY-EXTRAS-01: the branch's overtime in a month, for a holder of overtime.approve: what the attendance counted and waits,
// and what was decided. Amounts show only to a reader of payroll.

type Props = {
  isArabic: boolean;
  branchId: string;
  layout: ScreenLayout;
  /** The branch's rules. */
  onOpenRules?: () => void;
  /** The reader's own days may be among them. */
  onChanged: () => void;
};

const keyOf = (one: Overtime) => one.id ?? one.shiftId ?? one.from;

export default function OvertimeTab({
  isArabic,
  branchId,
  layout,
  onOpenRules,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  // Null is the branch's running month, whose name the server knows.
  const [month, setMonth] = useState<string | null>(null);
  const [thisMonth, setThisMonth] = useState<string>();
  const [data, setData] = useState<OvertimeMonth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [approving, setApproving] = useState<Overtime | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const version = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      const mine = quiet ? version.current : ++version.current;
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      try {
        const answer = await apiRequest<OvertimeMonth>(
          `/overtime${query({ branchId, month: month ?? undefined })}`,
        );
        if (mine !== version.current) return;
        setData(answer);
        if (month === null) setThisMonth(answer.month);
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine === version.current)
          setError(
            payExtraError(
              reason,
              isArabic,
              isArabic
                ? "تعذر تحميل العمل الإضافي."
                : "Could not load the overtime.",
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
  useAutoRefresh(() => load(true), {
    enabled: !loading && approving === null && busy === null,
  });

  async function changed() {
    onChanged();
    await load();
  }

  async function send(day: Overtime, path: string, body: object, done: string) {
    setBusy(keyOf(day));
    try {
      await apiRequest(path, { method: "POST", body });
      notify(done, { tone: "success" });
    } catch (reason) {
      notify(
        payExtraError(
          reason,
          isArabic,
          p("تعذر تنفيذ العملية.", "Could not do that."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusy(null);
      await changed();
    }
  }

  const named = (day: Overtime) =>
    p(
      `إضافي ${day.employee.name} يوم ${workDay(day.workDate, true)}`,
      `${day.employee.name}'s overtime of ${workDay(day.workDate, false)}`,
    );

  async function reject(day: Overtime) {
    if (!day.shiftId) return;
    const note = await askText({
      title: p(`رفض ${named(day)}؟`, `Reject ${named(day)}?`),
      label: p("السبب", "Reason"),
      required: true,
      maxLength: 500,
      tone: "danger",
      confirmLabel: p("رفض", "Reject"),
    });
    if (note === null) return;
    if (note.trim().length < 3) {
      notify(
        p(
          "اكتب السبب في ثلاثة أحرف على الأقل.",
          "Write a reason of at least three letters.",
        ),
        { tone: "error" },
      );
      return;
    }
    await send(
      day,
      `/overtime/shifts/${encodeURIComponent(day.shiftId)}/reject`,
      { note: note.trim() },
      p("رُفض الإضافي.", "Overtime rejected."),
    );
  }

  async function undo(day: Overtime) {
    if (!day.id) return;
    const yes = await askConfirm({
      title: p(
        `التراجع عن القرار في ${named(day)}؟`,
        `Take back the decision on ${named(day)}?`,
      ),
      message: p(
        "يعود اليوم إلى الانتظار، ويمكن القرار فيه من جديد.",
        "The day waits again and can be decided another way.",
      ),
      confirmLabel: p("تراجع", "Take back"),
    });
    if (!yes) return;
    await send(
      day,
      `/overtime/${encodeURIComponent(day.id)}/undo`,
      {},
      p("عاد اليوم إلى الانتظار.", "The day waits again."),
    );
  }

  const unknown = p("غير معروف", "Unknown");
  const columns: DataTableColumn<Overtime>[] = [
    {
      key: "employee",
      header: p("الموظف", "Employee"),
      cell: (row) => (
        <div className="min-w-0 space-y-1">
          <span className="person-name font-bold">
            <Monogram id={row.employee.id} name={row.employee.name} />
            {row.employee.name}
          </span>
          {row.note && (
            <p
              className={`text-xs ${row.state === "REJECTED" ? "text-rose-700" : "text-slate-500"}`}
            >
              {row.note}
            </p>
          )}
        </div>
      ),
      sortValue: (row) => row.employee.name,
    },
    {
      key: "day",
      header: p("اليوم", "Day"),
      cell: (row) => (
        <div className="space-y-1">
          <p>{workDay(row.workDate, isArabic)}</p>
          <p className="text-xs text-slate-500">
            {row.shiftName}
            {isShown(layout, "columns", "clock") &&
              ` · ${clockText(row, isArabic)}`}
          </p>
        </div>
      ),
      sortValue: (row) => row.workDate,
    },
    {
      key: "minutes",
      header: p("المدة", "Time"),
      cell: (row) => (
        <div className="space-y-1">
          <p className="whitespace-nowrap font-bold tabular-nums">
            {durationText(
              row.state === "APPROVED" ? row.approvedMinutes : row.minutes,
              isArabic,
            )}
          </p>
          {row.state === "APPROVED" && row.approvedMinutes < row.minutes && (
            <p className="text-xs text-slate-500">
              {p(
                `من ${durationText(row.minutes, true)} سجّلها الحضور`,
                `Of ${durationText(row.minutes, false)} counted`,
              )}
            </p>
          )}
          {row.state !== "REJECTED" &&
            isShown(layout, "columns", "dayNight") && (
              <p className="text-xs text-slate-500">
                {dayNightText(row, isArabic)}
              </p>
            )}
          {row.amount !== null && data && (
            <p className="text-xs font-bold tabular-nums">
              {money(row.amount, data.currency, isArabic)}
            </p>
          )}
        </div>
      ),
      sortValue: (row) => row.minutes,
    },
    {
      key: "state",
      header: p("الحالة", "Status"),
      cell: (row) => {
        const slip = isShown(layout, "columns", "payslip")
          ? payslipText(row, isArabic)
          : null;
        const words = OVERTIME_WORDS[row.state];
        return (
          <div className="space-y-1">
            <StatusBadge status={words.symbol} tone={words.tone}>
              {words[isArabic ? "ar" : "en"]}
            </StatusBadge>
            {row.decidedBy && isShown(layout, "columns", "decided") && (
              <p className="text-xs text-slate-500">
                {p("القرار من ", "Decided by ")}
                {row.decidedBy.name ?? unknown}
              </p>
            )}
            {slip && <p className="text-xs text-slate-500">{slip}</p>}
            {row.changed && (
              <p className="text-xs font-bold text-amber-700">
                {p(
                  "تغيّر الحضور بعد القرار. تراجع وقرر من جديد.",
                  "The attendance changed after the decision. Take it back and decide again.",
                )}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: "actions",
      header: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => {
        const running = busy === keyOf(row);
        return (
          <div className="flex flex-wrap justify-end gap-2">
            {row.actions.decide && (
              <>
                <Button
                  disabled={running}
                  onClick={() => setApproving(row)}
                  size="sm"
                >
                  {p("موافقة", "Approve")}
                </Button>
                <Button
                  disabled={running}
                  onClick={() => void reject(row)}
                  size="sm"
                  variant="secondary"
                >
                  {p("رفض", "Reject")}
                </Button>
              </>
            )}
            {row.actions.undo && (
              <Button
                disabled={running}
                onClick={() => void undo(row)}
                size="sm"
                variant="tertiary"
              >
                {p("تراجع", "Take back")}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const shownMonth = month ?? data?.month;
  const before = data && shiftMonth(data.month, -1);
  const figures = data && [
    {
      label: p("تنتظر الموافقة", "Waiting for approval"),
      value: durationText(data.waiting.minutes, isArabic),
      count: data.waiting.count,
    },
    {
      label: p("تمت الموافقة عليها", "Approved"),
      value: durationText(data.approved.minutes, isArabic),
      count: data.approved.count,
    },
    {
      label: p("مرفوضة", "Rejected"),
      value: null,
      count: data.rejected.count,
    },
  ];
  const openRules = onOpenRules && (
    <Button onClick={onOpenRules} variant="secondary">
      {p("فتح الإعدادات", "Open settings")}
    </Button>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthStepper
          isArabic={isArabic}
          month={shownMonth}
          onChange={setMonth}
          thisMonth={thisMonth}
        />
        <div className="flex flex-wrap gap-2">
          {auth.hasPermission("hr.attendance.read") && (
            <Button
              onClick={() => {
                window.location.hash = "#/hr/attendance";
              }}
              size="sm"
              variant="secondary"
            >
              {p("حضور الموظفين", "Staff attendance")}
            </Button>
          )}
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
        </div>
      </div>

      {error && (
        <InlineAlert
          action={
            <Button onClick={() => void load()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={error}
        />
      )}
      {data && !data.enabled && (
        <EmptyState
          action={openRules}
          description={p(
            "لا يُحسب وقت إضافي حتى يُشغَّل. ما تمت الموافقة عليه من قبل يبقى ظاهراً ويدخل الراتب.",
            "No overtime is counted until it is switched on. What was approved before stays listed and is paid.",
          )}
          icon={<AppIcon name="payExtras" variant="tile" />}
          title={p(
            "العمل الإضافي متوقف في هذا الفرع",
            "Overtime is off at this branch",
          )}
        />
      )}
      {data && data.enabled && data.templatesWithOvertime === 0 && (
        <Notice
          action={
            auth.hasPermission("hr.shifts.manage") && (
              <Button
                onClick={() => {
                  window.location.hash = "#/hr/shifts";
                }}
                size="sm"
                variant="secondary"
              >
                {p("فتح قوالب الورديات", "Open the shift templates")}
              </Button>
            )
          }
          message={p(
            "لا توجد وردية يُحسب لها الإضافي في هذا الفرع. شغّل «يُحسب العمل الإضافي» في قالب الوردية.",
            "No shift of this branch counts overtime. Switch on “Overtime counts” in a shift template.",
          )}
        />
      )}
      {data && before && data.waitingBefore > 0 && (
        <Notice
          action={
            <Button
              onClick={() => setMonth(before)}
              size="sm"
              variant="secondary"
            >
              {p("عرضها", "Show them")}
            </Button>
          }
          message={p(
            `أيام تنتظر الموافقة من ${monthText(before, true)}: ${data.waitingBefore}. وافق عليها قبل حساب راتبه.`,
            `Days waiting from ${monthText(before, false)}: ${data.waitingBefore}. Decide them before its salary is calculated.`,
          )}
        />
      )}

      {figures && isShown(layout, "columns", "figures") && (
        <Panel>
          <dl className="flex flex-wrap gap-x-10 gap-y-4">
            {figures.map((one) => (
              <div key={one.label}>
                <dt className="text-sm text-slate-500">{one.label}</dt>
                <dd className="text-xl font-black tabular-nums">
                  {one.value ?? one.count}
                </dd>
                {one.value !== null && (
                  <dd className="text-xs text-slate-500">
                    {p(`الأيام: ${one.count}`, `Days: ${one.count}`)}
                  </dd>
                )}
              </div>
            ))}
          </dl>
        </Panel>
      )}

      {/* After a failed load the message above says it all: nothing is known to be missing. */}
      {(data || loading) && (
        <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
          <DataTable
            columns={columns}
            empty={
              <EmptyState
                description={p(
                  "يظهر هنا كل يوم انصرف فيه موظف بعد نهاية وردية تسمح بالإضافي.",
                  "Every day somebody left after the end of a shift that allows overtime shows here.",
                )}
                icon={<AppIcon name="payExtras" variant="tile" />}
                title={p("لا يوجد عمل إضافي", "No overtime")}
              />
            }
            isArabic={isArabic}
            label={p("العمل الإضافي", "Overtime")}
            loading={loading}
            rowKey={keyOf}
            rows={data?.items ?? []}
          />
        </div>
      )}

      {approving && (
        <ApproveOvertimeModal
          day={approving}
          isArabic={isArabic}
          onClose={() => setApproving(null)}
          onSaved={(minutes) => {
            setApproving(null);
            notify(
              p(
                `تمت الموافقة على ${durationText(minutes, true)}.`,
                `${durationText(minutes, false)} approved.`,
              ),
              { tone: "success" },
            );
            void changed();
          }}
        />
      )}
    </div>
  );
}
