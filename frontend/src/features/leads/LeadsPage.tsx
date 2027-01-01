import { Monogram } from '../../shared/ui/Shapes';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, LoaderCircle, Plus, X } from 'lucide-react';
import { AlertCircle, UserRoundPlus } from '../../shared/ui/solidGlyphs';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { apiRequest } from '../../api/client';
import { trackUiEvent } from '../../shared/analytics/uiAnalytics';
import { PageHeader } from '../../shared/ui/Primitives';
import { SearchField } from '../../shared/ui/SearchField';
import { useAuth } from '../../auth/AuthProvider';
import { formatDate } from '../../shared/formatters';
import { fieldRequired, fieldShown, isShown, useScreenLayout } from '../../shared/screenLayout/screenLayouts';
import { AssignBar, AssigneeFilter, AssigneeSelect } from './LeadAssign';
import LeadBoard from './LeadBoard';
import LeadCalendar from './LeadCalendar';
import LeadFunnel from './LeadFunnel';
import LeadImport from './LeadImport';
import { LEAD_TONES, OPEN_STAGES, assigneeChoices, leadStatusLabels, messageFor, type Lead, type LeadStaff } from './leadsShared';

type LeadPageResponse = {
  items: Lead[];
  total: number;
  page: number;
  pageSize: number;
};

type Props = { isArabic: boolean };
// LEADS-01: the ways to look at the leads. Settings can hide each one but the list.
type View = 'list' | 'board' | 'calendar' | 'funnel';

type LeadForm = {
  fullName: string;
  phone: string;
  source: string;
  nextFollowUpAt: string;
  // LEADS-02: null until somebody is chosen, so the field can start at oneself.
  assignedToId: string | null;
};

const emptyForm: LeadForm = { fullName: '', phone: '', source: '', nextFollowUpAt: '', assignedToId: null };

function localDateTime(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export default function LeadsPage({ isArabic }: Props) {
  const auth = useAuth();
  // UI-KIT-02: what the club shows on this screen (Settings > Customers and registration).
  const layout = useScreenLayout('leads');
  const branchId = auth.branchId;
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const requestVersion = useRef(0);
  const canConvert = auth.hasPermission('member.write');
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [dueOnly, setDueOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<LeadPageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [form, setForm] = useState<LeadForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [followUpLead, setFollowUpLead] = useState<string | null>(null);
  const [followUpNote, setFollowUpNote] = useState('');
  const [followUpNext, setFollowUpNext] = useState('');
  const [chosenView, setView] = useState<View>('list');
  const view: View = chosenView === 'list' || isShown(layout, 'columns', chosenView) ? chosenView : 'list';
  // Goes up after each change, so the stages, the calendar and the report load again.
  const [version, setVersion] = useState(0);
  const [words, setWords] = useState('');
  const [search, setSearch] = useState('');
  const [sources, setSources] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  // LEADS-02: who the leads of the branch can be given to, whose leads show, and the leads ticked in the list.
  const me = auth.user?.id;
  const [staff, setStaff] = useState<LeadStaff | null>(null);
  const [chosenAssignee, setAssignee] = useState('');
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const showAssignee = isShown(layout, 'columns', 'assignedTo');
  const assignee = showAssignee ? chosenAssignee : '';
  const canTake = isShown(layout, 'buttons', 'assign') && staff !== null && staff.staff.some((one) => one.id === me && one.eligible);
  const canGive = isShown(layout, 'buttons', 'assign') && staff?.canAssign === true;
  // Someone who can only choose oneself most often records a lead to follow it.
  const formAssignee = form.assignedToId ?? (staff && !staff.canAssign ? assigneeChoices(staff, me)[0]?.id : undefined) ?? '';
  const canImport = auth.hasPermission('import.run') && isShown(layout, 'buttons', 'importLeads');
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const text = {
    title: isArabic ? 'العملاء المحتملون' : 'Leads',
    description: isArabic ? 'إدارة الاستفسارات ومواعيد التواصل وتحويل المهتمين إلى أعضاء.' : 'Manage enquiries, follow-ups and lead conversion.',
    all: isArabic ? 'كل العملاء' : 'All leads',
    views: isArabic ? 'طريقة العرض' : 'View',
    list: isArabic ? 'قائمة' : 'List',
    board: isArabic ? 'المراحل' : 'Stages',
    calendar: isArabic ? 'التقويم' : 'Calendar',
    funnel: isArabic ? 'التقرير' : 'Report',
    search: isArabic ? 'ابحث باسم العميل أو رقمه' : 'Search by name or phone',
    clearSearch: isArabic ? 'مسح البحث' : 'Clear search',
    importLeads: isArabic ? 'استيراد من ملف' : 'Import a file',
    nextDate: isArabic ? 'موعد المتابعة القادمة (اختياري)' : 'Next follow-up (optional)',
    noMatch: isArabic ? 'لا نتائج لهذا البحث.' : 'Nothing matches this search.',
    noneWithEmployee: isArabic ? 'لا عملاء مع هذا الاختيار.' : 'No leads with this choice.',
    due: isArabic ? 'مستحقة المتابعة' : 'Follow-ups due',
    add: isArabic ? 'استفسار جديد' : 'New enquiry',
    name: isArabic ? 'الاسم' : 'Name',
    phone: isArabic ? 'الهاتف' : 'Phone',
    source: isArabic ? 'المصدر' : 'Source',
    followDate: isArabic ? 'موعد المتابعة' : 'Next follow-up',
    invite: isArabic ? 'الدعوة' : 'Invitation',
    rated: (score: number) => (isArabic ? `قيّم الزيارة ${'★'.repeat(score)} (${score} من 5)` : `Rated the visit ${'★'.repeat(score)} (${score} of 5)`),
    invitedBy: (name: string, no: number) => (isArabic ? `دعاه ${name} · #${no}` : `Invited by ${name} · #${no}`),
    passUsed: isArabic ? 'استُخدمت التذكرة' : 'Pass used',
    passExpired: isArabic ? 'انتهت التذكرة' : 'Pass expired',
    passValid: (day: string) => (isArabic ? `التذكرة صالحة حتى ${day}` : `Pass valid until ${day}`),
    noPass: isArabic ? 'بلا تذكرة' : 'No pass',
    status: isArabic ? 'الحالة' : 'Status',
    actions: isArabic ? 'الإجراءات' : 'Actions',
    save: isArabic ? 'حفظ الاستفسار' : 'Save enquiry',
    saving: isArabic ? 'جارٍ الحفظ…' : 'Saving…',
    follow: isArabic ? 'تسجيل متابعة' : 'Record follow-up',
    convert: isArabic ? 'تحويل إلى عضو' : 'Convert to member',
    lost: isArabic ? 'تحديد كمفقود' : 'Mark lost',
    assignee: isArabic ? 'موظف المتابعة' : 'Looked after by',
    nobody: isArabic ? 'بلا موظف' : 'Nobody',
    take: isArabic ? 'أتابعه أنا' : 'I will follow it',
    giveBack: isArabic ? 'لن أتابعه' : 'Give it back',
    choose: isArabic ? 'اختيار' : 'Choose',
    note: isArabic ? 'ملاحظة المتابعة' : 'Follow-up note',
    saveNote: isArabic ? 'حفظ المتابعة' : 'Save follow-up',
    cancel: isArabic ? 'إلغاء' : 'Cancel',
    previous: isArabic ? 'السابق' : 'Previous',
    next: isArabic ? 'التالي' : 'Next',
    retry: isArabic ? 'إعادة المحاولة' : 'Retry',
    empty: dueOnly ? (isArabic ? 'لا توجد متابعات مستحقة حالياً.' : 'No follow-ups are due right now.') : (isArabic ? 'لا توجد استفسارات مسجلة بعد.' : 'No leads have been recorded yet.'),
    required: isArabic ? 'الاسم ورقم الهاتف مطلوبان.' : 'Name and phone are required.',
    badDate: isArabic ? 'موعد المتابعة غير صالح.' : 'The follow-up date is invalid.',
  };

  const statusLabels = leadStatusLabels(isArabic);

  // A quiet reload (LIVE-SYNC-01) keeps the list on screen and never cancels a reload the staff member started.
  const load = useCallback(async (nextPage = 1, due = dueOnly, quiet = false) => {
    if (!branchId) {
      setData(null);
      setLoading(false);
      setListError(isArabic ? 'لا يوجد فرع نشط.' : 'No active branch.');
      return;
    }
    const version = quiet ? requestVersion.current : ++requestVersion.current;
    if (!quiet) {
      setLoading(true);
      setListError(null);
    }
    try {
      const params = new URLSearchParams({ branchId, page: String(nextPage), pageSize: '50' });
      if (due) params.set('due', 'true');
      if (search) params.set('search', search);
      if (assignee) params.set('assignedTo', assignee);
      const result = await apiRequest<LeadPageResponse>(`/leads?${params.toString()}`);
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setData(result);
      setPage(result.page);
      if (quiet) setListError(null);
    } catch (error) {
      if (quiet) throw error;
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setListError(messageFor(error, isArabic ? 'تعذر تحميل العملاء المحتملين.' : 'Could not load leads.'));
    } finally {
      if (!quiet && version === requestVersion.current && activeBranch.current === branchId) setLoading(false);
    }
  }, [branchId, dueOnly, search, assignee, isArabic]);

  // The list refreshes itself, but not while a follow-up note is being written or saved.
  useAutoRefresh(() => load(page, dueOnly, true), { enabled: !loading && followUpLead === null && !actionBusy });

  // The search asks the server once the typing stops.
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(words.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [words]);

  // LEADS-01: the names offered for a source: the club's registration sources, then those already on leads.
  useEffect(() => {
    if (!branchId) return;
    let active = true;
    apiRequest<{ sources?: string[] }>(`/leads/sources?branchId=${encodeURIComponent(branchId)}`)
      .then((answer) => { if (active) setSources(answer.sources ?? []); })
      .catch(() => undefined); // The field still takes any text.
    return () => { active = false; };
  }, [branchId, version]);

  // LEADS-02. Without this answer the screen works as before, with no staff to choose.
  useEffect(() => {
    if (!branchId) return;
    let active = true;
    apiRequest<Partial<LeadStaff>>(`/leads/staff?branchId=${encodeURIComponent(branchId)}`)
      .then((answer) => { if (active) setStaff(Array.isArray(answer.staff) ? { canAssign: answer.canAssign === true, unassigned: answer.unassigned ?? 0, staff: answer.staff } : null); })
      .catch(() => { if (active) setStaff(null); });
    return () => { active = false; };
  }, [branchId, version]);

  useEffect(() => { setTicked(new Set()); }, [branchId, dueOnly, search, assignee, page, view]);

  const changed = async (nextPage = page, due = dueOnly) => {
    setVersion((current) => current + 1);
    await load(nextPage, due);
  };

  useEffect(() => {
    activeBranch.current = branchId;
    requestVersion.current += 1;
    setData(null);
    setPage(1);
    setFollowUpLead(null);
    void load(1, dueOnly);
  }, [branchId, dueOnly, load]);

  async function createLead(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.fullName.trim() || !form.phone.trim()) {
      setFormError(text.required);
      return;
    }
    const nextFollowUpAt = localDateTime(form.nextFollowUpAt);
    if (form.nextFollowUpAt && !nextFollowUpAt) {
      setFormError(text.badDate);
      return;
    }
    setSaving(true);
    setFormError(null);
    setNotice(null);
    try {
      await apiRequest<Lead>('/leads', {
        method: 'POST',
        body: {
          fullName: form.fullName.trim(),
          phone: form.phone.trim(),
          branchId,
          ...(form.source.trim() ? { source: form.source.trim() } : {}),
          ...(nextFollowUpAt ? { nextFollowUpAt } : {}),
          ...(formAssignee && fieldShown(layout, 'assignedTo') ? { assignedToId: formAssignee } : {}),
        },
      });
      trackUiEvent('lead_created');
      setForm(emptyForm);
      setNotice(isArabic ? 'تم تسجيل الاستفسار بنجاح.' : 'Enquiry created successfully.');
      setDueOnly(false);
      await changed(1, false);
    } catch (error) {
      setFormError(messageFor(error, isArabic ? 'تعذر تسجيل الاستفسار.' : 'Could not create the enquiry.'));
    } finally {
      setSaving(false);
    }
  }

  async function recordFollowUp(lead: Lead) {
    if (!followUpNote.trim()) return;
    const nextFollowUpAt = localDateTime(followUpNext);
    setActionBusy(lead.id);
    setActionError(null);
    try {
      await apiRequest(`/leads/${lead.id}/follow-ups`, {
        method: 'POST',
        body: { note: followUpNote.trim(), ...(nextFollowUpAt ? { nextFollowUpAt } : {}) },
      });
      setFollowUpLead(null);
      setFollowUpNote('');
      setNotice(isArabic ? 'تم حفظ المتابعة.' : 'Follow-up saved.');
      await changed();
    } catch (error) {
      setActionError(messageFor(error, isArabic ? 'تعذر حفظ المتابعة.' : 'Could not save follow-up.'));
    } finally {
      setActionBusy(null);
    }
  }

  async function convertLead(lead: Lead) {
    setActionBusy(lead.id);
    setActionError(null);
    setNotice(null);
    try {
      const member = await apiRequest<{ memberNo: number }>(`/leads/${lead.id}/convert`, { method: 'POST', body: {} });
      trackUiEvent('lead_converted', {}, lead.id);
      trackUiEvent('member_created');
      setNotice(isArabic ? `تم تحويل العميل إلى عضو رقم ${member.memberNo}.` : `Lead converted to member #${member.memberNo}.`);
      await changed();
    } catch (error) {
      setActionError(messageFor(error, isArabic ? 'تعذر تحويل العميل إلى عضو.' : 'Could not convert lead to member.'));
    } finally {
      setActionBusy(null);
    }
  }

  // LEADS-02: gives leads to a staff member, or takes them back with null.
  async function assign(leadIds: string[], assignedToId: string | null) {
    const name = staff?.staff.find((one) => one.id === assignedToId)?.name;
    setActionBusy(leadIds.length === 1 ? leadIds[0] ?? null : 'assign');
    setActionError(null);
    setNotice(null);
    try {
      const result = await apiRequest<{ assigned: number; skipped: number }>('/leads/assign', { method: 'POST', body: { branchId, leadIds, assignedToId } });
      const done = assignedToId
        ? (isArabic ? `أُسند ${result.assigned} إلى ${name ?? ''}.` : `${result.assigned} given to ${name ?? ''}.`)
        : (isArabic ? `أُزيل الموظف عن ${result.assigned}.` : `${result.assigned} taken back.`);
      const same = result.skipped > 0 ? (isArabic ? ` ولم يتغير ${result.skipped}.` : ` ${result.skipped} did not change.`) : '';
      setTicked(new Set());
      setNotice(done + same);
      await changed();
    } catch (error) {
      setActionError(messageFor(error, isArabic ? 'تعذر إسناد العملاء.' : 'Could not give the leads.'));
    } finally {
      setActionBusy(null);
    }
  }

  async function markLost(lead: Lead) {
    setActionBusy(lead.id);
    setActionError(null);
    setNotice(null);
    try {
      await apiRequest(`/leads/${lead.id}`, { method: 'PATCH', body: { status: 'LOST' } });
      setNotice(isArabic ? 'تم تحديث حالة العميل.' : 'Lead status updated.');
      await changed();
    } catch (error) {
      setActionError(messageFor(error, isArabic ? 'تعذر تحديث حالة العميل.' : 'Could not update lead status.'));
    } finally {
      setActionBusy(null);
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  // The buttons of an open lead and its note, the same in the list, the stages and the calendar.
  const actionsFor = (lead: Lead) => (
    <>
      {lead.status !== 'CONVERTED' && lead.status !== 'LOST' && (
        <div className="flex flex-wrap gap-2">
          {isShown(layout, 'buttons', 'followUp') && <button className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-50" disabled={actionBusy === lead.id} onClick={() => { setFollowUpLead(lead.id); setFollowUpNote(''); setFollowUpNext(''); setActionError(null); }} type="button">{text.follow}</button>}
          {canConvert && isShown(layout, 'buttons', 'convert') && <button className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-700" disabled={actionBusy === lead.id} onClick={() => void convertLead(lead)} type="button">{text.convert}</button>}
          {isShown(layout, 'buttons', 'markLost') && <button className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50" disabled={actionBusy === lead.id} onClick={() => void markLost(lead)} type="button">{text.lost}</button>}
          {canTake && !lead.assignedToId && <button className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-50" disabled={actionBusy === lead.id} onClick={() => void assign([lead.id], me ?? null)} type="button">{text.take}</button>}
          {canTake && Boolean(me) && lead.assignedToId === me && <button className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-50" disabled={actionBusy === lead.id} onClick={() => void assign([lead.id], null)} type="button">{text.giveBack}</button>}
        </div>
      )}
      {followUpLead === lead.id && (
        <form className="mt-3 min-w-64 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3" onSubmit={(event) => { event.preventDefault(); void recordFollowUp(lead); }}>
          <label className="block text-xs font-semibold text-slate-700">{text.note}
            <textarea className="form-control mt-2 min-h-20" onChange={(event) => setFollowUpNote(event.target.value)} required value={followUpNote} />
          </label>
          <label className="block text-xs font-semibold text-slate-700">{text.nextDate}
            <input className="form-control mt-2" onChange={(event) => setFollowUpNext(event.target.value)} type="datetime-local" value={followUpNext} />
          </label>
          <div className="flex gap-2">
            <button className="primary-button !px-3 !py-2 text-xs" disabled={!followUpNote.trim() || actionBusy === lead.id} type="submit"><Check className="h-3.5 w-3.5" />{text.saveNote}</button>
            <button aria-label={text.cancel} className="icon-button" onClick={() => setFollowUpLead(null)} type="button"><X className="h-4 w-4" /></button>
          </div>
        </form>
      )}
    </>
  );

  const openLeads = (data?.items ?? []).filter((lead) => OPEN_STAGES.includes(lead.status));
  const tick = (id: string) => setTicked((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const leadColumns: DataTableColumn<Lead>[] = [
    {
      key: 'tick', header: '', label: text.choose, hidden: !canGive,
      cell: (lead) => (OPEN_STAGES.includes(lead.status)
        ? <input aria-label={`${text.choose} ${lead.fullName}`} checked={ticked.has(lead.id)} disabled={actionBusy !== null} onChange={() => tick(lead.id)} type="checkbox" />
        : null),
    },
    { key: 'name', header: text.name, cell: (lead) => <span className="person-name font-bold text-slate-900"><Monogram name={lead.fullName} />{lead.fullName}</span>, sortValue: (lead) => lead.fullName },
    { key: 'phone', header: text.phone, cell: (lead) => <bdi dir="ltr">{lead.phone}</bdi>, sortValue: (lead) => lead.phone },
    { key: 'source', header: text.source, cell: (lead) => <span className="text-slate-600">{lead.source || '—'}</span>, sortValue: (lead) => lead.source, hidden: !isShown(layout, 'columns', 'source') },
    { key: 'status', header: text.status, cell: (lead) => <StatusBadge status={lead.status} tone={LEAD_TONES[lead.status] ?? 'neutral'}>{statusLabels[lead.status] ?? lead.status}</StatusBadge>, sortValue: (lead) => statusLabels[lead.status] ?? lead.status },
    { key: 'invite', header: text.invite, cell: (lead) => (lead.referredBy ? (
      <span className="grid text-xs text-slate-600">
        <span className="font-bold text-slate-800">{text.invitedBy(lead.referredBy.fullName, lead.referredBy.memberNo)}</span>
        <span>{!lead.inviteCode ? text.noPass : lead.inviteUsedAt ? text.passUsed : lead.inviteExpiresAt && new Date(lead.inviteExpiresAt) <= new Date() ? text.passExpired : lead.inviteExpiresAt ? text.passValid(formatDate(lead.inviteExpiresAt, locale)) : text.noPass}</span>
        {lead.ratingScore ? <span className="font-semibold text-amber-700" title={lead.ratingComment ?? undefined}>{text.rated(lead.ratingScore)}</span> : null}
      </span>
    ) : <span className="text-slate-400">—</span>), sortValue: (lead) => lead.referredBy?.fullName ?? '', hidden: !isShown(layout, 'columns', 'invite') },
    { key: 'followDate', header: text.followDate, cell: (lead) => <span className="text-slate-600">{lead.nextFollowUpAt ? formatDate(lead.nextFollowUpAt, locale) : '—'}</span>, sortValue: (lead) => lead.nextFollowUpAt, hidden: !isShown(layout, 'columns', 'followDate') },
    { key: 'assignedTo', header: text.assignee, cell: (lead) => <span className={lead.assignedTo ? 'font-semibold text-slate-800' : 'text-slate-400'}>{lead.assignedTo?.name ?? text.nobody}</span>, sortValue: (lead) => lead.assignedTo?.name, hidden: !showAssignee || staff === null },
    {
      key: 'actions',
      header: text.actions,
      cell: actionsFor,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader icon="leads" eyebrow="CRM" title={text.title} description={text.description} actions={<span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">{data?.total ?? '—'} {isArabic ? 'استفسار' : 'leads'}</span>} />

      {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{notice}</p>}
      {actionError && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{actionError}</p>}

      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold">{text.title}</h2>
          <div className="flex flex-wrap gap-2">
            <div aria-label={text.views} className="view-switch flex flex-wrap rounded-lg border border-slate-200 p-1" role="group">
              {(['list', 'board', 'calendar', 'funnel'] as const).filter((key) => key === 'list' || isShown(layout, 'columns', key)).map((key) => (
                <button aria-pressed={view === key} className={`rounded-md px-3 py-1 text-xs font-bold ${view === key ? 'bg-slate-900 text-white' : 'text-slate-600'}`} key={key} onClick={() => { setView(key); setFollowUpLead(null); }} type="button">{text[key]}</button>
              ))}
            </div>
            {canImport && <button aria-expanded={importing} className="secondary-button" onClick={() => setImporting((open) => !open)} type="button">{text.importLeads}</button>}
          </div>
        </div>

        {importing && canImport && branchId && (
          <div className="mb-5 rounded-2xl border border-slate-200 p-4">
            <LeadImport
              branchId={branchId}
              isArabic={isArabic}
              key={branchId}
              me={me}
              staff={fieldShown(layout, 'assignedTo') ? staff : null}
              staffRequired={fieldRequired(layout, 'assignedTo')}
              onImported={(count) => { setNotice(isArabic ? `تم استيراد ${count} استفسار.` : `${count} enquiries imported.`); setDueOnly(false); void changed(1, false); }}
            />
          </div>
        )}

        {showAssignee && staff && view !== 'funnel' && (
          <div className="mb-4 max-w-xs"><AssigneeFilter isArabic={isArabic} me={me} onChange={(value) => { setAssignee(value); setFollowUpLead(null); }} staff={staff} value={assignee} /></div>
        )}

        {view === 'list' && canGive && staff && ticked.size > 0 && (
          <AssignBar
            busy={actionBusy !== null}
            count={ticked.size}
            isArabic={isArabic}
            me={me}
            onAll={() => setTicked(new Set(openLeads.map((lead) => lead.id)))}
            onAssign={(assignedToId) => void assign([...ticked], assignedToId)}
            onClear={() => setTicked(new Set())}
            staff={staff}
          />
        )}

        {view === 'list' && (
          <div className="mb-4 flex flex-wrap items-end gap-2">
            <SearchField className="min-w-56 flex-1" clearLabel={text.clearSearch} label={text.search} onChange={setWords} value={words} />
            <button aria-pressed={!dueOnly} className={`rounded-xl px-4 py-2 text-sm font-semibold ${!dueOnly ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`} onClick={() => setDueOnly(false)} type="button">{text.all}</button>
            <button aria-pressed={dueOnly} className={`rounded-xl px-4 py-2 text-sm font-semibold ${dueOnly ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`} onClick={() => setDueOnly(true)} type="button">{text.due}</button>
          </div>
        )}

        {view === 'board' && branchId ? (
          <LeadBoard actions={actionsFor} assignee={assignee} branchId={branchId} isArabic={isArabic} key={branchId} onMoved={() => void changed()} refresh={followUpLead === null && !actionBusy} showAssignee={showAssignee && staff !== null} showSource={isShown(layout, 'columns', 'source')} version={version} />
        ) : view === 'calendar' && branchId ? (
          <LeadCalendar actions={actionsFor} assignee={assignee} branchId={branchId} isArabic={isArabic} key={branchId} onShowDue={() => { setView('list'); setDueOnly(true); }} refresh={followUpLead === null && !actionBusy} showAssignee={showAssignee && staff !== null} showSource={isShown(layout, 'columns', 'source')} version={version} />
        ) : view === 'funnel' && branchId ? (
          <LeadFunnel branchId={branchId} isArabic={isArabic} key={branchId} onShowStaff={(id) => { setAssignee(id ?? 'none'); setView('list'); setDueOnly(false); }} showStaff={isShown(layout, 'columns', 'staffReport')} version={version} />
        ) : loading ? (
          <div className="flex items-center gap-3 py-12 text-sm text-slate-500"><LoaderCircle className="h-5 w-5 animate-spin" />{isArabic ? 'جارٍ تحميل العملاء…' : 'Loading leads…'}</div>
        ) : listError ? (
          <div className="rounded-2xl bg-rose-50 p-5 text-sm text-rose-700" role="alert">
            <div className="flex items-center gap-2"><AlertCircle className="h-5 w-5" />{listError}</div>
            <button className="mt-3 font-bold underline" onClick={() => void load(page, dueOnly)} type="button">{text.retry}</button>
          </div>
        ) : !data?.items.length ? (
          <div className="py-12 text-center text-sm text-slate-500"><p>{search ? text.noMatch : assignee && !dueOnly ? text.noneWithEmployee : text.empty}</p>{dueOnly && <button className="secondary-button mt-3" onClick={() => setDueOnly(false)} type="button">{isArabic ? 'عرض كل العملاء' : 'Show every lead'}</button>}</div>
        ) : (
          <DataTable
            columns={leadColumns}
            isArabic={isArabic}
            label={text.title}
            loading={loading}
            minWidth="760px"
            pagination={data ? { page: data.page, pages, total: data.total, onPage: (next) => void load(next, dueOnly) } : undefined}
            rowKey={(lead) => lead.id}
            rows={data.items}
          />
        )}

      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          {/* UI-ICONS-05: a card header icon stands on its own: white tile, drawing in its job colour (liquid glass). */}
          <div aria-hidden="true" className="app-icon-tile grid h-10 w-10 place-items-center rounded-2xl bg-slate-100 text-slate-700"><UserRoundPlus className="h-5 w-5" /></div>
          <div><h2 className="font-extrabold">{text.add}</h2><p className="mt-1 text-xs text-slate-500">{isArabic ? 'تسجيل بيانات المهتم ومصدر الاستفسار.' : 'Capture the prospect and enquiry source.'}</p></div>
        </div>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-4" onSubmit={createLead}>
          <label className="block space-y-2 text-sm font-semibold text-slate-700">{text.name}<input className="form-control" minLength={2} onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))} required value={form.fullName} /></label>
          <label className="block space-y-2 text-sm font-semibold text-slate-700">{text.phone}<input className="form-control" dir="ltr" onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} required value={form.phone} /></label>
          {fieldShown(layout, 'source') && <label className="block space-y-2 text-sm font-semibold text-slate-700">{text.source}<input className="form-control" onChange={(event) => setForm((current) => ({ ...current, source: event.target.value }))} required={fieldRequired(layout, 'source')} list="lead-sources" maxLength={60} value={form.source} /><datalist id="lead-sources">{sources.map((source) => <option key={source} value={source} />)}</datalist></label>}
          {fieldShown(layout, 'nextFollowUpAt') && <label className="block space-y-2 text-sm font-semibold text-slate-700">{text.followDate}<input className="form-control" onChange={(event) => setForm((current) => ({ ...current, nextFollowUpAt: event.target.value }))} required={fieldRequired(layout, 'nextFollowUpAt')} type="datetime-local" value={form.nextFollowUpAt} /></label>}
          {fieldShown(layout, 'assignedTo') && staff && <AssigneeSelect isArabic={isArabic} me={me} onChange={(assignedToId) => setForm((current) => ({ ...current, assignedToId }))} required={fieldRequired(layout, 'assignedTo')} staff={staff} value={formAssignee} />}
          {formError && <p className="md:col-span-2 xl:col-span-4 text-sm text-rose-700" role="alert">{formError}</p>}
          <div className="md:col-span-2 xl:col-span-4"><button className="primary-button" disabled={saving} type="submit">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{saving ? text.saving : text.save}</button></div>
        </form>
      </section>
    </div>
  );
}
