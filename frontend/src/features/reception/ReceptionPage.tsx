import { Monogram } from '../../shared/ui/Shapes';
import { visitDaysUsedText, type VisitDays } from '../../shared/visitDays';
import { PageIcon } from '../../shared/ui/PageIcon';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, LoaderCircle } from 'lucide-react';
import { AlertCircle, CheckCircle2, ShieldAlert, Keyboard, ScanLine } from '../../shared/ui/solidGlyphs';
import { apiRequest, ApiError } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { parseCheckInInput } from './parse-check-in';
import { isShown, useScreenLayout } from '../../shared/screenLayout/screenLayouts';
import { formatCurrency, formatNumber, formatTime } from '../../shared/formatters';
import { newIdempotencyKey, type StaffScanResult } from '../hr/hrShared';

type CheckInRow = {
  id: string;
  decidedAt: string;
  result: 'ALLOWED' | 'DENIED';
  reason: string;
  reasonText: string;
  method: 'MANUAL' | 'QR' | 'INVITE';
  member: { fullName: string; memberNo: number } | null;
  // REF-001: an invited friend's visit.
  guestName?: string | null;
  branch: { id: string; name: string; code: string; timezone: string };
};

type CheckInPageResponse = {
  items: CheckInRow[];
  total: number;
  page: number;
  pageSize: number;
};

type CheckInResponse = {
  decisionId: string;
  result: 'ALLOWED' | 'DENIED';
  reason: string;
  reasonText: string;
  decidedAt: string;
  member: { id: string; memberNo: number; fullName: string } | null;
  balance: string | null;
  balanceCurrency: string | null;
  // SET-DEBT-06: let in while owing more than the branch allows (entry rule: allow with a warning).
  debtWarning?: boolean;
  // PKG-DAYS-01: visitDays counts this entry too; null when the package has no attendance-day limit.
  subscription: { id: string; endDate: string; remainingSessions: number | null; visitDays?: VisitDays | null } | null;
  // REF-001: an invited friend's one-visit pass.
  guest?: { leadId: string; fullName: string; invitedBy: string | null } | null;
};

type Props = { isArabic: boolean; mode?: 'both' | 'registration' | 'activity'; refreshKey?: number; onCheckInRecorded?: () => void };

export default function ReceptionPage({ isArabic, mode = 'both', refreshKey = 0, onCheckInRecorded }: Props) {
  const auth = useAuth();
  const { branchId, branches } = auth;
  const canReadHistory = auth.hasPermission('checkin.history.read');
  const canReadAllBranches = auth.hasPermission('checkin.history.all_branches');
  const branch = branches.find((item) => item.id === branchId);
  const [input, setInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<CheckInResponse | null>(null);
  // SET-LAYOUT-04: the club may hide result lines and the reason column. Display only: entry is decided by the server.
  const layout = useScreenLayout('reception');
  const show = (key: string) => isShown(layout, 'columns', key);
  const [staffResult, setStaffResult] = useState<StaffScanResult | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [rows, setRows] = useState<CheckInRow[]>([]);
  const [viewAllBranches, setViewAllBranches] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const requestVersion = useRef(0);
  const activeBranch = useRef(branchId);
  const mounted = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const text = {
    title: mode === 'activity' ? (isArabic ? 'حركة الحضور' : 'Attendance activity') : (isArabic ? 'الاستقبال وتسجيل الحضور' : 'Reception & check-in'),
    description: isArabic ? 'امسح رمز العضو أو أدخل رقم العضوية. قرار السماح أو الرفض يصدر من الخادم.' : 'Scan a member QR or enter a membership number. The server makes the access decision.',
    identifier: isArabic ? 'رقم العضوية أو رمز QR' : 'Member number or QR token',
    submit: isArabic ? 'تسجيل الدخول' : 'Check in',
    today: isArabic ? 'حركات الحضور اليوم' : "Today's check-ins",
    allBranches: isArabic ? 'جميع الفروع' : 'All branches',
    currentBranch: isArabic ? 'الفرع الحالي' : 'Current branch',
    branch: isArabic ? 'الفرع' : 'Branch',
    empty: isArabic ? 'لا توجد حركات حضور لهذا الفرع اليوم.' : 'No check-ins recorded for this branch today.',
    emptyAll: isArabic ? 'لا توجد حركات حضور مسجلة اليوم في أي فرع.' : 'No check-ins recorded today across branches.',
    loading: isArabic ? 'جارٍ تحميل سجل الحضور…' : 'Loading check-in history…',
    retry: isArabic ? 'إعادة المحاولة' : 'Retry',
    previous: isArabic ? 'السابق' : 'Previous',
    next: isArabic ? 'التالي' : 'Next',
    page: isArabic ? 'صفحة' : 'Page',
    of: isArabic ? 'من' : 'of',
    records: isArabic ? 'سجل' : 'records',
    time: isArabic ? 'الوقت' : 'Time',
    member: isArabic ? 'العضو' : 'Member',
    outcome: isArabic ? 'القرار' : 'Decision',
    reason: isArabic ? 'السبب' : 'Reason',
    allowed: isArabic ? 'مسموح بالدخول' : 'Access allowed',
    denied: isArabic ? 'الدخول مرفوض' : 'Access denied',
    invalid: isArabic ? 'أدخل رقم عضوية صحيحًا أو امسح رمز QR أو رمز دعوة صالحًا.' : 'Enter a valid membership number, or scan a valid QR token or invitation code.',
    branchMissing: isArabic ? 'لا يوجد فرع نشط. سجّل الدخول واختر فرعًا أولًا.' : 'No active branch. Sign in and select a branch first.',
    noIdentity: isArabic ? 'العضو غير معروف أو لم يسمح الخادم بعرض بياناته.' : 'Member identity is unavailable or hidden by the server.',
    remaining: isArabic ? 'جلسات متبقية' : 'Sessions remaining',
    expires: isArabic ? 'ينتهي الاشتراك' : 'Subscription ends',
    balance: isArabic ? 'المستحق' : 'Balance due',
    debtWarning: isArabic ? 'دخل وعليه مبلغ مستحق' : 'Let in with a balance due',
    debtWarningHint: isArabic ? 'ذكّر العضو بالسداد.' : 'Remind the member to pay.',
    allowedBadge: isArabic ? 'مسموح' : 'Allowed',
    deniedBadge: isArabic ? 'مرفوض' : 'Denied',
    methodManual: isArabic ? 'تسجيل يدوي' : 'Manual',
    methodQr: isArabic ? 'رمز QR' : 'QR code',
    methodInvite: isArabic ? 'دعوة' : 'Invitation',
    unavailableMember: isArabic ? 'بيانات العضو غير متاحة' : 'Member details unavailable',
    serverNotice: isArabic ? 'تُعرض النتيجة كما أعادها الخادم دون احتساب محلي لصلاحية الاشتراك.' : 'The result is displayed as returned by the server; subscription validity is never calculated in the browser.',
  };

  useEffect(() => {
    activeBranch.current = branchId;
    mounted.current = true;
    return () => {
      mounted.current = false;
      requestVersion.current += 1;
    };
  }, [branchId]);

  const loadToday = useCallback(async (nextPage = 1) => {
    if (!canReadHistory) {
      setRows([]);
      setTotal(0);
      setLoading(false);
      setListError(null);
      return;
    }
    if (!branchId && !viewAllBranches) {
      setRows([]);
      setTotal(0);
      setLoading(false);
      setListError(text.branchMissing);
      return;
    }

    const version = ++requestVersion.current;
    setLoading(true);
    setListError(null);
    try {
      const query = new URLSearchParams({ page: String(nextPage), pageSize: '50' });
      if (!viewAllBranches && branchId) query.set('branchId', branchId);
      const data = await apiRequest<CheckInPageResponse>(`/check-ins?${query.toString()}`);
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setRows(data.items);
      setTotal(data.total);
      setPage(data.page);
    } catch (error) {
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setListError(error instanceof Error ? error.message : (isArabic ? 'تعذر تحميل الحضور.' : 'Could not load check-ins.'));
    } finally {
      if (version === requestVersion.current && activeBranch.current === branchId) setLoading(false);
    }
  }, [branchId, canReadHistory, isArabic, text.branchMissing, viewAllBranches]);

  useEffect(() => {
    if (mode !== 'registration' && canReadHistory) void loadToday(1);
    return () => {
      requestVersion.current += 1;
    };
  }, [canReadHistory, loadToday, mode, refreshKey]);

  async function submitCheckIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branchId || submitting) return;
    const parsed = parseCheckInInput(input);
    if (!parsed) {
      setActionError(text.invalid);
      setResult(null);
      return;
    }

    const submittedBranch = branchId;
    setSubmitting(true);
    setActionError(null);
    setResult(null);
    setStaffResult(null);
    if ('staffCode' in parsed) {
      // HR-SHIFTS-03: a staff code records the employee's clock-in or clock-out, never a member check-in.
      try {
        const staff = await apiRequest<StaffScanResult>('/hr/attendance/scan', {
          method: 'POST',
          body: { branchId: submittedBranch, code: parsed.staffCode },
          headers: { 'Idempotency-Key': newIdempotencyKey() },
        });
        if (!mounted.current || activeBranch.current !== submittedBranch) return;
        setStaffResult(staff);
        setInput('');
        inputRef.current?.focus();
      } catch (error) {
        if (!mounted.current || activeBranch.current !== submittedBranch) return;
        setActionError(error instanceof Error ? error.message : (isArabic ? 'تعذر تسجيل حضور الموظف.' : 'Staff attendance failed.'));
      } finally {
        if (mounted.current && activeBranch.current === submittedBranch) setSubmitting(false);
      }
      return;
    }
    try {
      const response = await apiRequest<CheckInResponse>('/check-ins', {
        method: 'POST',
        body: { branchId: submittedBranch, ...parsed },
      });
      if (!mounted.current || activeBranch.current !== submittedBranch) return;
      setResult(response);
      setInput('');
      if (mode !== 'registration') await loadToday(1);
      else onCheckInRecorded?.();
      inputRef.current?.focus();
    } catch (error) {
      if (!mounted.current || activeBranch.current !== submittedBranch) return;
      const message = error instanceof ApiError
        ? error.message
        : (error instanceof Error ? error.message : (isArabic ? 'تعذر تسجيل الحضور.' : 'Check-in failed.'));
      setActionError(message);
    } finally {
      if (mounted.current && activeBranch.current === submittedBranch) setSubmitting(false);
    }
  }

  const pages = Math.max(1, Math.ceil(total / 50));
  return (
    <div className="space-y-6" dir={isArabic ? 'rtl' : 'ltr'}>
      {mode !== 'activity' && (
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{isArabic ? 'العمليات اليومية' : 'DAILY OPERATIONS'}</p>
        <h1 className="mt-2 text-2xl font-black text-slate-950"><PageIcon name="checkins" />{text.title}</h1>
        <p className="mt-2 text-sm leading-7 text-slate-500">{text.description}</p>
        {branch && <p className="mt-2 text-xs font-semibold text-slate-600">{branch.name} · {branch.code}</p>}
      </header>
      )}

      {mode !== 'activity' && (
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="mb-5 flex items-center gap-3">
          <div aria-hidden="true" className="app-icon-tile grid h-11 w-11 place-items-center rounded-2xl bg-slate-100 text-slate-700"><ScanLine className="h-5 w-5" aria-hidden="true" /></div>
          <div>
            <h2 className="font-extrabold text-slate-900">{isArabic ? 'تسجيل حضور عضو' : 'Register member check-in'}</h2>
            <p className="mt-1 text-xs text-slate-500">{text.serverNotice}</p>
          </div>
        </div>

        <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={submitCheckIn}>
          <label className="min-w-0 flex-1 space-y-2">
            <span className="block text-sm font-semibold text-slate-700">{text.identifier}</span>
            <input
              ref={inputRef}
              autoComplete="off"
              autoFocus
              className="form-control"
              dir="auto"
              disabled={!branchId || submitting}
              inputMode="text"
              onChange={(event) => setInput(event.target.value)}
              placeholder={isArabic ? 'مثال: 1025 أو امسح QR أو رمز دعوة INV- أو رمز موظف' : 'e.g. 1025, scan QR, an INV- invitation code or a staff code'}
              value={input}
            />
          </label>
          <button className="primary-button sm:min-w-40" disabled={!branchId || submitting || !input.trim()} type="submit">
            {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ScanLine className="h-4 w-4" aria-hidden="true" />}
            {text.submit}
          </button>
        </form>

        {actionError && <p className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-700" role="alert"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{actionError}</p>}

        {staffResult && (
          <div className="mt-5 rounded-2xl border border-sky-200 bg-sky-50 p-4 sm:p-5" aria-live="assertive">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-sky-700" aria-hidden="true" />
              <div className="min-w-0">
                <h3 className="font-extrabold text-sky-900">
                  {staffResult.type === 'IN' ? (isArabic ? 'حضور موظف' : 'Staff clock-in') : (isArabic ? 'انصراف موظف' : 'Staff clock-out')}
                </h3>
                <p className="mt-1 text-sm font-semibold"><bdi dir="auto">{staffResult.fullName}</bdi> · {formatTime(staffResult.occurredAt, isArabic ? 'ar-EG' : 'en-GB')}</p>
                {staffResult.duplicate && <p className="mt-1 text-xs text-slate-600">{isArabic ? 'سُجّل قبل لحظات، فلم يُكرر.' : 'Recorded moments ago, so it was not repeated.'}</p>}
              </div>
            </div>
          </div>
        )}

        {result && (
          <div className={`mt-5 rounded-2xl border p-4 sm:p-5 ${result.result === 'ALLOWED' ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'}`} aria-live="assertive">
            <div className="flex items-start gap-3">
              {result.result === 'ALLOWED'
                ? <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" aria-hidden="true" />
                : <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-rose-700" aria-hidden="true" />}
              <div className="min-w-0">
                <h3 className={`font-extrabold ${result.result === 'ALLOWED' ? 'text-emerald-900' : 'text-rose-900'}`}>{result.result === 'ALLOWED' ? text.allowed : text.denied}</h3>
                <p className="mt-1 text-sm font-semibold">{result.reasonText}</p>
                {result.member && <p className="person-name mt-2 text-sm"><Monogram name={result.member.fullName} /><span>{formatNumber(result.member.memberNo, isArabic ? 'ar-EG' : 'en-GB')} — {result.member.fullName}</span></p>}
                {result.guest && (
                  <p className="mt-2 text-sm">
                    {isArabic ? 'ضيف مدعو' : 'Invited guest'}: <bdi dir="auto">{result.guest.fullName}</bdi>
                    {result.guest.invitedBy && <> · {isArabic ? 'بدعوة من' : 'invited by'} <bdi dir="auto">{result.guest.invitedBy}</bdi></>}
                  </p>
                )}
                {!result.member && !result.guest && <p className="mt-2 text-xs text-slate-600">{text.noIdentity}</p>}
                {result.subscription && show('subscription') && (
                  <p className="mt-2 text-xs text-slate-700">
                    {text.expires}: {result.subscription.endDate}
                    {result.subscription.remainingSessions !== null ? ` · ${text.remaining}: ${formatNumber(result.subscription.remainingSessions, isArabic ? 'ar-EG' : 'en-GB')}` : ''}
                    {result.subscription.visitDays && <span className="mt-1 block">{visitDaysUsedText(result.subscription.visitDays, isArabic)}</span>}
                  </p>
                )}
                {result.debtWarning && result.balance !== null && result.balanceCurrency && (
                  <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900" role="status">
                    {text.debtWarning}: {formatCurrency(result.balance, result.balanceCurrency, isArabic ? 'ar-EG' : 'en-GB')}. {text.debtWarningHint}
                  </p>
                )}
                {!result.debtWarning && show('balance') && result.balance !== null && result.balanceCurrency && Number(result.balance) > 0 && (
                  <p className="mt-1 text-xs font-semibold text-slate-700">{text.balance}: {formatCurrency(result.balance, result.balanceCurrency, isArabic ? 'ar-EG' : 'en-GB')}</p>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
      )}

      {mode !== 'registration' && canReadHistory && (
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-7">
          <div>
            <h2 className="font-extrabold text-slate-900">{text.today}</h2>
            <p className="mt-1 text-xs text-slate-500">{formatNumber(total, isArabic ? 'ar-EG' : 'en-GB')} {text.records}</p>
          </div>
          {canReadAllBranches && (
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <span>{text.branch}</span>
              <select aria-label={text.branch} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800" value={viewAllBranches ? 'all' : 'current'} onChange={(event) => { setViewAllBranches(event.target.value === 'all'); setPage(1); }}>
                <option value="current">{text.currentBranch}</option>
                <option value="all">{text.allBranches}</option>
              </select>
            </label>
          )}
          <button className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50" disabled={loading} onClick={() => void loadToday(page)} type="button">
            {loading ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : text.retry}
          </button>
        </div>

        {loading ? (
          <div className="flex items-center gap-3 px-6 py-12 text-sm text-slate-500" role="status"><LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />{text.loading}</div>
        ) : listError ? (
          <div className="p-6" role="alert">
            <p className="text-sm text-rose-700">{listError}</p>
            <button className="mt-3 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold" onClick={() => void loadToday(page)} type="button">{text.retry}</button>
          </div>
        ) : rows.length === 0 ? (
          <p className="px-6 py-12 text-center text-sm text-slate-500">{viewAllBranches ? text.emptyAll : text.empty}</p>
        ) : mode === 'activity' ? (
          <ol aria-label={text.today} className="space-y-0 px-5 py-4 sm:px-7" data-testid="attendance-timeline">
            {rows.map((row, index) => {
              const isAllowed = row.result === 'ALLOWED';
              const MethodIcon = row.method === 'QR' ? ScanLine : row.method === 'INVITE' ? CheckCircle2 : Keyboard;
              const methodLabel = row.method === 'QR' ? text.methodQr : row.method === 'INVITE' ? text.methodInvite : text.methodManual;
              return (
                <li className={`relative flex gap-3 ${index < rows.length - 1 ? 'pb-4' : ''}`} key={row.id}>
                  {index < rows.length - 1 && <span aria-hidden="true" className="absolute start-[11px] top-7 bottom-0 w-px bg-slate-200" />}
                  <span className={`relative z-10 mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-full ring-4 ring-white ${isAllowed ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                    {isAllowed ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <ShieldAlert className="h-4 w-4" aria-hidden="true" />}
                  </span>
                  <article className="min-w-0 flex-1 rounded-2xl border border-slate-100 bg-slate-50/80 px-4 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <p className="min-w-0 font-bold text-slate-900">
                        {row.member
                          ? <bdi dir="auto">{formatNumber(row.member.memberNo, isArabic ? 'ar-EG' : 'en-GB')} — {row.member.fullName}</bdi>
                          : row.guestName
                            ? <bdi dir="auto">{isArabic ? 'ضيف مدعو' : 'Invited guest'} — {row.guestName}</bdi>
                            : <span className="text-slate-500">{text.unavailableMember}</span>}
                      </p>
                      <time className="shrink-0 text-xs font-semibold tabular-nums text-slate-500" dateTime={row.decidedAt}>
                        {formatTime(row.decidedAt, isArabic ? 'ar-EG' : 'en-GB', row.branch?.timezone || branch?.timezone || undefined)}
                      </time>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${isAllowed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                        {isAllowed ? text.allowedBadge : text.deniedBadge}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600">
                        <MethodIcon className="h-3.5 w-3.5" aria-hidden="true" />{methodLabel}
                      </span>
                      {viewAllBranches && <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{row.branch.name}</span>}
                    </div>
                    {!isAllowed && row.reasonText && <p className="mt-2 text-sm leading-6 text-rose-800">{row.reasonText}</p>}
                  </article>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-start text-sm">
              <thead className="bg-slate-50 text-xs font-bold text-slate-500">
                <tr>
                  <th className="px-5 py-3 text-start">{text.time}</th>
                  {viewAllBranches && <th className="px-5 py-3 text-start">{text.branch}</th>}
                  <th className="px-5 py-3 text-start">{text.member}</th>
                  <th className="px-5 py-3 text-start">{text.outcome}</th>
                  {show('reason') && <th className="px-5 py-3 text-start">{text.reason}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap px-5 py-3 tabular-nums">{formatTime(row.decidedAt, isArabic ? 'ar-EG' : 'en-GB', row.branch?.timezone || branch?.timezone || undefined)}</td>
                    {viewAllBranches && <td className="px-5 py-3">{row.branch.name}</td>}
                    <td className="px-5 py-3">{row.member ? <bdi dir="auto">{row.member.memberNo} — {row.member.fullName}</bdi> : row.guestName ? <bdi dir="auto">{isArabic ? 'ضيف مدعو' : 'Invited guest'} — {row.guestName}</bdi> : '—'}</td>
                    <td className="px-5 py-3">
                      <StatusBadge tone={row.result === 'ALLOWED' ? 'success' : 'danger'}>
                        {row.result === 'ALLOWED' ? text.allowedBadge : text.deniedBadge}
                      </StatusBadge>
                    </td>
                    {show('reason') && <td className="px-5 py-3 text-slate-600">{row.reasonText}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !listError && rows.length > 0 && (
          <footer className="flex items-center justify-between border-t border-slate-100 px-5 py-4">
            <span className="text-xs text-slate-500">{text.page} {formatNumber(page, isArabic ? 'ar-EG' : 'en-GB')} {text.of} {formatNumber(pages, isArabic ? 'ar-EG' : 'en-GB')} · {formatNumber(total, isArabic ? 'ar-EG' : 'en-GB')} {text.records}</span>
            <div className="flex gap-2">
              <button aria-label={text.previous} className="icon-button border border-slate-200" disabled={page <= 1} onClick={() => void loadToday(page - 1)} type="button"><ChevronRight className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" /></button>
              <button aria-label={text.next} className="icon-button border border-slate-200" disabled={page >= pages} onClick={() => void loadToday(page + 1)} type="button"><ChevronLeft className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" /></button>
            </div>
          </footer>
        )}
      </section>
      )}
    </div>
  );
}
