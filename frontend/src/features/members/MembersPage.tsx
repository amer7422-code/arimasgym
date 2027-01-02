import { statusTone, StatusBadge } from '../../shared/ui/StatusBadge';
import type { VisitDays } from '../../shared/visitDays';
import { PageIcon } from '../../shared/ui/PageIcon';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { EmptyState } from '../../shared/ui/Primitives';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeftRight, LoaderCircle, Plus, RefreshCw, X } from 'lucide-react';
import { AlertCircle, Copy, Download, UserRound, Search } from '../../shared/ui/solidGlyphs';
import { BackChevron, ForwardChevron } from '../../shared/ui/DirectionIcons';
import { ClearSearchButton } from '../../shared/ui/SearchField';
import { PhoneBackButton, showFromTop } from '../../shared/ui/PhoneBackButton';
import { ApiError, apiRequest } from '../../api/client';
import { isShown, useScreenLayout } from '../../shared/screenLayout/screenLayouts';
import { useAuth } from '../../auth/AuthProvider';
import { formatCurrency, formatDate, formatNumber } from '../../shared/formatters';
import SubscriptionsPanel from './SubscriptionsPanel';
import MemberChangeHistory, { type MemberChangeEntry } from './MemberChangeHistory';
import PaymentsPanel from './PaymentsPanel';
import MemberActivityTimeline from './MemberActivityTimeline';
import MemberAttendanceCalendar from '../attendance/MemberAttendanceCalendar';
import { MemberCodeCard, MemberFollowUpsPanel, MemberHealthPanel } from './MemberCarePanels';
import { MemberPointsPanel } from './MemberPointsPanel';
import { Monogram } from '../../shared/ui/Shapes';
import MemberPhotoPicker from './MemberPhotoPicker';
import MemberProfilePhoto from './MemberProfilePhoto';
import TrainerSessionsPanel from './TrainerSessionsPanel';
import MemberFeedbackPanel from '../feedback/MemberFeedbackPanel';
import LinkedTasks from '../tasks/LinkedTasks';
import MemberFitnessPanel from '../fitness/MemberFitnessPanel';
import ServiceBalancesPanel from '../services/ServiceBalancesPanel';
import MemberBookingsPanel from '../services/MemberBookingsPanel';
import FreezeDaysSalePanel from '../services/FreezeDaysSalePanel';
import { downloadText } from '../hr/attendanceCsv';
import { membersCsv, type MembersExport } from './membersExport';

// SMALL-01: a member by name, for a file merged into another one.
type MemberRef = { id: string; memberNo: number; fullName: string };

type MemberListItem = {
  id: string;
  memberNo: number;
  fullName: string;
  // MEM-ADD-005: null when the member was added without a phone.
  phone: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  homeBranchId: string;
  homeBranch: { code: string; name: string };
  // SMALL-01: the member this file was merged into; such a file shows only in a search.
  mergedInto?: MemberRef | null;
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
  // TRN-SESS-01: null when the package carries no trainer sessions.
  remainingTrainerSessions?: number | null;
  // PKG-DAYS-01: attendance days used and left in the current period.
  visitDays?: VisitDays | null;
};

type MemberDetail = {
  id: string;
  memberNo: number;
  fullName: string;
  phone: string | null;
  // MEM-ADD-005: null without member.contact.read.
  email?: string | null;
  gender: 'MALE' | 'FEMALE' | null;
  birthDate: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  // Without member.contact.read the server sends no contacts; the screen hides them and never sends them back.
  contactsHidden?: boolean;
  // The number is null without member.identity.read; identityOnFile still says whether one is stored.
  identityType?: MemberForm['identityType'] | null;
  identityNumber?: string | null;
  identityOnFile?: boolean;
  guardianName?: string | null;
  guardianPhone?: string | null;
  guardianRelation?: string | null;
  // MEM-ADD-004: a photo is stored; it is fetched on its own.
  hasPhoto?: boolean;
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  notes: string | null;
  homeBranchId: string;
  homeBranch: { code: string; name: string; currency: string };
  balance?: string;
  balanceCurrency?: string;
  subscriptions: MemberSubscription[];
  // SUB-CHANGE-01: package changes, the indicator when they pass the settings' threshold, and the history (null while
  // the history setting is off).
  changeCount?: number;
  changeIndicator?: boolean;
  changeHistory?: MemberChangeEntry[] | null;
  // SMALL-01: this file is closed and its work goes on in that member's file, or these files were merged into it.
  mergedInto?: MemberRef | null;
  mergedAt?: string | null;
  mergeReason?: string | null;
  mergedFrom?: MemberRef[];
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

type Props = {
  isArabic: boolean;
  initialMemberId?: string | null;
  initialAction?: 'edit' | 'sell' | null;
  /** Opens the review of duplicates; left out for staff who may not use it. */
  onOpenDuplicates?: (() => void) | undefined;
};

type MemberForm = {
  fullName: string;
  phone: string;
  email: string;
  gender: '' | 'MALE' | 'FEMALE';
  birthDate: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  notes: string;
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  identityType: '' | 'NATIONAL_ID' | 'PASSPORT' | 'RESIDENCE_PERMIT' | 'OTHER';
  identityNumber: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelation: string;
  overrideReason: string;
  photo: string;
};

const emptyForm: MemberForm = {
  fullName: '',
  phone: '',
  email: '',
  gender: '',
  birthDate: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  notes: '',
  status: 'ACTIVE',
  identityType: '',
  identityNumber: '',
  guardianName: '',
  guardianPhone: '',
  guardianRelation: '',
  overrideReason: '',
  photo: '',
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

export default function MembersPage({ isArabic, initialMemberId = null, initialAction = null, onOpenDuplicates }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const listRequestVersion = useRef(0);
  const detailRequestVersion = useRef(0);
  const canWrite = auth.hasPermission('member.write');
  // SET-LAYOUT-02: what the club shows on this screen (Settings → Customers → members screen). Hiding never grants a permission.
  const layout = useScreenLayout('members');
  const show = (group: 'buttons' | 'columns', key: string) => isShown(layout, group, key);
  const canReadFinancials = auth.hasPermission('member.finance.read');
  const canReadAudit = auth.hasPermission('audit.read');
  const canReadAttendance = auth.hasPermission('checkin.history.read');
  const selectedBranchTimezone = auth.branches.find((item) => item.id === branchId)?.timezone ?? 'Africa/Khartoum';
  const canReadIdentity = auth.hasPermission('member.identity.read');
  const canOverrideRules = auth.hasPermission('member.identity.override');
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [query, setQuery] = useState('');
  const [searchMethodsEnabled, setSearchMethodsEnabled] = useState(false);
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
  const [moveSubscriptions, setMoveSubscriptions] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const canExport = auth.hasPermission('member.export') && show('buttons', 'exportMembers');
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState<{ bad: boolean; text: string } | null>(null);
  // SET-PHONE-01: below xl the open file (or form) takes the place of the list instead of opening under it.
  const fileShown = Boolean(formMode || selectedId);
  const filePane = useRef<HTMLElement>(null);
  useEffect(() => { if (fileShown) showFromTop(filePane.current, 'xl'); }, [fileShown, selectedId]);

  const text = {
    title: isArabic ? 'الأعضاء' : 'Members',
    description: isArabic ? 'ملفات الأعضاء والبيانات الأساسية ضمن نطاق الفرع المصرح به.' : 'Member profiles and core records within your authorized branch scope.',
    search: isArabic ? 'ابحث بالاسم أو الهاتف أو رقم العضوية' : 'Search name, phone or member number',
    searchButton: isArabic ? 'بحث' : 'Search',
    searchMethods: isArabic ? 'طرق البحث' : 'Search methods',
    enableSearchMethods: isArabic ? 'تفعيل' : 'Enable',
    disableSearchMethods: isArabic ? 'إيقاف' : 'Disable',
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
    email: isArabic ? 'البريد الإلكتروني' : 'Email',
    branch: isArabic ? 'الفرع' : 'Branch',
    status: isArabic ? 'الحالة' : 'Status',
    profile: isArabic ? 'ملف العضو' : 'Member profile',
    backToList: isArabic ? 'كل الأعضاء' : 'All members',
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
    identityType: isArabic ? 'نوع الوثيقة' : 'Document type',
    identityNumber: isArabic ? 'رقم الوثيقة' : 'Document number',
    idTypes: { NATIONAL_ID: isArabic ? 'بطاقة وطنية' : 'National ID', PASSPORT: isArabic ? 'جواز سفر' : 'Passport', RESIDENCE_PERMIT: isArabic ? 'إقامة' : 'Residence permit', OTHER: isArabic ? 'أخرى' : 'Other' } as Record<string, string>,
    guardian: isArabic ? 'ولي الأمر' : 'Guardian',
    guardianName: isArabic ? 'اسم ولي الأمر' : 'Guardian name',
    guardianPhone: isArabic ? 'هاتف ولي الأمر' : 'Guardian phone',
    guardianRelation: isArabic ? 'صلة القرابة' : 'Relation',
    overrideReason: isArabic ? 'سبب تجاوز الشرط (عند الحاجة)' : 'Reason to pass a rule (if needed)',
    rulesHint: isArabic ? 'قد تطلب إعدادات الاشتراكات الهوية، وتاريخ الميلاد أو ولي الأمر لمن هم دون 18.' : 'The subscription settings may require an ID, and a birth date or a guardian for under 18.',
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
    moveSubscriptions: isArabic ? 'نقل اشتراك الفرع الأساسي معه' : 'Move the home-branch subscription too',
    moveSubscriptionsOn: isArabic ? 'يدخل العضو الفرع الجديد باشتراكه الحالي، ولا يتغير السعر أو التاريخ أو الرصيد.' : 'The member enters the new branch with the current subscription. Price, dates and balances stay the same.',
    moveSubscriptionsOff: isArabic ? 'يبقى الاشتراك صالحاً في الفرع القديم فقط، ولن يدخل به العضو الفرع الجديد.' : 'The subscription stays valid at the old branch only, so it does not open the new branch.',
    exportMembers: isArabic ? 'تنزيل القائمة' : 'Download the list',
    duplicates: isArabic ? 'مراجعة المكرر' : 'Review duplicates',
    merged: isArabic ? 'مدموج في' : 'Merged into',
    mergedFile: isArabic ? 'هذا الملف مغلق لأنه دُمج في ملف آخر. يكمل العمل في الملف الآخر، وتبقى هنا الدفعات القديمة.' : 'This file is closed because it was merged into another one. Work goes on in the other file; the old payments stay here.',
    mergedFrom: isArabic ? 'ملفات دُمجت في هذا الملف' : 'Files merged into this one',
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
      if (nextQuery.trim()) {
        params.set('q', nextQuery.trim());
        // A search also finds a file that was merged, so an old member number still leads to the right one.
        params.set('includeMerged', 'true');
      }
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
    setSearchMethodsEnabled(false);
  }, [branchId, loadMembers]); // keyed by branch at the App boundary; reset the view when branch changes

  useEffect(() => {
    if (initialMemberId) {
      void loadMember(initialMemberId);
      return;
    }
    detailRequestVersion.current += 1;
    setFormMode((mode) => (mode === 'edit' ? null : mode));
    setSelectedId(null);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(false);
    setStatement(null);
    setStatementOpen(false);
  }, [initialMemberId, loadMember]);

  useEffect(() => {
    if (!initialMemberId || detail?.id !== initialMemberId || !initialAction) return;
    if (initialAction === 'edit' && formMode !== 'edit' && detail) {
      setActionError(null);
      setForm({
        fullName: detail.fullName,
        phone: detail.phone ?? '',
        email: detail.email ?? '',
        gender: detail.gender ?? '',
        birthDate: detail.birthDate ?? '',
        emergencyContactName: detail.emergencyContactName ?? '',
        emergencyContactPhone: detail.emergencyContactPhone ?? '',
        notes: detail.notes ?? '',
        identityType: detail.identityType ?? '',
        identityNumber: detail.identityNumber ?? '',
        guardianName: detail.guardianName ?? '',
        guardianPhone: detail.guardianPhone ?? '',
        guardianRelation: detail.guardianRelation ?? '',
        overrideReason: '',
        photo: '',
        status: detail.status,
      });
      setFormMode('edit');
    }
    if (initialAction === 'sell') document.getElementById('member-subscriptions-heading')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [detail?.id, formMode, initialAction, initialMemberId]);

  // The address of an open file names the member, so going back to the list drops it too.
  function closeFile() {
    setFormMode(null);
    setActionError(null);
    if (/^#\/members\/./.test(window.location.hash)) window.location.hash = '#/members';
    else { detailRequestVersion.current += 1; setSelectedId(null); setDetail(null); setDetailLoading(false); }
  }

  async function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!searchMethodsEnabled) return;
    await loadMembers(1, query);
  }

  function toggleSearchMethods() {
    const nextEnabled = !searchMethodsEnabled;
    setSearchMethodsEnabled(nextEnabled);
    if (!nextEnabled) {
      setQuery('');
      void loadMembers(1, '');
    }
  }

  function startCreate() {
    setActionError(null);
    setForm(emptyForm);
    setFormMode('create');
    setSelectedId(null);
    setDetail(null);
  }

  function startEdit() {
    if (!detail) return;
    setActionError(null);
    setForm({
      fullName: detail.fullName,
      phone: detail.phone ?? '',
      email: detail.email ?? '',
      gender: detail.gender ?? '',
      birthDate: detail.birthDate ?? '',
      emergencyContactName: detail.emergencyContactName ?? '',
      emergencyContactPhone: detail.emergencyContactPhone ?? '',
      notes: detail.notes ?? '',
      identityType: detail.identityType ?? '',
      identityNumber: detail.identityNumber ?? '',
      guardianName: detail.guardianName ?? '',
      guardianPhone: detail.guardianPhone ?? '',
      guardianRelation: detail.guardianRelation ?? '',
      overrideReason: '',
      photo: '',
      status: detail.status,
    });
    setFormMode('edit');
  }

  async function submitMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const phoneNeeded = !(formMode === 'edit' && detail && !detail.phone);
    if (!form.fullName.trim() || (phoneNeeded && !form.phone.trim())) {
      setActionError(text.required);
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
            ...(form.email.trim() ? { email: form.email.trim() } : {}),
            ...(form.gender ? { gender: form.gender } : {}),
            ...(form.birthDate ? { birthDate: form.birthDate } : {}),
            ...(form.emergencyContactName.trim() ? { emergencyContactName: form.emergencyContactName.trim() } : {}),
            ...(form.emergencyContactPhone.trim() ? { emergencyContactPhone: form.emergencyContactPhone.trim() } : {}),
            ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
            ...(form.identityType && form.identityNumber.trim() ? { identityType: form.identityType, identityNumber: form.identityNumber.trim() } : {}),
            ...(form.guardianName.trim() ? { guardianName: form.guardianName.trim() } : {}),
            ...(form.guardianPhone.trim() ? { guardianPhone: form.guardianPhone.trim() } : {}),
            ...(form.guardianRelation.trim() ? { guardianRelation: form.guardianRelation.trim() } : {}),
            ...(canOverrideRules && form.overrideReason.trim() ? { overrideReason: form.overrideReason.trim() } : {}),
            ...(form.photo ? { photo: form.photo } : {}),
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
            ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
            ...(detail.contactsHidden ? {} : { email: form.email.trim() }),
            ...(form.gender ? { gender: form.gender } : {}),
            ...(form.birthDate ? { birthDate: form.birthDate } : {}),
            ...(detail.contactsHidden ? {} : { emergencyContactName: form.emergencyContactName.trim() }),
            ...(!detail.contactsHidden && form.emergencyContactPhone.trim() ? { emergencyContactPhone: form.emergencyContactPhone.trim() } : {}),
            ...(canReadIdentity && form.identityType && form.identityNumber.trim() ? { identityType: form.identityType, identityNumber: form.identityNumber.trim() } : {}),
            ...(detail.contactsHidden ? {} : { guardianName: form.guardianName.trim(), guardianRelation: form.guardianRelation.trim() }),
            ...(!detail.contactsHidden && form.guardianPhone.trim() ? { guardianPhone: form.guardianPhone.trim() } : {}),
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
        // BR-LINK-01: home-branch subscriptions follow the member unless the switch is off.
        body: { homeBranchId: targetBranchId, ...(moveSubscriptions ? {} : { moveSubscriptions: false }) },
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

  async function exportMembers() {
    if (!branchId || exporting) return;
    setExporting(true);
    setExportNote(null);
    try {
      const params = new URLSearchParams({ branchId });
      if (query.trim()) params.set('q', query.trim());
      const result = await apiRequest<MembersExport>(`/members/export?${params.toString()}`);
      if (activeBranch.current !== branchId) return;
      downloadText(`members-${new Date().toISOString().slice(0, 10)}.csv`, membersCsv(result.rows, isArabic));
      const count = formatNumber(result.rows.length, locale);
      setExportNote({
        bad: false,
        text: result.cut
          ? (isArabic ? `نُزّل أول ${count} عضو من ${formatNumber(result.total, locale)}. ابحث لتنزيل مجموعة أصغر.` : `The first ${count} of ${formatNumber(result.total, locale)} members were downloaded. Search to download a smaller group.`)
          : (isArabic ? `عدد الأعضاء في الملف: ${count}.` : `Members in the file: ${count}.`),
      });
    } catch (error) {
      setExportNote({ bad: true, text: errorMessage(error, isArabic ? 'تعذر تنزيل القائمة.' : 'Could not download the list.') });
    } finally {
      setExporting(false);
    }
  }

  // SMALL-01: a merged file is only read; what goes on is in the other member's file.
  const closed = Boolean(detail?.mergedInto);
  const mergedFrom = detail?.mergedFrom ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const branches = auth.branches.filter((branch) => branch.id !== detail?.homeBranchId);

  return (
    <div className="space-y-6" dir={isArabic ? 'rtl' : 'ltr'}>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{isArabic ? 'إدارة النادي' : 'CLUB MANAGEMENT'}</p>
          <h1 className="mt-2 text-2xl font-black text-slate-950"><PageIcon name="members" />{text.title}</h1>
          <p className="mt-2 text-sm leading-7 text-slate-500">{text.description}</p>
        </div>
        {(canWrite || canExport || onOpenDuplicates) && (
          <div className="flex flex-wrap gap-2">
            {onOpenDuplicates && show('buttons', 'duplicates') && <button className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" onClick={onOpenDuplicates} type="button"><Copy aria-hidden="true" className="h-4 w-4" />{text.duplicates}</button>}
            {canExport && <button className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" disabled={exporting || !branchId} onClick={() => void exportMembers()} type="button">{exporting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download aria-hidden="true" className="h-4 w-4" />}{text.exportMembers}</button>}
            {canWrite && show('buttons', 'quickAdd') && <button className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" onClick={startCreate} type="button">{text.quickAdd}</button>}
            {canWrite && <a className="primary-button" href="#/members/new"><Plus className="h-4 w-4" />{text.add}</a>}
          </div>
        )}
      </header>
      {exportNote && <p className={`rounded-2xl p-3 text-sm ${exportNote.bad ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-800'}`} role={exportNote.bad ? 'alert' : 'status'}>{exportNote.text}</p>}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,0.9fr)]">
        <section className={`min-w-0 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${fileShown ? 'hidden xl:block' : ''}`}>
          <section aria-label={text.searchMethods} className="mb-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-700">{text.searchMethods}</h2>
              <button aria-pressed={searchMethodsEnabled} className={searchMethodsEnabled ? 'secondary-button' : 'primary-button'} onClick={toggleSearchMethods} type="button">
                {searchMethodsEnabled ? text.disableSearchMethods : text.enableSearchMethods}
              </button>
            </div>
            {searchMethodsEnabled && <form className="flex flex-col gap-2 sm:flex-row" onSubmit={submitSearch}>
              <div className="relative min-w-0 flex-1"><label>
                <span className="sr-only">{text.search}</span>
                <Search className="pointer-events-none absolute start-3 top-3.5 h-4 w-4 text-slate-400" aria-hidden="true" />
                <input autoFocus autoComplete="off" className="form-control ps-10! pe-10!" enterKeyHint="search" onChange={(event) => setQuery(event.target.value)} placeholder={text.search} value={query} />
              </label><ClearSearchButton label={isArabic ? 'مسح النص' : 'Clear text'} onClear={() => setQuery('')} shown={query !== ''} /></div>
              <button className="primary-button sm:min-w-24" type="submit"><Search className="h-4 w-4" />{text.searchButton}</button>
            </form>}
          </section>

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
                    <tr><th className="px-3 py-3">{text.memberNo}</th><th className="px-3 py-3">{text.name}</th>{show('columns', 'phone') && <th className="px-3 py-3">{text.phone}</th>}{show('columns', 'branch') && <th className="px-3 py-3">{text.branch}</th>}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.items.map((member) => (
                      <tr key={member.id}>
                        <td className="px-3 py-3 font-bold tabular-nums">{formatNumber(member.memberNo, locale)}</td>
                        <td className="px-3 py-3"><span className="flex items-center gap-3"><Monogram id={member.id} name={member.fullName} /><button className="text-start font-semibold text-slate-900 underline-offset-4 hover:underline" onClick={() => {
                          const nextHash = `#/members/${encodeURIComponent(member.id)}`;
                          if (window.location.hash === nextHash) void loadMember(member.id);
                          else window.location.hash = nextHash;
                        }} type="button">{member.fullName}{member.mergedInto && <span className="block text-xs font-normal text-slate-500">{text.merged} #{formatNumber(member.mergedInto.memberNo, locale)}</span>}</button></span></td>
                        {show('columns', 'phone') && <td className="px-3 py-3 tabular-nums" dir="ltr">{member.phone || '—'}</td>}
                        {show('columns', 'branch') && <td className="px-3 py-3 text-slate-500">{member.homeBranch.code}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500">
                <span>{text.page} {formatNumber(page, locale)} {text.of} {formatNumber(pages, locale)}</span>
                <div className="flex gap-2">
                  <button aria-label={text.previous} className="rounded-xl border border-slate-200 p-2 disabled:opacity-40" disabled={page <= 1} onClick={() => void loadMembers(page - 1, query)} type="button"><BackChevron /></button>
                  <button aria-label={text.next} className="rounded-xl border border-slate-200 p-2 disabled:opacity-40" disabled={page >= pages} onClick={() => void loadMembers(page + 1, query)} type="button"><ForwardChevron /></button>
                </div>
              </div>
            </>
          ) : (
            <EmptyState
              action={query.trim()
                ? <button className="secondary-button" onClick={() => { setQuery(''); void loadMembers(1, ''); }} type="button">{isArabic ? 'عرض كل الأعضاء' : 'Show all members'}</button>
                : canWrite && <a className="primary-button" href="#/members/new">{isArabic ? 'سجّل أول عضو' : 'Register the first member'}</a>}
              icon={<UserRound className="h-6 w-6" />}
            >{query.trim() ? text.noResults : text.empty}</EmptyState>
          )}
        </section>

        <section className={`min-w-0 scroll-mt-24 space-y-4 ${fileShown ? '' : 'hidden xl:block'}`} ref={filePane}>
          {fileShown && <PhoneBackButton label={text.backToList} onClick={closeFile} wideFrom="xl" />}
          {formMode ? (
            <form className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" onSubmit={submitMember}>
              <div className="flex items-center justify-between gap-3"><h2 className="font-extrabold text-slate-900">{formMode === 'create' ? text.create : text.edit}</h2><button aria-label={text.cancel} className="icon-button" onClick={() => setFormMode(null)} type="button"><X className="h-4 w-4" /></button></div>
              {formMode === 'create' && <MemberPhotoPicker isArabic={isArabic} onChange={(photo) => setForm({ ...form, photo })} value={form.photo} />}
              <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.name} *</span><input className="form-control" minLength={2} maxLength={120} onChange={(event) => setForm({ ...form, fullName: event.target.value })} required value={form.fullName} /></label>
              {(() => { const phoneNeeded = !(formMode === 'edit' && detail && !detail.phone); return (<label className="block space-y-1.5"><span className="text-sm font-semibold">{text.phone}{phoneNeeded ? ' *' : ''}</span><input className="form-control" dir="ltr" maxLength={30} onChange={(event) => setForm({ ...form, phone: event.target.value })} required={phoneNeeded} value={form.phone} /></label>); })()}
              {!(formMode === 'edit' && detail?.contactsHidden) && <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.email}</span><input className="form-control" dir="ltr" inputMode="email" maxLength={254} onChange={(event) => setForm({ ...form, email: event.target.value })} type="email" value={form.email} /></label>}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.gender}</span><select className="form-control" onChange={(event) => setForm({ ...form, gender: event.target.value as MemberForm['gender'] })} value={form.gender}><option value="">—</option><option value="MALE">{text.male}</option><option value="FEMALE">{text.female}</option></select></label>
                <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.birthDate}</span><input className="form-control" type="date" onChange={(event) => setForm({ ...form, birthDate: event.target.value })} value={form.birthDate} /></label>
              </div>
              {!(formMode === 'edit' && detail?.contactsHidden) && <><label className="block space-y-1.5"><span className="text-sm font-semibold">{text.emergencyName}</span><input className="form-control" maxLength={120} onChange={(event) => setForm({ ...form, emergencyContactName: event.target.value })} value={form.emergencyContactName} /></label>
              <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.emergencyPhone}</span><input className="form-control" dir="ltr" maxLength={30} onChange={(event) => setForm({ ...form, emergencyContactPhone: event.target.value })} value={form.emergencyContactPhone} /></label></>}
              {(formMode === 'create' || canReadIdentity) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.identityType}</span><select className="form-control" onChange={(event) => setForm({ ...form, identityType: event.target.value as MemberForm['identityType'] })} value={form.identityType}><option value="">—</option>{Object.entries(text.idTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                  <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.identityNumber}</span><input className="form-control" dir="ltr" maxLength={40} onChange={(event) => setForm({ ...form, identityNumber: event.target.value })} value={form.identityNumber} /></label>
                </div>
              )}
              {!(formMode === 'edit' && detail?.contactsHidden) && (
                <fieldset className="grid gap-3 rounded-2xl border border-slate-200 p-3 sm:grid-cols-3">
                  <legend className="px-1 text-sm font-semibold">{text.guardian}</legend>
                  <label className="block space-y-1.5"><span className="text-xs font-semibold">{text.guardianName}</span><input className="form-control" maxLength={120} onChange={(event) => setForm({ ...form, guardianName: event.target.value })} value={form.guardianName} /></label>
                  <label className="block space-y-1.5"><span className="text-xs font-semibold">{text.guardianPhone}</span><input className="form-control" dir="ltr" maxLength={30} onChange={(event) => setForm({ ...form, guardianPhone: event.target.value })} value={form.guardianPhone} /></label>
                  <label className="block space-y-1.5"><span className="text-xs font-semibold">{text.guardianRelation}</span><input className="form-control" maxLength={40} onChange={(event) => setForm({ ...form, guardianRelation: event.target.value })} value={form.guardianRelation} /></label>
                </fieldset>
              )}
              {formMode === 'create' && <p className="text-xs text-slate-500">{text.rulesHint}</p>}
              {formMode === 'create' && canOverrideRules && <label className="block space-y-1.5"><span className="text-sm font-semibold">{text.overrideReason}</span><input className="form-control" maxLength={500} onChange={(event) => setForm({ ...form, overrideReason: event.target.value })} value={form.overrideReason} /></label>}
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
                <MemberProfilePhoto canWrite={canWrite} hasPhoto={Boolean(detail.hasPhoto)} isArabic={isArabic} key={detail.id} memberId={detail.id} name={detail.fullName} />
                <div><p className="text-xs font-bold text-slate-400">{text.profile}</p><h2 className="mt-1 text-xl font-black text-slate-950">{detail.fullName}</h2><p className="mt-1 text-sm text-slate-500">#{formatNumber(detail.memberNo, locale)} · {detail.homeBranch.name}</p></div>
                <StatusBadge status={detail.status} tone={statusTone(detail.status)}>{statusLabel(detail.status, isArabic)}</StatusBadge>
                {detail.changeIndicator && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800" data-testid="member-change-indicator">{isArabic ? `تغيّرت الباقة ${detail.changeCount ?? 0} مرات` : `Changed package ${detail.changeCount ?? 0} times`}</span>}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{text.phone}</p><p className="mt-1 font-semibold tabular-nums" dir="ltr">{detail.phone || '—'}</p></div>
                {!detail.contactsHidden && <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{text.email}</p><p className="mt-1 text-sm" dir="ltr">{detail.email || '—'}</p></div>}
                {canReadFinancials && <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{text.balance}</p><p className="mt-1 font-bold tabular-nums">{formatCurrency(detail.balance ?? "0", detail.balanceCurrency ?? detail.homeBranch.currency, locale)}</p></div>}
                <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{text.created}</p><p className="mt-1 text-sm">{formatDate(detail.createdAt, locale)}</p></div>
                {!detail.contactsHidden && <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{text.emergencyName}</p><p className="mt-1 text-sm">{detail.emergencyContactName || '—'}</p></div>}
              </div>
              {detail.mergedInto && (
                <div className="space-y-1 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" data-testid="member-merged-into" role="status">
                  <p>{text.mergedFile}</p>
                  <p className="font-bold">{text.merged} <a className="underline underline-offset-4" href={`#/members/${encodeURIComponent(detail.mergedInto.id)}`}>{detail.mergedInto.fullName} (<bdi dir="ltr">#{formatNumber(detail.mergedInto.memberNo, locale)}</bdi>)</a>{detail.mergedAt && <> · {formatDate(detail.mergedAt, locale)}</>}</p>
                  {detail.mergeReason && <p>{detail.mergeReason}</p>}
                </div>
              )}
              {mergedFrom.length > 0 && show('columns', 'mergedFiles') && (
                <div className="rounded-2xl bg-slate-50 p-3 text-sm" data-testid="member-merged-from">
                  <p className="text-xs text-slate-500">{text.mergedFrom}</p>
                  <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                    {mergedFrom.map((file) => <li key={file.id}><a className="font-semibold underline underline-offset-4" href={`#/members/${encodeURIComponent(file.id)}`}>{file.fullName} (<bdi dir="ltr">#{formatNumber(file.memberNo, locale)}</bdi>)</a></li>)}
                  </ul>
                </div>
              )}
              {canWrite && !closed && (show('buttons', 'edit') || show('buttons', 'branchTransfer')) && <div className="flex flex-wrap gap-2">{show('buttons', 'edit') && <button className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold" onClick={startEdit} type="button">{text.edit}</button>}{auth.branches.length > 1 && show('buttons', 'branchTransfer') && <button className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold" onClick={() => { setTargetBranchId(branches[0]?.id ?? ''); setMoveSubscriptions(true); setTransferOpen(true); }} type="button"><ArrowLeftRight className="me-2 inline h-4 w-4" />{text.transfer}</button>}</div>}
              {transferOpen && !closed && <form className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4" onSubmit={submitTransfer}><label className="block space-y-1.5"><span className="text-sm font-bold">{text.chooseBranch}</span><select className="form-control" onChange={(event) => setTargetBranchId(event.target.value)} value={targetBranchId}>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.code} — {branch.name}</option>)}</select></label>{detail.subscriptions.some((item) => item.access === 'HOME_BRANCH' && !['EXPIRED', 'CANCELLED'].includes(item.state)) && <SettingToggleRow checked={moveSubscriptions} description={moveSubscriptions ? text.moveSubscriptionsOn : text.moveSubscriptionsOff} isArabic={isArabic} label={text.moveSubscriptions} onChange={setMoveSubscriptions} />}<div className="flex gap-2"><button className="primary-button" disabled={saving || !targetBranchId} type="submit">{text.confirmTransfer}</button><button className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold" onClick={() => setTransferOpen(false)} type="button">{text.cancel}</button></div></form>}
              <SubscriptionsPanel
                key={`subscriptions-${detail.id}`}
                memberId={detail.id}
                memberStatus={detail.status}
                subscriptions={detail.subscriptions}
                branchId={branchId}
                canDiscount={auth.hasPermission('discount.apply')}
                canSell={auth.hasPermission('subscription.sell') && !closed}
                canFreeze={auth.hasPermission('subscription.freeze')}
                canCancel={auth.hasPermission('subscription.cancel')}
                // Both screens list trainers, sources or sellers from /enrollments/options, which needs member.write.
                canEdit={auth.hasPermission('subscription.edit') && auth.hasPermission('member.write')}
                canChangeSeller={auth.hasPermission('subscription.seller.update') && auth.hasPermission('member.write')}
                canActivate={auth.hasPermission('subscription.activation')}
                canOverrideRules={canOverrideRules}
                canBackdateFreeze={auth.hasPermission('subscription.freeze.backdate')}
                canOverrideFreeze={auth.hasPermission('subscription.freeze.override')}
                canTransfer={auth.hasPermission('subscription.transfer')}
                canOverrideTransfer={auth.hasPermission('subscription.transfer.override')}
                canApproveTransferFirst={auth.hasPermission('subscription.transfer.approve_first')}
                canApproveTransfer={auth.hasPermission('subscription.transfer.approve')}
                canApproveCancelFirst={auth.hasPermission('subscription.cancel.approve_first')}
                canApproveCancel={auth.hasPermission('subscription.cancel.approve')}
                canChange={auth.hasPermission('subscription.change')}
                canRefund={auth.hasPermission('payment.refund')}
                currentUserId={auth.user?.id ?? null}
                canReadFinancials={canReadFinancials}
                isArabic={isArabic}
                onChanged={() => loadMember(detail.id, true, true)}
              />
              {detail.changeHistory && <MemberChangeHistory entries={detail.changeHistory} isArabic={isArabic} />}
              {/* TRN-SESS-01: trainer sessions left, and recording a completed one. */}
              {detail.subscriptions.some((item) => typeof item.remainingTrainerSessions === 'number') && <TrainerSessionsPanel key={`trainer-sessions-${detail.id}`} branchId={branchId} isArabic={isArabic} memberId={detail.id} memberName={detail.fullName} showComplete={show('buttons', 'trainerSession')} />}
              {!closed && <>
              {/* FIT-PLANS-01: workout and meal plans; shows nothing without one of their permissions. */}
              <MemberFitnessPanel key={`fitness-${detail.id}`} isArabic={isArabic} memberId={detail.id} memberName={detail.fullName} version={detail.subscriptions.map((item) => item.id).join()} />
              <MemberFeedbackPanel key={`feedback-${detail.id}`} isArabic={isArabic} memberId={detail.id} memberName={detail.fullName} />
              {/* TASKS-01: the team's tasks about this member; shows nothing without one of their permissions. */}
              <LinkedTasks key={`tasks-${detail.id}`} about={{ member: { id: detail.id, fullName: detail.fullName } }} className="border-t border-slate-100 pt-4" isArabic={isArabic} />
              {/* SRV-01: free services from the member's packages; shows nothing while services are off. */}
              {auth.hasPermission('service.read') && <ServiceBalancesPanel key={`services-${detail.id}`} branchId={branchId} isArabic={isArabic} memberId={detail.id} />}
              {/* SRV-03: sell extra freeze days; shows nothing while services are off or the button is hidden. */}
              {auth.hasPermission('service.sell') && <FreezeDaysSalePanel key={`freeze-sale-${detail.id}`} branchId={branchId} isArabic={isArabic} onChanged={() => loadMember(detail.id, true, true)} subscriptions={detail.subscriptions} />}
              {auth.hasPermission('service.booking.read') && <MemberBookingsPanel key={`bookings-${detail.id}`} branchId={branchId} isArabic={isArabic} memberId={detail.id} />}
              </>}
              <PaymentsPanel
                key={`payments-${detail.id}`}
                memberId={detail.id}
                branchId={branchId}
                branchCurrency={auth.branches.find((branch) => branch.id === branchId)?.currency ?? detail.homeBranch.currency}
                subscriptions={detail.subscriptions}
                canCollect={auth.hasPermission('payment.collect') && !closed}
                canReadInvoices={auth.hasPermission('invoice.read')}
                canManageCash={auth.hasPermission('cash.session')}
                canRefund={auth.hasPermission('payment.refund')}
                isArabic={isArabic}
                onChanged={() => loadMember(detail.id, true, true)}
              />
              {!closed && <>
              <MemberCodeCard isArabic={isArabic} key={`code-${detail.id}`} memberId={detail.id} />
              {auth.hasPermission('member.followup.manage') && <MemberFollowUpsPanel isArabic={isArabic} key={`follow-ups-${detail.id}`} member={{ id: detail.id, name: detail.fullName, phone: detail.phone, branchId: detail.homeBranchId }} />}
              {auth.hasPermission('member.health.read') && <MemberHealthPanel canWrite={auth.hasPermission('member.health.write')} isArabic={isArabic} key={`health-${detail.id}`} memberId={detail.id} />}
              <MemberPointsPanel isArabic={isArabic} key={`points-${detail.id}`} memberId={detail.id} onChanged={() => loadMember(detail.id, true, true)} />
              </>}
              {canReadFinancials && show('buttons', 'statement') && (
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
                                  <td className="whitespace-nowrap p-2">{formatDate(line.postedAt, locale)}</td>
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
              {canReadAttendance && branchId && (
                <MemberAttendanceCalendar
                  key={`attendance-calendar-${detail.id}-${branchId}`}
                  memberId={detail.id}
                  branchId={branchId}
                  branchTimezone={selectedBranchTimezone}
                  isArabic={isArabic}
                />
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
            <EmptyState className="min-h-64 content-center" icon={<UserRound className="h-6 w-6" />}>{text.select}</EmptyState>
          )}
          {actionError && !formMode && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{actionError}</p>}
        </section>
      </div>
    </div>
  );
}
