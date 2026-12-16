import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeftRight, ChevronLeft, ChevronRight, LoaderCircle, Plus, RefreshCw, Search, UserRound, X } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { formatCurrency, formatDate, formatNumber } from '../../shared/formatters';
import SubscriptionsPanel from './SubscriptionsPanel';
import PaymentsPanel from './PaymentsPanel';
import MemberActivityTimeline from './MemberActivityTimeline';
import { MemberCodeCard, MemberFollowUpsPanel, MemberHealthPanel } from './MemberCarePanels';

type MemberListItem = {
  id: string;
  memberNo: number;
  fullName: string;
  phone: string;
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  homeBranchId: string;
  homeBranch: { code: string; name: string };
};

type MemberSubscription = {
  id: string;
  planName: string;
  startDate: string;
  endDate: string;
  state: string;
  price?: string;
  currency?: string;
  access: string;
  remainingSessions: number | null;
};

type MemberDetail = {
  id: string;
  memberNo: number;
  fullName: string;
  phone: string;
  gender: 'MALE' | 'FEMALE' | null;
  birthDate: string | null;
  identityType: 'NATIONAL_ID' | 'PASSPORT' | 'RESIDENCE_PERMIT' | 'OTHER' | null;
  identityNumber: string | null;
  identityOnFile: boolean;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianRelation: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  notes: string | null;
  homeBranchId: string;
  homeBranch: { code: string; name: string; currency: string };
  balance?: string;
  balanceCurrency?: string;
  subscriptions: MemberSubscription[];
  createdAt: string;
};

type MemberPageResponse = {
  items: MemberListItem[];
  total: number;
  page: number;
  pageSize: number;
};

type StatementLine = {
  branchId: string;
  postedAt: string;
  sourceType: string;
  sourceId: string | null;
  memo: string | null;
  charge: string;
  credit: string;
  balance: string;
  currency: string;
};

type Props = { isArabic: boolean; initialMemberId?: string | null };

type MemberForm = {
  fullName: string;
  phone: string;
  gender: '' | 'MALE' | 'FEMALE';
  birthDate: string;
  identityType: '' | 'NATIONAL_ID' | 'PASSPORT' | 'RESIDENCE_PERMIT' | 'OTHER';
  identityNumber: string;
  overrideReason: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelation: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  notes: string;
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
};

const emptyForm: MemberForm = {
  fullName: '',
  phone: '',
  gender: '',
  birthDate: '',
  identityType: '',
  identityNumber: '',
  overrideReason: '',
  guardianName: '',
  guardianPhone: '',
  guardianRelation: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  notes: '',
  status: 'ACTIVE',
};

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

function statusLabel(status: MemberDetail['status'] | MemberSubscription['state'], isArabic: boolean): string {
  const labels: Record<string, [string, string]> = {
    ACTIVE: ['نشط', 'Active'],
    INACTIVE: ['غير نشط', 'Inactive'],
    BLOCKED: ['محظور', 'Blocked'],
    FROZEN: ['مجمّد', 'Frozen'],
    SUSPENDED: ['موقوف', 'Suspended'],
    EXPIRED: ['منتهي', 'Expired'],
    CANCELLED: ['ملغي', 'Cancelled'],
    UPCOMING: ['قادم', 'Upcoming'],
  };
  const pair = labels[status] ?? [status, status];
  return pair[isArabic ? 0 : 1];
}

export default function MembersPage({ isArabic, initialMemberId = null }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const listRequestVersion = useRef(0);
  const detailRequestVersion = useRef(0);
  const canWrite = auth.hasPermission('member.write');
  const canReadFinancials = auth.hasPermission('member.finance.read');
  const canReadAudit = auth.hasPermission('audit.read');
  const canManageContacts = auth.hasPermission('member.contact.manage');
  const canOverrideIdentity = auth.hasPermission('member.identity.override');
  const canReadContacts = auth.hasPermission('member.contact.read') || canManageContacts;
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<MemberPageResponse | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MemberDetail | null>(null);
  const [statement, setStatement] = useState<StatementLine[] | null>(null);
  const [statementOpen, setStatementOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [form, setForm] = useState<MemberForm>(emptyForm);
  const [transferOpen, setTransferOpen] = useState(false);
  const [targetBranchId, setTargetBranchId] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [registrationRules, setRegistrationRules] = useState<{ requireIdentity: boolean; requireGuardianForMinors: boolean } | null>(null);

  const text = {
    title: isArabic ? 'الأعضاء' : 'Members',
    description: isArabic ? 'ملفات الأعضاء والبيانات الأساسية ضمن نطاق الفرع المصرح به.' : 'Member profiles and core records within your authorized branch scope.',
    search: isArabic ? 'ابحث بالاسم أو الهاتف أو رقم العضوية' : 'Search name, phone or member number',
    searchButton: isArabic ? 'بحث' : 'Search',
    add: isArabic ? 'إضافة عضو' : 'Add member',
    quickAdd: isArabic ? 'تسجيل سريع' : 'Quick add',
    count: isArabic ? 'عضو' : 'members',
    empty: isArabic ? 'لا يوجد أعضاء في هذا الفرع.' : 'No members in this branch yet.',
    noResults: isArabic ? 'لا توجد نتائج مطابقة للبحث.' : 'No members match this search.',
    retry: isArabic ? 'إعادة المحاولة' : 'Retry',
    previous: isArabic ? 'السابق' : 'Previous',
    next: isArabic ? 'التالي' : 'Next',
    page: isArabic ? 'صفحة' : 'Page',
    of: isArabic ? 'من' : 'of',
    memberNo: isArabic ? 'رقم العضوية' : 'Member no.',
    name: isArabic ? 'الاسم' : 'Name',
    phone: isArabic ? 'الهاتف' : 'Phone',
    branch: isArabic ? 'الفرع' : 'Branch',
    status: isArabic ? 'الحالة' : 'Status',
    profile: isArabic ? 'ملف العضو' : 'Member profile',
    select: isArabic ? 'اختر عضوًا لعرض ملفه.' : 'Select a member to view their profile.',
    loading: isArabic ? 'جارٍ تحميل الأعضاء…' : 'Loading members…',
    loadingProfile: isArabic ? 'جارٍ تحميل ملف العضو…' : 'Loading member profile…',
    save: isArabic ? 'حفظ' : 'Save',
    cancel: isArabic ? 'إلغاء' : 'Cancel',
    create: isArabic ? 'تسجيل عضو جديد' : 'Create member',
    edit: isArabic ? 'تعديل البيانات' : 'Edit details',
    transfer: isArabic ? 'نقل إلى فرع آخر' : 'Transfer branch',
    statement: isArabic ? 'كشف الحساب' : 'Account statement',
    subscriptions: isArabic ? 'الاشتراكات' : 'Subscriptions',
    balance: isArabic ? 'الرصيد المستحق' : 'Balance due',
    created: isArabic ? 'تاريخ التسجيل' : 'Created',
    gender: isArabic ? 'الجنس' : 'Gender',
    birthDate: isArabic ? 'تاريخ الميلاد' : 'Birth date',
    emergencyName: isArabic ? 'جهة اتصال الطوارئ' : 'Emergency contact',
    emergencyPhone: isArabic ? 'هاتف الطوارئ' : 'Emergency phone',
    notes: isArabic ? 'ملاحظات' : 'Notes',
    active: isArabic ? 'نشط' : 'Active',
    inactive: isArabic ? 'غير نشط' : 'Inactive',
    blocked: isArabic ? 'محظور' : 'Blocked',
    male: isArabic ? 'ذكر' : 'Male',
    female: isArabic ? 'أنثى' : 'Female',
    sessions: isArabic ? 'الجلسات المتبقية' : 'Sessions left',
    date: isArabic ? 'التاريخ' : 'Date',
    descriptionLabel: isArabic ? 'البيان' : 'Description',
    debit: isArabic ? 'مدين' : 'Debit',
    credit: isArabic ? 'دائن' : 'Credit',
    runningBalance: isArabic ? 'الرصيد' : 'Balance',
    noSubscriptions: isArabic ? 'لا توجد اشتراكات مسجلة.' : 'No subscriptions recorded.',
    noStatement: isArabic ? 'لا توجد حركات في كشف الحساب.' : 'No account statement entries.',
    chooseBranch: isArabic ? 'الفرع المستهدف' : 'Target branch',
    confirmTransfer: isArabic ? 'تأكيد النقل' : 'Confirm transfer',
    required: isArabic ? 'الاسم والهاتف مطلوبان.' : 'Name and phone are required.',
  };

  const loadMembers = useCallback(async (nextPage = 1, nextQuery = '') => {
    if (!branchId) {
      setData(null);
      setLoading(false);
      setListError(isArabic ? 'لا يوجد فرع نشط.' : 'No active branch.');
      return;
    }
    const version = ++listRequestVersion.current;
    setLoading(true);
    setListError(null);
    try {
      const params = new URLSearchParams({ branchId, page: String(nextPage), pageSize: '50' });
      if (nextQuery.trim()) params.set('q', nextQuery.trim());
      const result = await apiRequest<MemberPageResponse>(`/members?${params.toString()}`);
      if (version !== listRequestVersion.current || activeBranch.current !== branchId) return;
      setData(result);
      setPage(result.page);
    } catch (error) {
      if (version !== listRequestVersion.current || activeBranch.current !== branchId) return;
      setListError(errorMessage(error, isArabic ? 'تعذر تحميل الأعضاء.' : 'Could not load members.'));
    } finally {
      if (version === listRequestVersion.current && activeBranch.current === branchId) setLoading(false);
    }
  }, [branchId, isArabic]);

  const loadMember = useCallback(async (id: string, quiet = false, propagateError = false) => {
    const requestedBranch = branchId;
    const version = ++detailRequestVersion.current;
    setSelectedId(id);
    if (!quiet) setDetailLoading(true);
    setDetailError(null);
    setStatement(null);
    setStatementOpen(false);
    try {
      const result = await apiRequest<MemberDetail>(`/members/${id}`);
      if (version !== detailRequestVersion.current || activeBranch.current !== requestedBranch) return;
      setDetail(result);
    } catch (error) {
      if (version !== detailRequestVersion.current || activeBranch.current !== requestedBranch) return;
      if (!quiet) {
        setDetail(null);
        setDetailError(errorMessage(error, isArabic ? 'تعذر تحميل ملف العضو.' : 'Could not load member profile.'));
      }
      if (propagateError) throw error;
    } finally {
      if (!quiet && version === detailRequestVersion.current && activeBranch.current === requestedBranch) setDetailLoading(false);
    }
  }, [branchId, isArabic]);

  useEffect(() => {
    activeBranch.current = branchId;
    listRequestVersion.current += 1;
    detailRequestVersion.current += 1;
    setSelectedId(null);
    setDetail(null);
    setStatement(null);
    setFormMode(null);
    void loadMembers(1, '');
    setQuery('');
  }, [branchId, loadMembers]); // keyed by branch at the App boundary; reset the view when branch changes

  useEffect(() => {
    if (formMode !== 'create' || !branchId) {
      setRegistrationRules(null);
      return;
    }
    let cancelled = false;
    void apiRequest<{ settings: { requireIdentity: boolean; requireGuardianForMinors: boolean } }>(
      `/enrollments/options?branchId=${encodeURIComponent(branchId)}`,
    ).then((result) => {
      if (!cancelled) setRegistrationRules({
        requireIdentity: result.settings.requireIdentity,
        requireGuardianForMinors: result.settings.requireGuardianForMinors,
      });
    }).catch(() => {
      if (!cancelled) setRegistrationRules(null);
    });
    return () => { cancelled = true; };
  }, [formMode, branchId]);

  useEffect(() => {
    if (initialMemberId) {
      void loadMember(initialMemberId);
      return;
    }
    detailRequestVersion.current += 1;
    setSelectedId(null);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(false);
    setStatement(null);
    setStatementOpen(false);
  }, [initialMemberId, loadMember]);

  async function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await loadMembers(1, query);
  }

  function startCreate() {
    setActionError(null);
    setForm(emptyForm);
    setRegistrationRules(null);
    setFormMode('create');
    setSelectedId(null);
    setDetail(null);
  }

  function startEdit() {
    if (!detail) return;
    setActionError(null);
    setForm({
      fullName: detail.fullName,
      phone: detail.phone,
      gender: detail.gender ?? '',
      birthDate: detail.birthDate ?? '',
      identityType: detail.identityType ?? '',
      identityNumber: '',
      overrideReason: '',
      guardianName: detail.guardianName ?? '',
      guardianPhone: detail.guardianPhone ?? '',
      guardianRelation: detail.guardianRelation ?? '',
      emergencyContactName: detail.emergencyContactName ?? '',
      emergencyContactPhone: detail.emergencyContactPhone ?? '',
      notes: detail.notes ?? '',
      status: detail.status,
    });
    setFormMode('edit');
  }

  async function submitMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.fullName.trim() || !form.phone.trim()) {
      setActionError(text.required);
      return;
    }
    if (formMode === 'create' && (Boolean(form.identityType) !== Boolean(form.identityNumber.trim()))) {
      setActionError(isArabic ? 'أدخل نوع وثيقة الهوية ورقمها معاً.' : 'Enter both the identity document type and number.');
      return;
    }
    setSaving(true);
    setActionError(null);
    try {
      if (formMode === 'create') {
        const created = await apiRequest<MemberListItem>('/members', {
          method: 'POST',
          body: {
            fullName: form.fullName.trim(),
            phone: form.phone.trim(),
            homeBranchId: branchId,
            ...(form.gender ? { gender: form.gender } : {}),
            ...(form.birthDate ? { birthDate: form.birthDate } : {}),
            ...(form.identityType && form.identityNumber.trim() ? { identityType: form.identityType, identityNumber: form.identityNumber.trim() } : {}),
            ...(canOverrideIdentity && form.overrideReason.trim() ? { overrideReason: form.overrideReason.trim() } : {}),
            ...(canManageContacts && form.guardianName.trim() ? { guardianName: form.guardianName.trim() } : {}),
            ...(canManageContacts && form.guardianPhone.trim() ? { guardianPhone: form.guardianPhone.trim() } : {}),
            ...(canManageContacts && form.guardianRelation.trim() ? { guardianRelation: form.guardianRelation.trim() } : {}),
            ...(canManageContacts && form.emergencyContactName.trim() ? { emergencyContactName: form.emergencyContactName.trim() } : {}),
            ...(canManageContacts && form.emergencyContactPhone.trim() ? { emergencyContactPhone: form.emergencyContactPhone.trim() } : {}),
            ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
          },
        });
        setFormMode(null);
        setQuery('');
        await loadMembers(1, '');
        await loadMember(created.id);
      } else if (formMode === 'edit' && detail) {
        await apiRequest<MemberDetail>(`/members/${detail.id}`, {
          method: 'PATCH',
          body: {
            fullName: form.fullName.trim(),
            phone: form.phone.trim(),
            ...(form.gender ? { gender: form.gender } : {}),
            ...(form.birthDate ? { birthDate: form.birthDate } : {}),
            ...(canManageContacts ? {
              emergencyContactName: form.emergencyContactName.trim(),
              ...(form.emergencyContactPhone.trim() ? { emergencyContactPhone: form.emergencyContactPhone.trim() } : {}),
              guardianName: form.guardianName.trim(),
              guardianPhone: form.guardianPhone.trim(),
              guardianRelation: form.guardianRelation.trim(),
            } : {}),
            notes: form.notes,
            status: form.status,
          },
        });
        setFormMode(null);
        await loadMembers(page, query);
        await loadMember(detail.id);
      }
    } catch (error) {
      setActionError(errorMessage(error, isArabic ? 'تعذر حفظ بيانات العضو.' : 'Could not save member.'));
    } finally {
      setSaving(false);
    }
  }

  async function submitTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail || !targetBranchId || targetBranchId === detail.homeBranchId) return;
    setSaving(true);
    setActionError(null);
    try {
      await apiRequest<MemberDetail>(`/members/${detail.id}/transfer`, {
        method: 'POST',
        body: { homeBranchId: targetBranchId },
      });
      setTransferOpen(false);
      await loadMembers(1, query);
      await loadMember(detail.id);
    } catch (error) {
      setActionError(errorMessage(error, isArabic ? 'تعذر نقل العضو.' : 'Could not transfer member.'));
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatement() {
    if (!detail) return;
    if (statementOpen) {
      setStatementOpen(false);
      return;
    }
    setActionError(null);
    const requestedMemberId = detail.id;
    const requestedBranch = branchId;
    const version = detailRequestVersion.current;
    try {
      const lines = await apiRequest<StatementLine[]>(`/members/${requestedMemberId}/statement`);
      if (version !== detailRequestVersion.current || activeBranch.current !== requestedBranch) return;
      setStatement(lines);
      setStatementOpen(true);
    } catch (error) {
      if (version !== detailRequestVersion.current || activeBranch.current !== requestedBranch) return;
      setActionError(errorMessage(error, isArabic ? 'تعذر تحميل كشف الحساب.' : 'Could not load account statement.'));
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const branches = auth.branches.filter((branch) => branch.id !== detail?.homeBranchId);

  return (
    <div className="space-y-6" dir={isArabic ? 'rtl' : 'ltr'}>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{isArabic ? 'إدارة النادي' : 'CLUB MANAGEMENT'}</p>
          <h1 className="mt-2 text-2xl font-black text-slate-950">{text.title}</h1>
          <p className="mt-2 text-sm leading-7 text-slate-500">{text.description}</p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <button className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" onClick={startCreate} type="button">{text.quickAdd}</button>
            <a className="primary-button" href="#/members/new"><Plus className="h-4 w-4" />{text.add}</a>
          </div>
        )}
      </header>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,0.9fr)]">
        <section className="min-w-0 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <form className="mb-4 flex flex-col gap-2 sm:flex-row" onSubmit={submitSearch}>
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">{text.search}</span>
              <Search className="pointer-events-none absolute start-3 top-3.5 h-4 w-4 text-slate-400" aria-hidden="true" />
              <input className="form-control ps-10" onChange={(event) => setQuery(event.target.value)} placeholder={text.search} value={query} />
            </label>
            <button className="primary-button sm:min-w-24" type="submit"><Search className="h-4 w-4" />{text.searchButton}</button>
          </form>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500"><LoaderCircle className="h-5 w-5 animate-spin" />{text.loading}</div>
          ) : listError ? (
            <div className="rounded-2xl bg-rose-50 p-4 text-sm text-rose-700" role="alert">
              <p className="flex items-center gap-2"><AlertCircle className="h-4 w-4" />{listError}</p>
              <button className="mt-3 inline-flex items-center gap-2 font-bold underline" onClick={() => void loadMembers(page, query)} type="button"><RefreshCw className="h-4 w-4" />{text.retry}</button>
            </div>
          ) : data && data.items.length ? (
            <>
              <p className="mb-3 text-xs font-semibold text-slate-500">{formatNumber(data.total, locale)} {text.count}</p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] text-start text-sm">
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr><th className="px-3 py-3">{text.memberNo}</th><th className="px-3 py-3">{text.name}</th><th className="px-3 py-3">{text.phone}</th><th className="px-3 py-3">{text.branch}</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.items.map((member) => (
                      <tr key={member.id}>
                        <td className="px-3 py-3 font-bold tabular-nums">{formatNumber(member.memberNo, locale)}</td>
                        <td className="px-3 py-3"><button className="text-start font-semibold text-slate-900 underline-offset-4 hover:underline" onClick={() => {
                          const nextHash = `#/members/${encodeURIComponent(member.id)}`;
                          if (window.location.hash === nextHash) void loadMember(member.id);
                          else window.location.hash = nextHash;
                        }} type="button">{member.fullName}</button></td>
                        <td className="px-3 py-3 tabular-nums" dir="ltr">{member.phone}</td>
                        <td className="px-3 py-3 text-slate-500">{member.homeBranch.code}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500">
                <span>{text.page} {formatNumber(page, locale)} {text.of} {formatNumber(pages, locale)}</span>
                <div className="flex gap-2">
                  <button aria-label={text.previous} className="rounded-xl border border-slate-200 p-2 disabled:opacity-40" disabled={page <= 1} onClick={() => void loadMembers(page - 1, query)} type="button"><ChevronLeft className="h-4 w-4" /></button>
                  <button aria-label={text.next} className="rounded-xl border border-slate-200 p-2 disabled:opacity-40" disabled={page >= pages} onClick={() => void loadMembers(page + 1, query)} type="button"><ChevronRight className="h-4 w-4" /></button>
                </div>
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-sm text-slate-500"><UserRound className="mx-auto mb-3 h-8 w-8 text-slate-300" />{query.trim() ? text.noResults : text.empty}</div>
          )}
        </section>

        <section className="min-w-0 space-y-4">
          {formMode ? (
            <form className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" onSubmit={submitMember}>
              <div className="flex items-center justify-between gap-3"><h2 className="font-extrabold text-slate-900">{formMode === 'create' ? text.create : text.edit}</h2><button aria-label={text.cancel} className="icon-button" onClick={() => setFormMode(null)} type="button"><X className="h-4 w-4" /></button></div>
              <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.name} *</span><input className="form-control" minLength={2} maxLength={120} onChange={(event) => setForm({ ...form, fullName: event.target.value })} required value={form.fullName} /></label>
              <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.phone} *</span><input className="form-control" dir="ltr" maxLength={30} onChange={(event) => setForm({ ...form, phone: event.target.value })} required value={form.phone} /></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.gender}</span><select className="form-control" onChange={(event) => setForm({ ...form, gender: event.target.value as MemberForm['gender'] })} value={form.gender}><option value="">—</option><option value="MALE">{text.male}</option><option value="FEMALE">{text.female}</option></select></label>
                <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.birthDate}</span><input className="form-control" type="date" onChange={(event) => setForm({ ...form, birthDate: event.target.value })} value={form.birthDate} /></label>
              </div>
              {formMode === 'create' && !canManageContacts && registrationRules?.requireGuardianForMinors && (
                <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{isArabic ? 'إعدادات المؤسسة تتطلب بيانات ولي الأمر عند عدم معرفة العمر أو إذا كان العضو قاصراً. يلزم موظف يملك صلاحية إدارة بيانات الاتصال لإكمال التسجيل.' : 'Organization settings require guardian details when age is unknown or the member is a minor. A staff member with contact-management permission must complete this registration.'}</p>
              )}
              {formMode === 'create' && canOverrideIdentity && (
                <label className="block space-y-1.5"><span className="text-sm font-semibold">{isArabic ? 'سبب تجاوز شرط الهوية (إن لزم)' : 'Reason to override identity requirement (if needed)'}</span><textarea className="form-control" maxLength={500} onChange={(event) => setForm({ ...form, overrideReason: event.target.value })} value={form.overrideReason} /></label>
              )}
              {formMode === 'create' && (
                <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
                  <p className="text-sm font-bold text-slate-800">{isArabic ? 'وثيقة الهوية' : 'Identity document'}</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1.5"><span className="text-sm font-semibold">{isArabic ? 'نوع الوثيقة' : 'Document type'}{registrationRules?.requireIdentity ? ' *' : ''}</span>
                      <select className="form-control" onChange={(event) => setForm({ ...form, identityType: event.target.value as MemberForm['identityType'] })} value={form.identityType}>
                        <option value="">—</option><option value="NATIONAL_ID">{isArabic ? 'رقم وطني' : 'National ID'}</option><option value="PASSPORT">{isArabic ? 'جواز سفر' : 'Passport'}</option><option value="RESIDENCE_PERMIT">{isArabic ? 'إقامة' : 'Residence permit'}</option><option value="OTHER">{isArabic ? 'أخرى' : 'Other'}</option>
                      </select>
                    </label>
                    <label className="block space-y-1.5"><span className="text-sm font-semibold">{isArabic ? 'رقم الوثيقة' : 'Document number'}{registrationRules?.requireIdentity ? ' *' : ''}</span><input className="form-control" maxLength={40} onChange={(event) => setForm({ ...form, identityNumber: event.target.value })} value={form.identityNumber} /></label>
                  </div>
                </div>
              )}
              {canManageContacts && (
                <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
                  <p className="text-sm font-bold text-slate-800">{isArabic ? 'ولي الأمر وجهة اتصال الطوارئ' : 'Guardian and emergency contact'}</p>
                  {registrationRules?.requireGuardianForMinors && <p className="text-xs text-slate-500">{isArabic ? 'إذا لم يُدخل تاريخ الميلاد أو كان العضو دون 18 عاماً، يلزم اسم ولي الأمر ورقم هاتفه.' : 'If birth date is missing or the member is under 18, guardian name and phone are required.'}</p>}
                  <label className="block space-y-1.5"><span className="text-sm font-semibold">{isArabic ? 'اسم ولي الأمر' : 'Guardian name'}</span><input className="form-control" maxLength={120} onChange={(event) => setForm({ ...form, guardianName: event.target.value })} value={form.guardianName} /></label>
                  <label className="block space-y-1.5"><span className="text-sm font-semibold">{isArabic ? 'هاتف ولي الأمر' : 'Guardian phone'}</span><input className="form-control" dir="ltr" maxLength={30} onChange={(event) => setForm({ ...form, guardianPhone: event.target.value })} value={form.guardianPhone} /></label>
                  <label className="block space-y-1.5"><span className="text-sm font-semibold">{isArabic ? 'صلة القرابة' : 'Relationship'}</span><input className="form-control" maxLength={40} onChange={(event) => setForm({ ...form, guardianRelation: event.target.value })} value={form.guardianRelation} /></label>
                  <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.emergencyName}</span><input className="form-control" maxLength={120} onChange={(event) => setForm({ ...form, emergencyContactName: event.target.value })} value={form.emergencyContactName} /></label>
              <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.emergencyPhone}</span><input className="form-control" dir="ltr" maxLength={30} onChange={(event) => setForm({ ...form, emergencyContactPhone: event.target.value })} value={form.emergencyContactPhone} /></label>
              <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.emergencyPhone}</span><input className="form-control" dir="ltr" maxLength={30} onChange={(event) => setForm({ ...form, emergencyContactPhone: event.target.value })} value={form.emergencyContactPhone} /></label>
                </div>
              )}
              <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.notes}</span><textarea className="form-control min-h-24" maxLength={2000} onChange={(event) => setForm({ ...form, notes: event.target.value })} value={form.notes} /></label>
              {formMode === 'edit' && <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.status}</span><select className="form-control" onChange={(event) => setForm({ ...form, status: event.target.value as MemberForm['status'] })} value={form.status}><option value="ACTIVE">{text.active}</option><option value="INACTIVE">{text.inactive}</option><option value="BLOCKED">{text.blocked}</option></select></label>}
              {actionError && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{actionError}</p>}
              <div className="flex gap-2"><button className="primary-button flex-1" disabled={saving} type="submit">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}{text.save}</button><button className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold" onClick={() => setFormMode(null)} type="button">{text.cancel}</button></div>
            </form>
          ) : detailLoading ? (
            <div className="flex items-center justify-center gap-2 rounded-3xl border border-slate-200 bg-white p-12 text-sm text-slate-500"><LoaderCircle className="h-5 w-5 animate-spin" />{text.loadingProfile}</div>
          ) : detailError ? (
            <div className="rounded-3xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700" role="alert">{detailError}<button className="mt-3 block font-bold underline" onClick={() => selectedId && void loadMember(selectedId)} type="button">{text.retry}</button></div>
          ) : detail ? (
            <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-xs font-bold text-slate-400">{text.profile}</p><h2 className="mt-1 text-xl font-black text-slate-950">{detail.fullName}</h2><p className="mt-1 text-sm text-slate-500">#{formatNumber(detail.memberNo, locale)} · {detail.homeBranch.name}</p></div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{statusLabel(detail.status, isArabic)}</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{text.phone}</p><p className="mt-1 font-semibold tabular-nums" dir="ltr">{detail.phone}</p></div>
                {canReadFinancials && <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{text.balance}</p><p className="mt-1 font-bold tabular-nums">{formatCurrency(detail.balance ?? "0", detail.balanceCurrency ?? detail.homeBranch.currency, locale)}</p></div>}
                <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{text.created}</p><p className="mt-1 text-sm">{formatDate(detail.createdAt, locale)}</p></div>
                {canReadContacts && <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{text.emergencyName}</p><p className="mt-1 text-sm">{detail.emergencyContactName || '—'}</p></div>}
                {canReadContacts && <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{isArabic ? 'ولي الأمر' : 'Guardian'}</p><p className="mt-1 text-sm">{detail.guardianName || '—'} · {detail.guardianPhone || '—'}</p></div>}
              </div>
              {canWrite && <div className="flex flex-wrap gap-2"><button className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold" onClick={startEdit} type="button">{text.edit}</button>{auth.branches.length > 1 && <button className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold" onClick={() => { setTargetBranchId(branches[0]?.id ?? ''); setTransferOpen(true); }} type="button"><ArrowLeftRight className="me-2 inline h-4 w-4" />{text.transfer}</button>}</div>}
              {transferOpen && <form className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4" onSubmit={submitTransfer}><label className="block space-y-1.5"><span className="text-sm font-bold">{text.chooseBranch}</span><select className="form-control" onChange={(event) => setTargetBranchId(event.target.value)} value={targetBranchId}>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.code} — {branch.name}</option>)}</select></label><div className="flex gap-2"><button className="primary-button" disabled={saving || !targetBranchId} type="submit">{text.confirmTransfer}</button><button className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold" onClick={() => setTransferOpen(false)} type="button">{text.cancel}</button></div></form>}
              <SubscriptionsPanel
                key={`subscriptions-${detail.id}`}
                memberId={detail.id}
                memberStatus={detail.status}
                subscriptions={detail.subscriptions}
                branchId={branchId}
                canDiscount={auth.hasPermission('discount.apply')}
                canSell={auth.hasPermission('subscription.sell')}
                canFreeze={auth.hasPermission('subscription.freeze')}
                canCancel={auth.hasPermission('subscription.cancel')}
                canEdit={auth.hasPermission('subscription.edit')}
                canChangeSeller={auth.hasPermission('subscription.seller.update')}
                canActivate={auth.hasPermission('subscription.activation')}
                canBackdateFreeze={auth.hasPermission('subscription.freeze.backdate')}
                canReadFinancials={canReadFinancials}
                isArabic={isArabic}
                onChanged={() => loadMember(detail.id, true, true)}
              />
              <PaymentsPanel
                key={`payments-${detail.id}`}
                memberId={detail.id}
                branchId={branchId}
                branchCurrency={auth.branches.find((branch) => branch.id === branchId)?.currency ?? detail.homeBranch.currency}
                subscriptions={detail.subscriptions}
                canCollect={auth.hasPermission('payment.collect')}
                canReadInvoices={auth.hasPermission('invoice.read')}
                canManageCash={auth.hasPermission('cash.session')}
                canRefund={auth.hasPermission('payment.refund')}
                isArabic={isArabic}
                onChanged={() => loadMember(detail.id, true, true)}
              />
              <MemberCodeCard isArabic={isArabic} key={`code-${detail.id}`} memberId={detail.id} />
              {auth.hasPermission('member.followup.manage') && <MemberFollowUpsPanel isArabic={isArabic} key={`follow-ups-${detail.id}`} memberId={detail.id} />}
              {auth.hasPermission('member.health.read') && <MemberHealthPanel canWrite={auth.hasPermission('member.health.write')} isArabic={isArabic} key={`health-${detail.id}`} memberId={detail.id} />}
              {canReadFinancials && (
                <div className="border-t border-slate-100 pt-4">
                  <button
                    className="text-sm font-bold text-slate-800 underline underline-offset-4"
                    onClick={() => void toggleStatement()}
                    type="button"
                  >
                    {statementOpen ? text.cancel : text.statement}
                  </button>
                  {statementOpen && (
                    <div className="mt-3">
                      {statement?.length ? (
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[32rem] text-start text-xs">
                            <thead className="border-b border-slate-200 text-slate-500">
                              <tr>
                                <th className="p-2">{text.date}</th>
                                <th className="p-2">{text.descriptionLabel}</th>
                                <th className="p-2">{text.debit}</th>
                                <th className="p-2">{text.credit}</th>
                                <th className="p-2">{text.runningBalance}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {statement.map((line, index) => (
                                <tr key={`${line.sourceId ?? line.sourceType}-${index}`}>
                                  <td className="whitespace-nowrap p-2">{formatDate(line.postedAt, locale, { dateStyle: 'short' })}</td>
                                  <td className="p-2">{line.memo || line.sourceType}</td>
                                  <td className="p-2 tabular-nums">{formatCurrency(line.charge, line.currency, locale)}</td>
                                  <td className="p-2 tabular-nums">{formatCurrency(line.credit, line.currency, locale)}</td>
                                  <td className="p-2 tabular-nums">{formatCurrency(line.balance, line.currency, locale)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-sm text-slate-500">{text.noStatement}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
              {canReadAudit && (
                <MemberActivityTimeline
                  key={`activity-${detail.id}-${branchId}`}
                  memberId={detail.id}
                  branchId={branchId}
                  isArabic={isArabic}
                />
              )}
            </div>
          ) : (
            <div className="grid min-h-64 place-items-center rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500"><div><UserRound className="mx-auto mb-3 h-8 w-8 text-slate-300" />{text.select}</div></div>
          )}
          {actionError && !formMode && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{actionError}</p>}
        </section>
      </div>
    </div>
  );
}
