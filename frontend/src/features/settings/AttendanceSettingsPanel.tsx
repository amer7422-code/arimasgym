import { Stepper } from "../../shared/ui/Stepper";
import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { AppIcon } from "../../shared/ui/AppIcon";
import { AlertCircle, CheckCircle2, Save } from "../../shared/ui/solidGlyphs";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  errorText,
  orderedWeekdays,
  query,
  weekdayName,
  type AttendanceSettings,
} from "../hr/hrShared";

// SET-ATT-01: Settings → Staff and access → Attendance and shifts (hr.shifts.manage, branch scope). Each branch keeps
// its own grace minutes and first day of the week (attendance_settings, one row per branch; a missing row is the
// server's defaults: 10, 10, Saturday). The server already had GET/PUT /hr/shifts/settings; only the screen was
// missing, so the attendance page showed the values without a way to change them. No database change.
//
// Linked to the rest of HR: the attendance records judge late and early leave with these minutes, the planner and
// rotation start their week on this day, and the buttons open shift templates, leave and shift requests.
//
// SHIFT-SWAP-01 adds the branch's limits of permits (empty = no limit) and how long before the shift a swap is asked for.

export type AttendanceSettingsLink =
  | "shiftTemplates"
  | "staffLeaves"
  | "shiftRequests";

type Props = {
  isArabic: boolean;
  onOpen?: (link: AttendanceSettingsLink) => void;
};
type Draft = {
  lateGraceMinutes: string;
  earlyLeaveGraceMinutes: string;
  weekStartsOn: number;
  permitMaxMinutes: string;
  permitsPerMonth: string;
  swapNoticeHours: string;
};
type LimitKey = "permitMaxMinutes" | "permitsPerMonth" | "swapNoticeHours";

const MAX_MINUTES = 120;

export default function AttendanceSettingsPanel({ isArabic, onOpen }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [branchId, setBranchId] = useState<string | null>(
    auth.branchId ?? auth.branches[0]?.id ?? null,
  );
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!branchId) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    setSaved(false);
    setDraft(null);
    apiRequest<AttendanceSettings>(`/hr/shifts/settings${query({ branchId })}`)
      .then((loaded) => {
        if (active) setDraft(toDraft(loaded));
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            errorText(
              reason,
              pick(
                "تعذر تحميل إعدادات الحضور.",
                "Could not load the attendance settings.",
              ),
            ),
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [branchId]);

  const limits: {
    key: LimitKey;
    label: string;
    help: string;
    min: number;
    max: number;
    optional: boolean;
  }[] = [
    {
      key: "permitMaxMinutes",
      label: pick("أطول إذن (دقائق)", "Longest permit (minutes)"),
      help: pick(
        "اتركه فارغاً إن لم يكن له حد.",
        "Leave it empty for no limit.",
      ),
      min: 5,
      max: 720,
      optional: true,
    },
    {
      key: "permitsPerMonth",
      label: pick("أذونات كل موظف في الشهر", "Permits a person a month"),
      help: pick(
        "اتركه فارغاً إن لم يكن له حد. ما يكتبه المدير لا يُمنع.",
        "Leave it empty for no limit. A manager can still write more.",
      ),
      min: 0,
      max: 31,
      optional: true,
    },
    {
      key: "swapNoticeHours",
      label: pick("مهلة طلب التبديل (ساعات)", "Notice for a swap (hours)"),
      help: pick(
        "أقل وقت بين طلب التبديل وبداية الوردية.",
        "The least time between asking and the start of the shift.",
      ),
      min: 0,
      max: 336,
      optional: false,
    },
  ];

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
    setSaved(false);
  }

  async function save() {
    if (!draft || !branchId) return;
    const late = minutes(draft.lateGraceMinutes);
    const early = minutes(draft.earlyLeaveGraceMinutes);
    if (late === null || early === null) {
      setError(
        pick(
          `اكتب عدد الدقائق من 0 إلى ${MAX_MINUTES}.`,
          `Enter minutes from 0 to ${MAX_MINUTES}.`,
        ),
      );
      return;
    }
    const wrong = limits.find(
      (limit) => limitValue(draft[limit.key], limit) === undefined,
    );
    if (wrong) {
      setError(
        pick(
          `${wrong.label}: اكتب رقماً من ${wrong.min} إلى ${wrong.max}.`,
          `${wrong.label}: enter a number from ${wrong.min} to ${wrong.max}.`,
        ),
      );
      return;
    }
    const [longest, monthly, notice] = limits.map(
      (limit) => limitValue(draft[limit.key], limit) ?? null,
    );
    setSaving(true);
    setError(null);
    try {
      const body = {
        branchId,
        lateGraceMinutes: late,
        earlyLeaveGraceMinutes: early,
        weekStartsOn: draft.weekStartsOn,
        permitMaxMinutes: longest,
        permitsPerMonth: monthly,
        swapNoticeHours: notice ?? 0,
      };
      setDraft(
        toDraft(
          await apiRequest<AttendanceSettings>("/hr/shifts/settings", {
            method: "PUT",
            body,
          }),
        ),
      );
      setSaved(true);
    } catch (reason) {
      setError(
        errorText(
          reason,
          pick(
            "تعذر حفظ إعدادات الحضور.",
            "Could not save the attendance settings.",
          ),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const branchName = auth.branches.find((b) => b.id === branchId)?.name ?? "";

  return (
    <section
      aria-labelledby="attendance-settings"
      className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon
          className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl"
          iconClassName="h-5 w-5"
          name="staffAttendance"
          variant="badge"
        />
        <div>
          <h2 className="text-lg font-black" id="attendance-settings">
            {pick("الحضور والورديات", "Attendance and shifts")}
          </h2>
          <p className="text-sm text-slate-500">
            {pick(
              "لكل فرع إعداداته. تُطبق على سجلات الحضور والجدول الأسبوعي من الآن.",
              "Each branch has its own. They apply to attendance records and the weekly planner from now on.",
            )}
          </p>
        </div>
      </header>

      {auth.branches.length > 1 && (
        <label className="block max-w-xs text-sm">
          <span className="mb-1 block font-bold">
            {pick("الفرع", "Branch")}
          </span>
          <select
            className="form-control w-full"
            name="branchId"
            onChange={(e) => setBranchId(e.target.value)}
            value={branchId ?? ""}
          >
            {auth.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {!branchId && (
        <p className="text-sm text-slate-500">
          {pick("اختر فرعاً أولاً.", "Choose a branch first.")}
        </p>
      )}
      {loading && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          {pick("جارٍ التحميل…", "Loading…")}
        </p>
      )}
      {error && (
        <p
          className="flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800"
          role="alert"
        >
          <AlertCircle className="h-4 w-4" />
          {error}
        </p>
      )}

      {draft && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="block font-bold">
                {pick("مهلة التأخير (دقائق)", "Late grace (minutes)")}
              </span>
              <span className="mb-1 block text-xs text-slate-500">
                {pick(
                  "بعد بداية الوردية بهذه الدقائق يُحسب الدخول تأخيراً.",
                  "Clocking in later than this after the shift starts counts as late.",
                )}
              </span>
              <Stepper>
                <input
                  className="form-control w-full tabular-nums"
                  inputMode="numeric"
                  max={MAX_MINUTES}
                  min={0}
                  name="lateGraceMinutes"
                  onChange={(e) => change("lateGraceMinutes", e.target.value)}
                  type="number"
                  value={draft.lateGraceMinutes}
                />
              </Stepper>
            </label>
            <label className="block text-sm">
              <span className="block font-bold">
                {pick(
                  "مهلة الخروج المبكر (دقائق)",
                  "Early leave grace (minutes)",
                )}
              </span>
              <span className="mb-1 block text-xs text-slate-500">
                {pick(
                  "الخروج قبل نهاية الوردية بأكثر من هذه الدقائق يُحسب خروجاً مبكراً.",
                  "Clocking out more than this before the shift ends counts as leaving early.",
                )}
              </span>
              <Stepper>
                <input
                  className="form-control w-full tabular-nums"
                  inputMode="numeric"
                  max={MAX_MINUTES}
                  min={0}
                  name="earlyLeaveGraceMinutes"
                  onChange={(e) =>
                    change("earlyLeaveGraceMinutes", e.target.value)
                  }
                  type="number"
                  value={draft.earlyLeaveGraceMinutes}
                />
              </Stepper>
            </label>
          </div>
          <label className="block max-w-xs text-sm">
            <span className="block font-bold">
              {pick("أول يوم في الأسبوع", "First day of the week")}
            </span>
            <span className="mb-1 block text-xs text-slate-500">
              {pick(
                "يبدأ به الجدول الأسبوعي والتدوير.",
                "The weekly planner and rotation start on it.",
              )}
            </span>
            <select
              className="form-control w-full"
              name="weekStartsOn"
              onChange={(e) => change("weekStartsOn", Number(e.target.value))}
              value={draft.weekStartsOn}
            >
              {orderedWeekdays(6).map((day) => (
                <option key={day} value={day}>
                  {weekdayName(day, isArabic)}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <h3 className="font-extrabold">
              {pick("تبديل الورديات والأذونات", "Shift swaps and permits")}
            </h3>
            <div className="grid gap-4 sm:grid-cols-3">
              {limits.map((limit) => (
                <label className="block text-sm" key={limit.key}>
                  <span className="block font-bold">{limit.label}</span>
                  <span className="mb-1 block text-xs text-slate-500">
                    {limit.help}
                  </span>
                  <Stepper>
                    <input
                      className="form-control w-full tabular-nums"
                      inputMode="numeric"
                      max={limit.max}
                      min={limit.min}
                      name={limit.key}
                      onChange={(e) => change(limit.key, e.target.value)}
                      placeholder={
                        limit.optional ? pick("بلا حد", "No limit") : undefined
                      }
                      type="number"
                      value={draft[limit.key]}
                    />
                  </Stepper>
                </label>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              className="primary-button"
              disabled={saving}
              onClick={() => void save()}
              type="button"
            >
              {saving ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {pick("حفظ", "Save")}
            </button>
            {saved && (
              <span
                className="flex items-center gap-1 text-sm text-emerald-700"
                role="status"
              >
                <CheckCircle2 className="h-4 w-4" />
                {pick(
                  `حُفظت إعدادات ${branchName}.`,
                  `Saved for ${branchName}.`,
                )}
              </span>
            )}
          </div>
        </div>
      )}

      {onOpen && (
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          {auth.hasPermission("hr.shifts.read") && (
            <button
              className="secondary-button"
              onClick={() => onOpen("shiftTemplates")}
              type="button"
            >
              <AppIcon
                className="grid h-5 w-5 place-items-center"
                iconClassName="h-4 w-4"
                name="shiftTemplates"
              />
              {pick("قوالب الورديات", "Shift templates")}
            </button>
          )}
          {auth.hasPermission("hr.leaves.read") && (
            <button
              className="secondary-button"
              onClick={() => onOpen("staffLeaves")}
              type="button"
            >
              <AppIcon
                className="grid h-5 w-5 place-items-center"
                iconClassName="h-4 w-4"
                name="staffLeaves"
              />
              {pick("الإجازات وأنواعها", "Leave and leave types")}
            </button>
          )}
          {[
            "hr.requests.create",
            "hr.swaps.approve",
            "hr.permits.approve",
          ].some((p) => auth.hasPermission(p)) && (
            <button
              className="secondary-button"
              onClick={() => onOpen("shiftRequests")}
              type="button"
            >
              <AppIcon
                className="grid h-5 w-5 place-items-center"
                iconClassName="h-4 w-4"
                name="shiftRequests"
              />
              {pick("طلبات الورديات", "Shift requests")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function toDraft(s: AttendanceSettings): Draft {
  return {
    lateGraceMinutes: String(s.lateGraceMinutes),
    earlyLeaveGraceMinutes: String(s.earlyLeaveGraceMinutes),
    weekStartsOn: s.weekStartsOn,
    permitMaxMinutes: s.permitMaxMinutes?.toString() ?? "",
    permitsPerMonth: s.permitsPerMonth?.toString() ?? "",
    swapNoticeHours: String(s.swapNoticeHours),
  };
}

/** The number, null when an optional one is empty, or undefined when it is not a number in the range. */
function limitValue(
  value: string,
  limit: { min: number; max: number; optional: boolean },
): number | null | undefined {
  const text = value.trim();
  if (text === "") return limit.optional ? null : undefined;
  if (!/^\d+$/.test(text)) return undefined;
  const n = Number(text);
  return n >= limit.min && n <= limit.max ? n : undefined;
}

function minutes(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const n = Number(value);
  return n >= 0 && n <= MAX_MINUTES ? n : null;
}
