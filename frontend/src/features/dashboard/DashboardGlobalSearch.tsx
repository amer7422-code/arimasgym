import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LoaderCircle, Plus, SlidersHorizontal, X } from 'lucide-react';
import { CheckCircle2, UserRound, Clock3, ShieldAlert, Pencil, Search } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { parseCheckInInput } from '../reception/parse-check-in';
import { formatCurrency } from '../../shared/formatters';
import { newIdempotencyKey, type StaffScanResult } from '../hr/hrShared';

type MemberSearchResult = {
  id: string;
  memberNo: number;
  fullName: string;
  phone: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
};
type MemberSearchResponse = { items: MemberSearchResult[]; total: number };
// SET-DEBT-06: debtWarning marks a member let in while owing more than the branch allows (entry rule: allow with a warning).
type CheckInResponse = { result: 'ALLOWED' | 'DENIED'; reasonText: string; decidedAt: string; member: { fullName: string; memberNo: number } | null; balance?: string | null; balanceCurrency?: string | null; debtWarning?: boolean };
type CheckInHistoryRow = { id: string; decidedAt: string; result: 'ALLOWED' | 'DENIED'; reasonText: string; method: string; member: { fullName: string; memberNo: number } | null };
type CheckInHistoryResponse = { items: CheckInHistoryRow[]; total: number };

/** DASH-LOOK-01: a dashboard button asks for the search box; count makes every press a new request. */
export type DashboardSearchRequest = { intent: 'checkIn' | 'sell'; count: number };

type Props = { isArabic: boolean; branchId: string | null; onCheckInRecorded?: () => void; request?: DashboardSearchRequest | null };

export default function DashboardGlobalSearch({ isArabic, branchId, onCheckInRecorded, request = null }: Props) {
  const auth = useAuth();
  const canSearchMembers = auth.hasPermission('member.read');
  const canRecordCheckIn = auth.hasPermission('checkin.record');
  const canScanStaffAttendance = auth.hasPermission('hr.attendance.scan');
  const canScanCodes = canRecordCheckIn || canScanStaffAttendance;
  const canReadCheckInHistory = auth.hasPermission('checkin.history.read');
  const canEditMember = auth.hasPermission('member.write');
  const canSellSubscription = auth.hasPermission('subscription.sell');
  const [enabled, setEnabled] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MemberSearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const [actionMemberId, setActionMemberId] = useState<string | null>(null);
  const [checkInResult, setCheckInResult] = useState<CheckInResponse | null>(null);
  const [checkInError, setCheckInError] = useState<string | null>(null);
  const [checkInErrorMemberId, setCheckInErrorMemberId] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<CheckInResponse | null>(null);
  const [staffScanResult, setStaffScanResult] = useState<StaffScanResult | null>(null);
  const [scanSubmitting, setScanSubmitting] = useState(false);
  const [historyMemberId, setHistoryMemberId] = useState<string | null>(null);
  const [historyItems, setHistoryItems] = useState<CheckInHistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const requestVersion = useRef(0);
  const blurTimer = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLElement>(null);

  const [intent, setIntent] = useState<DashboardSearchRequest['intent'] | null>(null);

  // "New subscription" and "record a check-in" start here: the box takes the cursor and a line says what to do next.
  // A layout effect, so a phone opens its keyboard as part of the same tap.
  useLayoutEffect(() => {
    if (!request) return undefined;
    setIntent(request.intent);
    setEnabled(true);
    const focus = () => {
      containerRef.current?.scrollIntoView?.({ block: 'center' });
      inputRef.current?.focus({ preventScroll: true });
    };
    if (inputRef.current && !inputRef.current.disabled) { focus(); return undefined; }
    const timer = window.setTimeout(focus, 0);
    return () => window.clearTimeout(timer);
  }, [request]);

  useEffect(() => () => {
    if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) setSettingsOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSettingsOpen(false);
    }
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [settingsOpen]);

  useEffect(() => {
    const normalized = query.trim();
    const parsedInput = parseCheckInInput(normalized);
    const isScannedCode = Boolean(parsedInput && !('memberNo' in parsedInput));
    const version = ++requestVersion.current;
    if (!enabled || !branchId || !normalized || isScannedCode || !canSearchMembers) {
      if (isScannedCode) setOpen(false);
      setResults([]);
      setTotal(0);
      setLoading(false);
      setError(false);
      return;
    }

    setLoading(true);
    setError(false);
    const timeout = window.setTimeout(() => {
      const params = new URLSearchParams({ branchId, page: '1', pageSize: '6', q: normalized });
      void apiRequest<MemberSearchResponse>(`/members?${params.toString()}`)
        .then((response) => {
          if (requestVersion.current !== version) return;
          setResults(response.items ?? []);
          setTotal(response.total ?? 0);
        })
        .catch(() => {
          if (requestVersion.current !== version) return;
          setResults([]);
          setTotal(0);
          setError(true);
        })
        .finally(() => {
          if (requestVersion.current === version) setLoading(false);
        });
    }, 180);

    return () => {
      window.clearTimeout(timeout);
      if (requestVersion.current === version) requestVersion.current += 1;
    };
  }, [branchId, canSearchMembers, enabled, query]);

  function clearSearch() {
    setQuery('');
    setResults([]);
    setTotal(0);
    setError(false);
    setScanResult(null);
    setStaffScanResult(null);
    setCheckInError(null);
    setOpen(false);
    inputRef.current?.focus();
  }

  function toggleSearch() {
    setEnabled((current) => !current);
    setQuery('');
    setResults([]);
    setTotal(0);
    setError(false);
    setOpen(false);
  }

  function openMember(memberId: string, action?: 'edit' | 'sell') {
    setOpen(false);
    window.location.hash = `#/members/${encodeURIComponent(memberId)}${action ? `?action=${action}` : ''}`;
  }

  async function submitScannedCode() {
    if (!branchId || !canScanCodes || scanSubmitting) return;
    const parsed = parseCheckInInput(query);
    if (!parsed || ('staffCode' in parsed ? !canScanStaffAttendance : !canRecordCheckIn)) return;
    setScanResult(null);
    setStaffScanResult(null);
    setCheckInError(null);
    setCheckInErrorMemberId(null);
    setScanSubmitting(true);
    try {
      if ('staffCode' in parsed) {
        const staff = await apiRequest<StaffScanResult>('/hr/attendance/scan', {
          method: 'POST',
          body: { branchId, code: parsed.staffCode },
          headers: { 'Idempotency-Key': newIdempotencyKey() },
        });
        setStaffScanResult(staff);
      } else {
        const result = await apiRequest<CheckInResponse>('/check-ins', { method: 'POST', body: { branchId, ...parsed } });
        setScanResult(result);
        onCheckInRecorded?.();
      }
      setQuery('');
      setResults([]);
      setTotal(0);
      setOpen(false);
    } catch (error) {
      setCheckInError(error instanceof Error ? error.message : (isArabic ? 'تعذر تسجيل الحضور.' : 'Could not record check-in.'));
      setCheckInErrorMemberId(null);
    } finally {
      setScanSubmitting(false);
    }
  }

  async function recordCheckIn(memberId: string) {
    if (!branchId || !canRecordCheckIn) return;
    setActionMemberId(memberId);
    setCheckInResult(null);
    setCheckInError(null);
    setCheckInErrorMemberId(null);
    try {
      const result = await apiRequest<CheckInResponse>('/check-ins', { method: 'POST', body: { branchId, memberId } });
      setCheckInResult(result);
      onCheckInRecorded?.();
    } catch (error) {
      setCheckInError(error instanceof Error ? error.message : (isArabic ? 'تعذر تسجيل الحضور.' : 'Could not record check-in.'));
      setCheckInErrorMemberId(memberId);
    } finally {
      setActionMemberId(null);
    }
  }

  async function toggleMemberHistory(memberId: string) {
    if (!branchId || !canReadCheckInHistory) return;
    if (historyMemberId === memberId) { setHistoryMemberId(null); setHistoryItems([]); return; }
    setHistoryMemberId(memberId);
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const params = new URLSearchParams({ branchId, memberId, page: '1', pageSize: '20' });
      const response = await apiRequest<CheckInHistoryResponse>(`/check-ins?${params.toString()}`);
      setHistoryItems(response.items ?? []);
    } catch (error) {
      setHistoryItems([]);
      setHistoryError(error instanceof Error ? error.message : (isArabic ? 'تعذر تحميل سجل الحضور.' : 'Could not load attendance history.'));
    } finally {
      setHistoryLoading(false);
    }
  }

  const debtNote = (r: CheckInResponse): string | null =>
    r.debtWarning && r.balance && r.balanceCurrency
      ? `${isArabic ? 'دخل وعليه مبلغ مستحق' : 'Let in with a balance due'}: ${formatCurrency(r.balance, r.balanceCurrency, isArabic ? 'ar-EG' : 'en-GB')}`
      : null;
  const labels = {
    placeholder: canSearchMembers ? (isArabic ? 'ابحث عن عضو بالاسم أو الهاتف أو رقم العضوية…' : 'Search members by name, phone or member number…') : (isArabic ? 'امسح رمز دخول الموظف أو العضو…' : 'Scan a staff or member access code…'),
    title: isArabic ? 'بحث سريع' : 'Quick search',
    settings: isArabic ? 'إعدادات البحث' : 'Search settings',
    allMethods: isArabic ? 'تفعيل جميع طرق البحث' : 'Enable all search methods',
    methodsDescription: isArabic ? 'الاسم، الهاتف، رقم العضوية، ورموز QR والدخول' : 'Name, phone, member number, QR and access codes',
    enabled: isArabic ? 'مفعّل' : 'Enabled',
    disabled: isArabic ? 'متوقف' : 'Off',
    loading: isArabic ? 'جارٍ البحث…' : 'Searching…',
    noResults: isArabic ? 'لا توجد نتائج مطابقة.' : 'No matching members.',
    failed: isArabic ? 'تعذر تنفيذ البحث. حاول مرة أخرى.' : 'Search failed. Try again.',
    count: isArabic ? 'نتيجة' : 'results',
    memberNo: isArabic ? 'عضوية' : 'Member',
    inactive: isArabic ? 'غير نشط' : 'Inactive',
    blocked: isArabic ? 'محظور' : 'Blocked',
    active: isArabic ? 'نشط' : 'Active',
    edit: isArabic ? 'تعديل الملف' : 'Edit profile',
    addSubscription: isArabic ? 'إضافة اشتراك' : 'Add subscription',
    checkIn: isArabic ? 'تسجيل الحضور' : 'Check in',
    history: isArabic ? 'سجل الحضور' : 'Attendance history',
    allowed: isArabic ? 'تم السماح بالدخول' : 'Access allowed',
    denied: isArabic ? 'تم رفض الدخول' : 'Access denied',
    noHistory: isArabic ? 'لا توجد حركات حضور لهذا العضو.' : 'No attendance history for this member.',
  };

  return (
    <section ref={containerRef} id="dashboard-global-search" aria-label={labels.title} className="relative z-20 mx-auto w-full max-w-3xl">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition focus-within:border-indigo-300 focus-within:shadow-md">
        <Search aria-hidden="true" className="ms-2 h-5 w-5 shrink-0 text-slate-400" />
        <input
          ref={inputRef}
          aria-label={labels.placeholder}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent px-1 py-2.5 text-base font-medium text-slate-900 outline-none placeholder:text-slate-400"
          disabled={!enabled || !branchId || scanSubmitting}
          onBlur={() => {
            if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
            blurTimer.current = window.setTimeout(() => { setOpen(false); if (!inputRef.current?.value) setIntent(null); blurTimer.current = null; }, 120);
          }}
          onChange={(event) => { setQuery(event.target.value); setScanResult(null); setStaffScanResult(null); setCheckInError(null); setOpen(true); }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              const parsed = parseCheckInInput(query);
              if (parsed && (('staffCode' in parsed && canScanStaffAttendance) || (!('staffCode' in parsed) && canRecordCheckIn)) && !scanSubmitting) {
                event.preventDefault();
                void submitScannedCode();
              }
            }
            if (event.key === 'Escape') { setOpen(false); inputRef.current?.blur(); }
          }}
          onFocus={() => {
            if (blurTimer.current !== null) { window.clearTimeout(blurTimer.current); blurTimer.current = null; }
            if (query.trim()) setOpen(true);
          }}
          placeholder={labels.placeholder}
          value={query}
        />
        {(loading || scanSubmitting) && <LoaderCircle aria-label={scanSubmitting ? (isArabic ? 'جارٍ تسجيل الحضور' : 'Recording check-in') : labels.loading} className="h-4 w-4 shrink-0 animate-spin text-indigo-500" />}
        {query && <button aria-label={isArabic ? 'مسح البحث' : 'Clear search'} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100" onClick={clearSearch} type="button"><X className="h-4 w-4" /></button>}
        <span className="mx-1 h-7 w-px bg-slate-200" />
        <button
          aria-controls="dashboard-search-settings"
          aria-expanded={settingsOpen}
          aria-label={labels.settings}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${settingsOpen ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-50 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700'}`}
          onClick={() => { setSettingsOpen((current) => !current); setOpen(false); }}
          type="button"
        >
          <SlidersHorizontal className="h-5 w-5" />
        </button>
      </div>

      {intent && !scanResult && (
        <p className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-900" role="status">
          {intent === 'sell'
            ? (isArabic ? 'ابحث عن العميل واختر اسمه لبيع اشتراك جديد له.' : 'Find the member and choose their name to sell them a new subscription.')
            : canSearchMembers
              ? (isArabic ? 'امسح رمز العضو، أو ابحث عنه ثم اضغط «تسجيل الحضور» تحت اسمه.' : 'Scan the member code, or find the member and press “Check in” under the name.')
              : (isArabic ? 'امسح رمز العضو لتسجيل حضوره.' : 'Scan the member code to record the check-in.')}
        </p>
      )}
      {scanResult && (
        <div className={`mt-2 rounded-xl border px-4 py-3 text-sm ${scanResult.result === 'ALLOWED' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`} role="status" aria-live="assertive">
          <strong>{scanResult.result === 'ALLOWED' ? labels.allowed : labels.denied}</strong>
          <span className="ms-2">{scanResult.reasonText}</span>
          {scanResult.member && <span className="ms-2">{scanResult.member.fullName} · #{scanResult.member.memberNo}</span>}
          {debtNote(scanResult) && <span className="mt-1 block font-bold text-amber-800">{debtNote(scanResult)}</span>}
        </div>
      )}
      {staffScanResult && <p className="mt-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800" role="status">{staffScanResult.type === 'IN' ? (isArabic ? 'تم تسجيل حضور الموظف' : 'Staff clock-in recorded') : (isArabic ? 'تم تسجيل انصراف الموظف' : 'Staff clock-out recorded')} · {staffScanResult.fullName}</p>}
      {checkInError && !checkInErrorMemberId && <p className="mt-2 text-sm text-rose-700" role="alert">{checkInError}</p>}

      {settingsOpen && (
        <div id="dashboard-search-settings" className="absolute end-0 top-full z-30 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl" role="dialog" aria-label={labels.settings}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900">{labels.settings}</h3>
            <button aria-label={isArabic ? 'إغلاق إعدادات البحث' : 'Close search settings'} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" onClick={() => setSettingsOpen(false)} type="button"><X className="h-4 w-4" /></button>
          </div>
          <button
            aria-checked={enabled}
            className="flex w-full items-center justify-between gap-4 rounded-xl bg-slate-50 p-3 text-start transition hover:bg-slate-100"
            onClick={toggleSearch}
            role="switch"
            type="button"
          >
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-800">{labels.allMethods}</span>
              <span className="mt-1 block text-xs text-slate-500">{labels.methodsDescription}</span>
            </span>
            <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${enabled ? 'bg-indigo-600' : 'bg-slate-300'}`} aria-hidden="true">
              <span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-all ${enabled ? 'start-6' : 'start-1'}`} />
            </span>
          </button>
          <p className="mt-2 text-[11px] text-slate-500">{enabled ? labels.enabled : labels.disabled}</p>
        </div>
      )}

      {open && enabled && query.trim() && (
        <div className="absolute inset-x-0 top-full mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl" role="region" aria-label={labels.title}>
          {loading ? <p className="flex items-center gap-2 px-4 py-3 text-sm text-slate-500" role="status"><LoaderCircle className="h-4 w-4 animate-spin" />{labels.loading}</p>
            : error ? <p className="px-4 py-3 text-sm text-rose-600" role="alert">{labels.failed}</p>
            : results.length ? <>
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
                <span>{labels.title}</span><span>{total} {labels.count}</span>
              </div>
              <ul className="divide-y divide-slate-100">
                {results.map((member) => (
                  <li key={member.id} className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      <MemberSearchPhoto memberId={member.id} />
                      <button className="min-w-0 flex-1 text-start focus:outline-none" onMouseDown={(event) => event.preventDefault()} onClick={() => openMember(member.id, intent === 'sell' && canSellSubscription ? 'sell' : undefined)} type="button">
                        <span className="block truncate text-sm font-bold text-slate-900">{member.fullName}</span>
                        <span className="mt-0.5 block truncate text-xs text-slate-500">{labels.memberNo} #{member.memberNo}{member.phone ? ` · ${member.phone}` : ''}</span>
                      </button>
                      <span className="shrink-0 text-[11px] font-semibold text-slate-400">{member.status === 'ACTIVE' ? labels.active : member.status === 'BLOCKED' ? labels.blocked : labels.inactive}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {canRecordCheckIn && <button className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50" disabled={actionMemberId === member.id || !branchId} onMouseDown={(event) => event.preventDefault()} onClick={() => void recordCheckIn(member.id)} type="button"><CheckCircle2 className="h-3.5 w-3.5" />{labels.checkIn}</button>}
                      {canSellSubscription && <button className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100" onMouseDown={(event) => event.preventDefault()} onClick={() => openMember(member.id, 'sell')} type="button"><Plus className="h-3.5 w-3.5" />{labels.addSubscription}</button>}
                      {canEditMember && <button className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200" onMouseDown={(event) => event.preventDefault()} onClick={() => openMember(member.id, 'edit')} type="button"><Pencil className="h-3.5 w-3.5" />{labels.edit}</button>}
                      {canReadCheckInHistory && <button className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200" onMouseDown={(event) => event.preventDefault()} onClick={() => void toggleMemberHistory(member.id)} type="button"><Clock3 className="h-3.5 w-3.5" />{labels.history}</button>}
                    </div>
                    {actionMemberId === member.id && <p className="mt-2 flex items-center gap-2 text-xs text-slate-500"><LoaderCircle className="h-3.5 w-3.5 animate-spin" />{isArabic ? 'جارٍ إرسال طلب الحضور…' : 'Submitting check-in…'}</p>}
                    {checkInResult?.member?.memberNo === member.memberNo && <p className={`mt-2 flex items-center gap-2 text-xs font-semibold ${checkInResult.result === 'ALLOWED' ? 'text-emerald-700' : 'text-rose-700'}`}>{checkInResult.result === 'ALLOWED' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}{checkInResult.result === 'ALLOWED' ? labels.allowed : labels.denied}: {checkInResult.reasonText}</p>}
                    {checkInResult?.member?.memberNo === member.memberNo && debtNote(checkInResult) && <p className="mt-1 text-xs font-bold text-amber-800" role="status">{debtNote(checkInResult)}</p>}
                    {checkInErrorMemberId === member.id && checkInError && <p className="mt-2 text-xs text-rose-700" role="alert">{checkInError}</p>}
                    {historyMemberId === member.id && <div className="mt-3 rounded-xl bg-slate-50 p-3">
                      {historyLoading ? <p className="flex items-center gap-2 text-xs text-slate-500"><LoaderCircle className="h-3.5 w-3.5 animate-spin" />{labels.loading}</p>
                        : historyError ? <p className="text-xs text-rose-700" role="alert">{historyError}</p>
                        : historyItems.length ? <ul className="space-y-2">{historyItems.map((item) => <li key={item.id} className="flex items-start justify-between gap-3 text-xs"><span className="min-w-0"><span className="block font-semibold text-slate-800">{item.reasonText}</span><span className="text-slate-500">{new Date(item.decidedAt).toLocaleString(isArabic ? 'ar-EG' : 'en-GB')}</span></span><span className={item.result === 'ALLOWED' ? 'font-bold text-emerald-700' : 'font-bold text-rose-700'}>{item.result === 'ALLOWED' ? labels.allowed : labels.denied}</span></li>)}</ul>
                        : <p className="text-xs text-slate-500">{labels.noHistory}</p>}
                    </div>}
                  </li>
                ))}
              </ul>
            </> : <p className="px-4 py-3 text-sm text-slate-500">{labels.noResults}</p>}
        </div>
      )}
    </section>
  );
}


function MemberSearchPhoto({ memberId }: { memberId: string }) {
  const [image, setImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiRequest<{ image: string }>(`/members/${memberId}/photo`)
      .then((photo) => { if (!cancelled) setImage(photo.image); })
      .catch(() => { if (!cancelled) setImage(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [memberId]);
  return <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-50">{image ? <img alt="" className="h-full w-full object-cover" src={image} /> : loading ? <LoaderCircle className="h-4 w-4 animate-spin text-slate-400" /> : <UserRound className="h-5 w-5 text-slate-300" />}</span>;
}
