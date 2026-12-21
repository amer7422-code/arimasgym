import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, LockKeyhole, Plus, RefreshCw, RotateCcw, Send, Settings2 } from 'lucide-react';
import { apiRequest, ApiError } from '../../api/client';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { EmptyState, InlineAlert, LoadingState, PageHeader, Panel } from '../../shared/ui/Primitives';

type PeriodStatus = 'OPEN' | 'REVIEW' | 'CLOSED';
type PeriodMode = 'AUTO_DAILY' | 'MANUAL' | 'DISABLED';
type FinancialPeriod = {
  id: string;
  branchId: string;
  name: string;
  startsOn: string;
  endsOn: string;
  status: PeriodStatus;
  closeReason: string | null;
  isAutomated: boolean;
  createdAt: string;
  closedAt: string | null;
  reopenedAt: string | null;
};
type PeriodSettings = { branchId: string; mode: PeriodMode; autoDailyEffectiveFrom: string | null; updatedAt: string | null };
type BranchSchedule = { timezone: string; weeklyHours: { weekday: number; opens: string; closes: string }[]; closures: { startsOn: string; endsOn: string; reason: string }[] };
type ReconciliationPreview = { startsOn: string; endsOn: string; effectiveToExclusive: string; affectedMonths: string[]; overlappingRevisionCount: number; canConfirm: boolean; overlappingRevisions: { id: string; effectiveFrom: string; effectiveTo: string | null }[] };
type OperatingCalendarRevision = {
  id: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  timezone: string;
  source: string;
  reason: string;
  evidenceReference: string | null;
  recordedAt: string;
  weeklyHours: Array<unknown>;
  closures: Array<unknown>;
};
type MonthEndCompleteness = { branchId: string; year: number; month: number; eligible: boolean; alreadyFinalized: boolean; expectedOperatingDateCount: number | null; missingExpectedDates: string[]; nonClosedPeriodIds: string[]; pendingJournalDrafts: number; reasons: string[] };
type ActionKind = 'review' | 'close' | 'reopen';
type Props = {
  isArabic: boolean;
  branchId: string;
  branchName: string;
  currency: string;
  canManageSettings: boolean;
  canCreate: boolean;
  canReview: boolean;
  canClose: boolean;
  canReopen: boolean;
};

const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const today = () => localDate(new Date());
const yesterday = () => { const date = new Date(); date.setDate(date.getDate() - 1); return localDate(date); };
const previousMonthRange = () => { const now = new Date(); const lastOfPrevious = new Date(now.getFullYear(), now.getMonth(), 0); const firstOfPrevious = new Date(lastOfPrevious.getFullYear(), lastOfPrevious.getMonth(), 1); return { startsOn: localDate(firstOfPrevious), endsOn: localDate(lastOfPrevious) }; };
const errorText = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;
const inclusiveEndDate = (exclusiveEnd: string) => {
  const date = new Date(`${exclusiveEnd.slice(0, 10)}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
};
const dateText = (value: string, isArabic: boolean) => {
  const date = value.length === 10 ? new Date(`${value}T12:00:00`) : new Date(value);
  return date.toLocaleDateString(isArabic ? 'ar-EG' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
};

export default function FinancialPeriodsPage({
  isArabic, branchId, branchName, currency, canManageSettings, canCreate, canReview, canClose, canReopen,
}: Props) {
  const [periods, setPeriods] = useState<FinancialPeriod[]>([]);
  const [settings, setSettings] = useState<PeriodSettings>({ branchId, mode: 'MANUAL', autoDailyEffectiveFrom: null, updatedAt: null });
  const [modeDraft, setModeDraft] = useState<PeriodMode>('MANUAL');
  const [autoDailyEffectiveFrom, setAutoDailyEffectiveFrom] = useState(today);
  const [inspectionMonth, setInspectionMonth] = useState(today().slice(0, 7));
  const [completeness, setCompleteness] = useState<MonthEndCompleteness | null>(null);
  const [calendarHistory, setCalendarHistory] = useState<OperatingCalendarRevision[]>([]);
  const [reconciliationStartsOn, setReconciliationStartsOn] = useState(previousMonthRange().startsOn);
  const [reconciliationEndsOn, setReconciliationEndsOn] = useState(previousMonthRange().endsOn);
  const [reconciliationTimezone, setReconciliationTimezone] = useState('');
  const [weeklyHoursJson, setWeeklyHoursJson] = useState('');
  const [closuresJson, setClosuresJson] = useState('');
  const [evidenceReference, setEvidenceReference] = useState('');
  const [reconciliationReason, setReconciliationReason] = useState('');
  const [reconciliationPreview, setReconciliationPreview] = useState<ReconciliationPreview | null>(null);
  const [reconciliationConfirmed, setReconciliationConfirmed] = useState(false);
  const [name, setName] = useState('');
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState(today);
  const [actionTarget, setActionTarget] = useState<{ id: string; kind: ActionKind } | null>(null);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const requestVersion = useRef(0);
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;

  const t = {
    title: isArabic ? 'الفترات المالية' : 'Financial periods',
    description: isArabic ? 'إدارة دورات الترحيل المالي ومراجعتها وإغلاقها حسب سياسة الفرع.' : 'Manage, review and close posting periods according to this branch policy.',
    settings: isArabic ? 'سياسة الفترات المالية' : 'Financial period policy',
    mode: isArabic ? 'نمط التشغيل' : 'Operating mode',
    activationDate: isArabic ? 'تاريخ بدء التشغيل التلقائي' : 'Automatic operation starts on',
    activationHelp: isArabic ? 'لن تُنشأ فترات تلقائية قبل هذا التاريخ. لا يمكن استخدامه لإثبات تاريخ سابق.' : 'Automated periods will not be created before this date. Past dates require audited reconciliation.',
    manual: isArabic ? 'يدوي' : 'Manual',
    automatic: isArabic ? 'تلقائي يومي' : 'Automatic daily',
    disabled: isArabic ? 'تعطيل شرط الفترة' : 'Disable period gate',
    manualDescription: isArabic ? 'ينشئ المستخدمون الفترات يدوياً، ويمكن أن تكون أسبوعية أو شهرية أو بنطاق مخصص.' : 'Authorized users create weekly, monthly or custom date ranges.',
    automaticDescription: isArabic ? 'يفتح النظام فترة يومية عند بداية دوام الفرع ويغلقها عند نهاية آخر فترة دوام.' : 'A daily period opens during branch hours and closes at the final scheduled closing boundary.',
    disabledDescription: isArabic ? 'يسمح بالترحيل دون اشتراط فترة مفتوحة. تبقى السجلات التاريخية محفوظة.' : 'Posting no longer requires an open period. Historical records remain unchanged.',
    save: isArabic ? 'حفظ الإعدادات' : 'Save settings',
    periods: isArabic ? 'سجل الفترات' : 'Period register',
    create: isArabic ? 'إنشاء فترة يدوية' : 'Create manual period',
    name: isArabic ? 'اسم الفترة' : 'Period name',
    starts: isArabic ? 'من تاريخ' : 'Starts on',
    ends: isArabic ? 'إلى تاريخ' : 'Ends on',
    createAction: isArabic ? 'إنشاء الفترة' : 'Create period',
    open: isArabic ? 'مفتوحة' : 'Open',
    review: isArabic ? 'قيد المراجعة' : 'In review',
    closed: isArabic ? 'مغلقة' : 'Closed',
    automated: isArabic ? 'آلية' : 'Automated',
    manualTag: isArabic ? 'يدوية' : 'Manual',
    submitReview: isArabic ? 'إرسال للمراجعة' : 'Submit for review',
    close: isArabic ? 'إغلاق الفترة' : 'Close period',
    reopen: isArabic ? 'إعادة فتح' : 'Reopen',
    reason: isArabic ? 'سبب الإجراء' : 'Reason for this action',
    confirm: isArabic ? 'تأكيد الإجراء' : 'Confirm action',
    cancel: isArabic ? 'إلغاء' : 'Cancel',
    empty: isArabic ? 'لا توجد فترات مالية لهذا الفرع بعد.' : 'There are no financial periods for this branch yet.',
    loading: isArabic ? 'جارٍ تحميل الفترات المالية…' : 'Loading financial periods…',
    retry: isArabic ? 'إعادة المحاولة' : 'Retry',
    saved: isArabic ? 'تم حفظ إعدادات الفترات المالية.' : 'Financial period settings saved.',
    created: isArabic ? 'تم إنشاء الفترة المالية.' : 'Financial period created.',
    updated: isArabic ? 'تم تحديث حالة الفترة المالية.' : 'Financial period status updated.',
    completeness: isArabic ? 'فحص اكتمال الإقفال الشهري' : 'Month-end completeness check',
    calendarHistory: isArabic ? 'سجل تقويم التشغيل التاريخي' : 'Operating calendar history',
    reconcile: isArabic ? 'إضافة إثبات تاريخي للتقويم' : 'Reconcile historical calendar evidence',
    reconcileWarning: isArabic ? 'أدخل بيانات مثبتة من سجلات تاريخية موثوقة فقط. الإعدادات الحالية لا تثبت جدول التشغيل السابق.' : 'Enter only data supported by reliable historical records. Current settings do not prove the past operating schedule.',
    weeklyHours: isArabic ? 'فترات الدوام الأسبوعية بصيغة JSON' : 'Weekly intervals (JSON)',
    weeklyHoursHelp: isArabic ? 'اليوم من 0 للأحد إلى 6 للسبت، والدقائق من بداية اليوم. [] تعني أن الفرع مفتوح طوال الوقت.' : 'Weekday 0 is Sunday through 6 Saturday; minutes are from midnight. [] means always open.',
    closuresJson: isArabic ? 'الإغلاقات التاريخية بصيغة JSON' : 'Historical closures (JSON)',
    closuresHelp: isArabic ? 'كل عنصر يحتوي startsOn وendsOn وreason، بالتواريخ المحلية للفرع.' : 'Each item has startsOn, endsOn and reason, using branch-local dates.',
    evidenceReference: isArabic ? 'مرجع المستند أو الدليل' : 'Document or evidence reference',
    reconciliationReason: isArabic ? 'سبب المصالحة' : 'Reconciliation reason',
    previewReconciliation: isArabic ? 'معاينة التأثير' : 'Preview impact',
    confirmReconciliation: isArabic ? 'تأكيد تسجيل الإثبات' : 'Confirm evidence record',
    reconciliationConfirmation: isArabic ? 'أؤكد أن البيانات أعلاه مدعومة بمستندات تاريخية وأنها تخص الفترة المحددة.' : 'I confirm these values are supported by historical evidence for the selected date range.',
    reconciliationReady: isArabic ? 'لا توجد نسخ متداخلة؛ يمكن تسجيل الإثبات بعد التأكيد.' : 'No overlapping revisions; the evidence can be recorded after confirmation.',
    reconciliationBlocked: isArabic ? 'تتداخل هذه الفترة مع نسخ تقويم موجودة. لا يمكن تسجيلها.' : 'This range overlaps existing calendar revisions and cannot be recorded.',
    affectedMonths: isArabic ? 'الأشهر المتأثرة' : 'Affected months',
    overlaps: isArabic ? 'النسخ المتداخلة' : 'Overlapping revisions',
    reconciled: isArabic ? 'تم تسجيل الإثبات التاريخي ومراجعته.' : 'Historical calendar evidence was recorded.',
    invalidJson: isArabic ? 'يجب أن تكون بيانات الدوام والإغلاقات مصفوفتَي JSON صحيحتين.' : 'Weekly intervals and closures must be valid JSON arrays.',
    noCalendarHistory: isArabic ? 'لا توجد نسخ تاريخية موثقة لتقويم التشغيل.' : 'No recorded operating calendar revisions yet.',
    effective: isArabic ? 'فترة السريان' : 'Effective range',
    ongoing: isArabic ? 'مستمر' : 'Ongoing',
    noEffectiveDates: isArabic ? 'تم استبدال هذه النسخة قبل بدء سريانها' : 'Superseded before becoming effective',
    timezone: isArabic ? 'المنطقة الزمنية' : 'Timezone',
    source: isArabic ? 'المصدر' : 'Source',
    intervals: isArabic ? 'فترات الدوام الأسبوعية' : 'Weekly intervals',
    closures: isArabic ? 'الإغلاقات' : 'Closures',
    evidence: isArabic ? 'مرجع الإثبات' : 'Evidence reference',
    recorded: isArabic ? 'وقت التسجيل' : 'Recorded at',
    inspect: isArabic ? 'فحص الشهر' : 'Inspect month',
    eligible: isArabic ? 'الأدلة مكتملة لهذا الشهر.' : 'Evidence is complete for this month.',
    blocked: isArabic ? 'لا يمكن الإقفال بعد.' : 'Month-end finalization is blocked.',
    expectedDays: isArabic ? 'أيام التشغيل المتوقعة' : 'Expected operating days',
    missingDays: isArabic ? 'أيام تفتقد فترة يومية مغلقة' : 'Dates missing a closed daily period',
    nonClosed: isArabic ? 'فترات غير مغلقة' : 'Non-closed periods',
    pendingJournals: isArabic ? 'مسودات قيود بانتظار الإجراء' : 'Pending journal drafts',
    blockerLabels: {
      AUTO_DAILY_NOT_ENABLED: isArabic ? 'التشغيل التلقائي غير مفعّل.' : 'Automatic daily mode is not enabled.',
      AUTO_DAILY_EFFECTIVE_DATE_MISSING: isArabic ? 'تاريخ بداية التشغيل التلقائي غير موثق.' : 'Automatic activation date is not recorded.',
      PARTIAL_ACTIVATION_MONTH: isArabic ? 'شهر التفعيل جزئي ولا يمكن إقفاله تلقائياً.' : 'The activation month is partial and cannot be finalized automatically.',
      OPERATING_CALENDAR_COVERAGE_GAP: isArabic ? 'يوجد نقص في تغطية تاريخ تقويم التشغيل.' : 'Operating calendar history has a coverage gap.',
      MISSING_OR_AMBIGUOUS_AUTOMATED_DAILY_PERIOD: isArabic ? 'توجد أيام تشغيل دون فترة يومية آلية مغلقة واحدة بالضبط.' : 'An operating date lacks exactly one closed automated daily period.',
      NON_CLOSED_FINANCIAL_PERIOD: isArabic ? 'توجد فترات مالية مفتوحة أو قيد المراجعة.' : 'One or more financial periods are not closed.',
      PENDING_MANUAL_JOURNAL_DRAFTS: isArabic ? 'توجد قيود يدوية مرسلة أو معتمدة لم تُحسم.' : 'Submitted or approved manual journal drafts remain pending.',
    } as Record<string, string>,
  };

  const load = useCallback(async (quiet = false) => {
    if (!branchId) return;
    const version = quiet ? requestVersion.current : ++requestVersion.current;
    if (!quiet) { setLoading(true); setError(null); }
    try {
      const [nextPeriods, nextSettings, nextCalendarHistory, branchSchedule] = await Promise.all([
        apiRequest<FinancialPeriod[]>(`/finance/periods?branchId=${encodeURIComponent(branchId)}`),
        apiRequest<PeriodSettings>(`/finance/periods/settings/${encodeURIComponent(branchId)}`),
        apiRequest<OperatingCalendarRevision[]>(`/finance/periods/calendar-history/${encodeURIComponent(branchId)}`),
        apiRequest<BranchSchedule>(`/branches/${encodeURIComponent(branchId)}/schedule`),
      ]);
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setPeriods(nextPeriods);
      setSettings(nextSettings);
      setCalendarHistory(nextCalendarHistory);
      setReconciliationTimezone(branchSchedule.timezone);
      setModeDraft(nextSettings.mode);
      if (nextSettings.autoDailyEffectiveFrom) setAutoDailyEffectiveFrom(nextSettings.autoDailyEffectiveFrom.slice(0, 10));
    } catch (e) {
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setError(errorText(e, isArabic ? 'تعذر تحميل الفترات المالية.' : 'Could not load financial periods.'));
    } finally {
      if (!quiet && version === requestVersion.current && activeBranch.current === branchId) setLoading(false);
    }
  }, [branchId, isArabic]);

  useEffect(() => {
    activeBranch.current = branchId;
    requestVersion.current += 1;
    setPeriods([]);
    setSettings({ branchId, mode: 'MANUAL', autoDailyEffectiveFrom: null, updatedAt: null });
    setModeDraft('MANUAL');
    setAutoDailyEffectiveFrom(today());
    setInspectionMonth(today().slice(0, 7));
    setCompleteness(null);
    setCalendarHistory([]);
    const defaultRange = previousMonthRange();
    setReconciliationStartsOn(defaultRange.startsOn);
    setReconciliationEndsOn(defaultRange.endsOn);
    setReconciliationTimezone('');
    setWeeklyHoursJson('');
    setClosuresJson('');
    setEvidenceReference('');
    setReconciliationReason('');
    setReconciliationPreview(null);
    setReconciliationConfirmed(false);
    setActionTarget(null);
    setReason('');
    void load();
  }, [branchId, load]);

  useAutoRefresh(() => load(true), { enabled: !loading && !busy && Boolean(branchId) });

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try { await action(); }
    catch (e) { setError(errorText(e, isArabic ? 'تعذر تنفيذ العملية.' : 'The operation failed.')); }
    finally { setBusy(false); }
  }

  async function saveSettings() {
    const needsActivationDate = modeDraft === 'AUTO_DAILY' && !settings.autoDailyEffectiveFrom;
    if (!canManageSettings || (modeDraft === settings.mode && !needsActivationDate)) return;
    await run(async () => {
      const saved = await apiRequest<PeriodSettings>(`/finance/periods/settings/${encodeURIComponent(branchId)}`, {
        method: 'PUT', body: { mode: modeDraft, ...(modeDraft === 'AUTO_DAILY' && !settings.autoDailyEffectiveFrom ? { effectiveFrom: autoDailyEffectiveFrom } : {}) },
      });
      setSettings(saved);
      setModeDraft(saved.mode);
      setNotice(t.saved);
      await load(true);
    });
  }


  async function inspectMonthEnd() {
    const [year, month] = inspectionMonth.split('-').map(Number);
    if (!year || !month) return;
    await run(async () => {
      const result = await apiRequest<MonthEndCompleteness>(
        `/finance/periods/month-end/${encodeURIComponent(branchId)}/completeness?year=${year}&month=${month}`,
      );
      setCompleteness(result);
    });
  }


  function buildReconciliationPayload(confirmed: boolean) {
    let weeklyHours: unknown;
    let closures: unknown;
    try {
      weeklyHours = JSON.parse(weeklyHoursJson);
      closures = JSON.parse(closuresJson);
    } catch {
      throw new Error(t.invalidJson);
    }
    if (!Array.isArray(weeklyHours) || !Array.isArray(closures)) throw new Error(t.invalidJson);
    return {
      startsOn: reconciliationStartsOn,
      endsOn: reconciliationEndsOn,
      timezone: reconciliationTimezone,
      weeklyHours,
      closures,
      evidenceReference: evidenceReference.trim(),
      reason: reconciliationReason.trim(),
      confirmed,
    };
  }

  async function previewCalendarReconciliation() {
    await run(async () => {
      const payload = buildReconciliationPayload(false);
      const result = await apiRequest<ReconciliationPreview>(
        `/finance/periods/calendar-history/${encodeURIComponent(branchId)}/reconciliation/preview`,
        { method: 'POST', body: payload },
      );
      setReconciliationPreview(result);
      setReconciliationConfirmed(false);
    });
  }

  async function confirmCalendarReconciliation() {
    if (!reconciliationPreview?.canConfirm || !reconciliationConfirmed) return;
    await run(async () => {
      const payload = buildReconciliationPayload(true);
      await apiRequest<OperatingCalendarRevision>(
        `/finance/periods/calendar-history/${encodeURIComponent(branchId)}/reconciliation/confirm`,
        { method: 'POST', body: payload },
      );
      setReconciliationPreview(null);
      setReconciliationConfirmed(false);
      setEvidenceReference('');
      setReconciliationReason('');
      setNotice(t.reconciled);
      await load(true);
    });
  }

  async function createPeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCreate || name.trim().length < 2 || !startsOn || !endsOn || endsOn < startsOn) return;
    await run(async () => {
      await apiRequest<FinancialPeriod>('/finance/periods', {
        method: 'POST', body: { branchId, name: name.trim(), startsOn, endsOn },
      });
      setName('');
      setNotice(t.created);
      await load(true);
    });
  }

  async function performAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!actionTarget || reason.trim().length < 2) return;
    const { id, kind } = actionTarget;
    const route = kind === 'review' ? 'review' : kind === 'close' ? 'close' : 'reopen';
    await run(async () => {
      await apiRequest<FinancialPeriod>(`/finance/periods/${id}/${route}`, {
        method: 'POST', body: { reason: reason.trim() },
      });
      setActionTarget(null);
      setReason('');
      setNotice(t.updated);
      await load(true);
    });
  }

  const statusLabel = (status: PeriodStatus) => status === 'OPEN' ? t.open : status === 'REVIEW' ? t.review : t.closed;
  const modeDescription = modeDraft === 'AUTO_DAILY' ? t.automaticDescription : modeDraft === 'DISABLED' ? t.disabledDescription : t.manualDescription;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="FINANCE" title={t.title} description={`${branchName} · ${currency}`} />
      {error && <InlineAlert message={error} action={<button className="font-bold underline" onClick={() => void load()} type="button">{t.retry}</button>} />}
      {notice && <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800" role="status">{notice}</p>}
      {loading && <LoadingState label={t.loading} />}

      {!loading && canManageSettings && <Panel>
        <div className="flex items-center gap-2"><Settings2 className="h-5 w-5 text-slate-500" /><h2 className="font-extrabold">{t.settings}</h2></div>
        <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(12rem,16rem)_1fr] sm:items-end">
          <label className="space-y-1 text-sm font-semibold">
            <span>{t.mode}</span>
            <select className="form-control" disabled={busy} value={modeDraft} onChange={(event) => { const next = event.target.value as PeriodMode; setModeDraft(next); if (next === 'AUTO_DAILY' && settings.mode !== 'AUTO_DAILY') setAutoDailyEffectiveFrom(today()); }}>
              <option value="MANUAL">{t.manual}</option>
              <option value="AUTO_DAILY">{t.automatic}</option>
              <option value="DISABLED">{t.disabled}</option>
            </select>
          </label>
          <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{modeDescription}</div>
          {modeDraft === 'AUTO_DAILY' && !settings.autoDailyEffectiveFrom && <label className="space-y-1 text-sm font-semibold sm:col-span-2"><span>{t.activationDate}</span><input className="form-control" data-testid="auto-daily-effective-from" min={today()} required type="date" value={autoDailyEffectiveFrom} onChange={(event) => setAutoDailyEffectiveFrom(event.target.value)} /><span className="block text-xs font-normal text-slate-500">{t.activationHelp}</span></label>}
        </div>
        <div className="mt-4 flex justify-end">
          <button className="primary-button" disabled={busy || (modeDraft === settings.mode && !(modeDraft === 'AUTO_DAILY' && !settings.autoDailyEffectiveFrom))} onClick={() => void saveSettings()} type="button">{t.save}</button>
        </div>
      </Panel>}


      {!loading && <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2"><CalendarDays className="h-5 w-5 text-slate-500" /><h2 className="font-extrabold">{t.completeness}</h2></div>
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label={t.completeness} className="form-control" type="month" value={inspectionMonth} onChange={(event) => { setInspectionMonth(event.target.value); setCompleteness(null); }} />
            <button className="secondary-button" disabled={busy || !inspectionMonth} onClick={() => void inspectMonthEnd()} type="button">{t.inspect}</button>
          </div>
        </div>
        {completeness && <div className="mt-4 space-y-3" aria-live="polite">
          <p className={completeness.eligible ? 'text-sm font-semibold text-emerald-700' : 'text-sm font-semibold text-amber-700'}>{completeness.alreadyFinalized ? (isArabic ? 'تم إقفال الشهر بالفعل.' : 'This month is already finalized.') : completeness.eligible ? t.eligible : t.blocked}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{t.expectedDays}</p><p className="mt-1 text-lg font-extrabold">{completeness.expectedOperatingDateCount ?? '—'}</p></div>
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{t.nonClosed}</p><p className="mt-1 text-lg font-extrabold">{completeness.nonClosedPeriodIds.length}</p></div>
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{t.pendingJournals}</p><p className="mt-1 text-lg font-extrabold">{completeness.pendingJournalDrafts}</p></div>
          </div>
          {completeness.missingExpectedDates.length > 0 && <div><p className="text-sm font-bold">{t.missingDays}</p><p className="mt-1 text-sm text-slate-600">{completeness.missingExpectedDates.map(date => dateText(date, isArabic)).join('، ')}</p></div>}
          {completeness.reasons.length > 0 && <ul className="list-disc space-y-1 ps-5 text-sm text-slate-600">{completeness.reasons.map(reasonCode => <li key={reasonCode}>{t.blockerLabels[reasonCode] ?? reasonCode}</li>)}</ul>}
        </div>}
      </Panel>}


      {!loading && <Panel>
        <div className="mb-4 flex items-center gap-2"><CalendarDays className="h-5 w-5 text-slate-500" /><h2 className="font-extrabold">{t.calendarHistory}</h2></div>
        {calendarHistory.length === 0 ? <EmptyState>{t.noCalendarHistory}</EmptyState> : <ol className="space-y-3">
          {calendarHistory.map((revision) => (
            <li className="rounded-xl border border-slate-200 p-4" key={revision.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-slate-900">{t.effective}: {revision.effectiveTo && revision.effectiveTo.slice(0, 10) <= revision.effectiveFrom.slice(0, 10) ? t.noEffectiveDates : `${dateText(revision.effectiveFrom, isArabic)} — ${revision.effectiveTo ? dateText(inclusiveEndDate(revision.effectiveTo), isArabic) : t.ongoing}`}</p>
                  <p className="mt-1 text-xs text-slate-500">{t.source}: {revision.source} · {t.timezone}: {revision.timezone}</p>
                  <p className="mt-2 text-sm text-slate-700">{revision.reason}</p>
                  {revision.evidenceReference && <p className="mt-2 break-all text-xs text-slate-500">{t.evidence}: {revision.evidenceReference}</p>}
                </div>
                <div className="flex shrink-0 gap-2 text-xs text-slate-500">
                  <span className="rounded-lg bg-slate-50 px-2 py-1">{t.intervals}: {revision.weeklyHours.length}</span>
                  <span className="rounded-lg bg-slate-50 px-2 py-1">{t.closures}: {revision.closures.length}</span>
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-400">{t.recorded}: {dateText(revision.recordedAt, isArabic)}</p>
            </li>
          ))}
        </ol>}
      </Panel>}


      {!loading && canManageSettings && <Panel>
        <div className="mb-3 flex items-center gap-2"><Settings2 className="h-5 w-5 text-slate-500" /><h2 className="font-extrabold">{t.reconcile}</h2></div>
        <p className="mb-4 text-sm text-amber-700">{t.reconcileWarning}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-semibold"><span>{t.starts}</span><input className="form-control" data-testid="reconciliation-starts-on" max={yesterday()} type="date" value={reconciliationStartsOn} onChange={(event) => { setReconciliationStartsOn(event.target.value); setReconciliationPreview(null); setReconciliationConfirmed(false); }} /></label>
          <label className="space-y-1 text-sm font-semibold"><span>{t.ends}</span><input className="form-control" data-testid="reconciliation-ends-on" max={yesterday()} min={reconciliationStartsOn} type="date" value={reconciliationEndsOn} onChange={(event) => { setReconciliationEndsOn(event.target.value); setReconciliationPreview(null); setReconciliationConfirmed(false); }} /></label>
          <label className="space-y-1 text-sm font-semibold sm:col-span-2"><span>{t.timezone}</span><input className="form-control" data-testid="reconciliation-timezone" required value={reconciliationTimezone} onChange={(event) => { setReconciliationTimezone(event.target.value); setReconciliationPreview(null); setReconciliationConfirmed(false); }} /></label>
          <label className="space-y-1 text-sm font-semibold"><span>{t.weeklyHours}</span><textarea className="form-control min-h-28 font-mono text-xs" data-testid="reconciliation-weekly-hours" placeholder='[]  or  [{"weekday":0,"openMinute":600,"closeMinute":1080}]' value={weeklyHoursJson} onChange={(event) => { setWeeklyHoursJson(event.target.value); setReconciliationPreview(null); setReconciliationConfirmed(false); }} /><span className="text-xs font-normal text-slate-500">{t.weeklyHoursHelp}</span></label>
          <label className="space-y-1 text-sm font-semibold"><span>{t.closuresJson}</span><textarea className="form-control min-h-28 font-mono text-xs" data-testid="reconciliation-closures" placeholder='[]  or  [{"startsOn":"2026-11-05","endsOn":"2026-11-05","reason":"Documented closure"}]' value={closuresJson} onChange={(event) => { setClosuresJson(event.target.value); setReconciliationPreview(null); setReconciliationConfirmed(false); }} /><span className="text-xs font-normal text-slate-500">{t.closuresHelp}</span></label>
          <label className="space-y-1 text-sm font-semibold"><span>{t.evidenceReference}</span><input className="form-control" data-testid="reconciliation-evidence" maxLength={300} minLength={3} required value={evidenceReference} onChange={(event) => { setEvidenceReference(event.target.value); setReconciliationPreview(null); setReconciliationConfirmed(false); }} /></label>
          <label className="space-y-1 text-sm font-semibold"><span>{t.reconciliationReason}</span><textarea className="form-control min-h-20" data-testid="reconciliation-reason" maxLength={500} minLength={2} required value={reconciliationReason} onChange={(event) => { setReconciliationReason(event.target.value); setReconciliationPreview(null); setReconciliationConfirmed(false); }} /></label>
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button className="secondary-button" disabled={busy || !reconciliationStartsOn || !reconciliationEndsOn || reconciliationEndsOn < reconciliationStartsOn || !reconciliationTimezone.trim() || !weeklyHoursJson.trim() || !closuresJson.trim() || evidenceReference.trim().length < 3 || reconciliationReason.trim().length < 2} onClick={() => void previewCalendarReconciliation()} type="button">{t.previewReconciliation}</button>
        </div>
        {reconciliationPreview && <div className="mt-4 space-y-3 rounded-xl border border-slate-200 p-4" aria-live="polite">
          <p className={reconciliationPreview.canConfirm ? 'text-sm font-semibold text-emerald-700' : 'text-sm font-semibold text-amber-700'}>{reconciliationPreview.canConfirm ? t.reconciliationReady : t.reconciliationBlocked}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">{t.affectedMonths}</p><p className="mt-1 text-sm font-bold">{reconciliationPreview.affectedMonths.join('، ')}</p></div>
            <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">{t.overlaps}</p><p className="mt-1 text-sm font-bold">{reconciliationPreview.overlappingRevisionCount}</p></div>
          </div>
          {reconciliationPreview.canConfirm && <label className="flex items-start gap-2 text-sm"><input className="mt-1" checked={reconciliationConfirmed} onChange={(event) => setReconciliationConfirmed(event.target.checked)} type="checkbox" /><span>{t.reconciliationConfirmation}</span></label>}
          <div className="flex justify-end">
            <button className="primary-button" disabled={busy || !reconciliationPreview.canConfirm || !reconciliationConfirmed} onClick={() => void confirmCalendarReconciliation()} type="button">{t.confirmReconciliation}</button>
          </div>
        </div>}
      </Panel>}

      {!loading && canCreate && settings.mode === 'MANUAL' && <Panel>
        <div className="mb-4 flex items-center gap-2"><Plus className="h-5 w-5 text-slate-500" /><h2 className="font-extrabold">{t.create}</h2></div>
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(event) => void createPeriod(event)}>
          <label className="space-y-1 text-sm font-semibold sm:col-span-2 lg:col-span-1"><span>{t.name}</span><input className="form-control" maxLength={120} minLength={2} required value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label className="space-y-1 text-sm font-semibold"><span>{t.starts}</span><input className="form-control" required type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} /></label>
          <label className="space-y-1 text-sm font-semibold"><span>{t.ends}</span><input className="form-control" min={startsOn} required type="date" value={endsOn} onChange={(event) => setEndsOn(event.target.value)} /></label>
          <div className="flex items-end"><button className="primary-button w-full" disabled={busy || name.trim().length < 2 || endsOn < startsOn} type="submit">{t.createAction}</button></div>
        </form>
      </Panel>}

      {!loading && <Panel>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2"><CalendarDays className="h-5 w-5 text-slate-500" /><h2 className="font-extrabold">{t.periods}</h2></div>
          <button className="secondary-button" disabled={busy} onClick={() => void load()} type="button"><RefreshCw className="h-4 w-4" />{t.retry}</button>
        </div>
        {periods.length === 0 ? <EmptyState>{t.empty}</EmptyState> : <div className="space-y-3">
          {periods.map((period) => (
            <article className="rounded-xl border border-slate-200 p-4" data-testid="financial-period" key={period.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-slate-900">{period.name}</h3>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${period.status === 'OPEN' ? 'bg-emerald-50 text-emerald-700' : period.status === 'REVIEW' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>{statusLabel(period.status)}</span>
                    <span className="rounded-full bg-slate-50 px-2.5 py-1 text-xs text-slate-500">{period.isAutomated ? t.automated : t.manualTag}</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-500">{dateText(period.startsOn, isArabic)} — {dateText(period.endsOn, isArabic)}</p>
                  {period.closeReason && period.status === 'CLOSED' && <p className="mt-2 text-xs text-slate-500">{period.closeReason}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {period.status === 'OPEN' && canReview && <button className="secondary-button" disabled={busy} onClick={() => { setActionTarget({ id: period.id, kind: 'review' }); setReason(''); }} type="button"><Send className="h-4 w-4" />{t.submitReview}</button>}
                  {period.status !== 'CLOSED' && canClose && <button className="secondary-button" disabled={busy} onClick={() => { setActionTarget({ id: period.id, kind: 'close' }); setReason(''); }} type="button"><LockKeyhole className="h-4 w-4" />{t.close}</button>}
                  {period.status === 'CLOSED' && canReopen && <button className="secondary-button" disabled={busy} onClick={() => { setActionTarget({ id: period.id, kind: 'reopen' }); setReason(''); }} type="button"><RotateCcw className="h-4 w-4" />{t.reopen}</button>}
                </div>
              </div>
              {actionTarget?.id === period.id && <form className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-[1fr_auto_auto]" onSubmit={(event) => void performAction(event)}>
                <label className="space-y-1 text-sm font-semibold sm:col-span-3"><span>{t.reason}</span><textarea className="form-control min-h-20" maxLength={500} minLength={2} required value={reason} onChange={(event) => setReason(event.target.value)} /></label>
                <div className="flex gap-2 sm:col-span-3 sm:justify-end">
                  <button className="secondary-button" disabled={busy} onClick={() => { setActionTarget(null); setReason(''); }} type="button">{t.cancel}</button>
                  <button className="primary-button" disabled={busy || reason.trim().length < 2} type="submit">{t.confirm}</button>
                </div>
              </form>}
            </article>
          ))}
        </div>}
      </Panel>}
    </div>
  );
}
