import { Monogram } from '../../shared/ui/Shapes';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { StatusBadge, type BadgeTone } from '../../shared/ui/StatusBadge';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, LoaderCircle, Plus, X } from 'lucide-react';
import { AlertCircle, UserRoundPlus } from '../../shared/ui/solidGlyphs';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { ApiError, apiRequest } from '../../api/client';
import { trackUiEvent } from '../../shared/analytics/uiAnalytics';
import { PageHeader } from '../../shared/ui/Primitives';
import { useAuth } from '../../auth/AuthProvider';
import { formatDate } from '../../shared/formatters';
import { fieldRequired, fieldShown, isShown, useScreenLayout } from '../../shared/screenLayout/screenLayouts';

type LeadStatus = 'NEW' | 'CONTACTED' | 'TRIAL' | 'CONVERTED' | 'LOST';

type Lead = {
  id: string;
  fullName: string;
  phone: string;
  source: string | null;
  status: LeadStatus;
  nextFollowUpAt: string | null;
  // SUB-INVITES-01: who invited the friend, and the pass.
  referredBy?: { fullName: string; memberNo: number } | null;
  inviteCode?: string | null;
  inviteExpiresAt?: string | null;
  inviteUsedAt?: string | null;
  // SUB-INVITES-02: the guest's rating of the visit.
  ratingScore?: number | null;
  ratingComment?: string | null;
};

type LeadPageResponse = {
  items: Lead[];
  total: number;
  page: number;
  pageSize: number;
};

type Props = { isArabic: boolean };

type LeadForm = {
  fullName: string;
  phone: string;
  source: string;
  nextFollowUpAt: string;
};

const emptyForm: LeadForm = { fullName: '', phone: '', source: '', nextFollowUpAt: '' };

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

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
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const text = {
    title: isArabic ? 'العملاء المحتملون' : 'Leads',
    description: isArabic ? 'إدارة الاستفسارات ومواعيد التواصل وتحويل المهتمين إلى أعضاء.' : 'Manage enquiries, follow-ups and lead conversion.',
    all: isArabic ? 'كل العملاء' : 'All leads',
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

  const statusLabels: Record<LeadStatus, string> = {
    NEW: isArabic ? 'جديد' : 'New',
    CONTACTED: isArabic ? 'تم التواصل' : 'Contacted',
    TRIAL: isArabic ? 'تجربة' : 'Trial',
    CONVERTED: isArabic ? 'أصبح عضواً' : 'Converted',
    LOST: isArabic ? 'مفقود' : 'Lost',
  };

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
  }, [branchId, dueOnly, isArabic]);

  // The list refreshes itself, but not while a follow-up note is being written or saved.
  useAutoRefresh(() => load(page, dueOnly, true), { enabled: !loading && followUpLead === null && !actionBusy });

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
        },
      });
      trackUiEvent('lead_created');
      setForm(emptyForm);
      setNotice(isArabic ? 'تم تسجيل الاستفسار بنجاح.' : 'Enquiry created successfully.');
      setDueOnly(false);
      await load(1, false);
    } catch (error) {
      setFormError(messageFor(error, isArabic ? 'تعذر تسجيل الاستفسار.' : 'Could not create the enquiry.'));
    } finally {
      setSaving(false);
    }
  }

  async function recordFollowUp(lead: Lead) {
    if (!followUpNote.trim()) return;
    setActionBusy(lead.id);
    setActionError(null);
    try {
      await apiRequest(`/leads/${lead.id}/follow-ups`, {
        method: 'POST',
        body: { note: followUpNote.trim() },
      });
      setFollowUpLead(null);
      setFollowUpNote('');
      setNotice(isArabic ? 'تم حفظ المتابعة.' : 'Follow-up saved.');
      await load(page, dueOnly);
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
      await load(page, dueOnly);
    } catch (error) {
      setActionError(messageFor(error, isArabic ? 'تعذر تحويل العميل إلى عضو.' : 'Could not convert lead to member.'));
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
      await load(page, dueOnly);
    } catch (error) {
      setActionError(messageFor(error, isArabic ? 'تعذر تحديث حالة العميل.' : 'Could not update lead status.'));
    } finally {
      setActionBusy(null);
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  const leadTone: Record<LeadStatus, BadgeTone> = { NEW: 'info', CONTACTED: 'warning', TRIAL: 'info', CONVERTED: 'success', LOST: 'neutral' };
  const leadColumns: DataTableColumn<Lead>[] = [
    { key: 'name', header: text.name, cell: (lead) => <span className="person-name font-bold text-slate-900"><Monogram name={lead.fullName} />{lead.fullName}</span>, sortValue: (lead) => lead.fullName },
    { key: 'phone', header: text.phone, cell: (lead) => <bdi dir="ltr">{lead.phone}</bdi>, sortValue: (lead) => lead.phone },
    { key: 'source', header: text.source, cell: (lead) => <span className="text-slate-600">{lead.source || '—'}</span>, sortValue: (lead) => lead.source, hidden: !isShown(layout, 'columns', 'source') },
    { key: 'status', header: text.status, cell: (lead) => <StatusBadge status={lead.status} tone={leadTone[lead.status] ?? 'neutral'}>{statusLabels[lead.status] ?? lead.status}</StatusBadge>, sortValue: (lead) => statusLabels[lead.status] ?? lead.status },
    { key: 'invite', header: text.invite, cell: (lead) => (lead.referredBy ? (
      <span className="grid text-xs text-slate-600">
        <span className="font-bold text-slate-800">{text.invitedBy(lead.referredBy.fullName, lead.referredBy.memberNo)}</span>
        <span>{!lead.inviteCode ? text.noPass : lead.inviteUsedAt ? text.passUsed : lead.inviteExpiresAt && new Date(lead.inviteExpiresAt) <= new Date() ? text.passExpired : lead.inviteExpiresAt ? text.passValid(formatDate(lead.inviteExpiresAt, locale)) : text.noPass}</span>
        {lead.ratingScore ? <span className="font-semibold text-amber-700" title={lead.ratingComment ?? undefined}>{text.rated(lead.ratingScore)}</span> : null}
      </span>
    ) : <span className="text-slate-400">—</span>), sortValue: (lead) => lead.referredBy?.fullName ?? '', hidden: !isShown(layout, 'columns', 'invite') },
    { key: 'followDate', header: text.followDate, cell: (lead) => <span className="text-slate-600">{lead.nextFollowUpAt ? formatDate(lead.nextFollowUpAt, locale) : '—'}</span>, sortValue: (lead) => lead.nextFollowUpAt, hidden: !isShown(layout, 'columns', 'followDate') },
    {
      key: 'actions',
      header: text.actions,
      cell: (lead) => (
        <>
          {lead.status !== 'CONVERTED' && lead.status !== 'LOST' && (
            <div className="flex flex-wrap gap-2">
              {isShown(layout, 'buttons', 'followUp') && <button className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-50" disabled={actionBusy === lead.id} onClick={() => { setFollowUpLead(lead.id); setFollowUpNote(''); setActionError(null); }} type="button">{text.follow}</button>}
              {canConvert && isShown(layout, 'buttons', 'convert') && <button className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-700" disabled={actionBusy === lead.id} onClick={() => void convertLead(lead)} type="button">{text.convert}</button>}
              {isShown(layout, 'buttons', 'markLost') && <button className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50" disabled={actionBusy === lead.id} onClick={() => void markLost(lead)} type="button">{text.lost}</button>}
            </div>
          )}
          {followUpLead === lead.id && (
            <form className="mt-3 min-w-64 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3" onSubmit={(event) => { event.preventDefault(); void recordFollowUp(lead); }}>
              <label className="block text-xs font-semibold text-slate-700">{text.note}
                <textarea className="form-control mt-2 min-h-20" onChange={(event) => setFollowUpNote(event.target.value)} required value={followUpNote} />
              </label>
              <div className="flex gap-2">
                <button className="primary-button !px-3 !py-2 text-xs" disabled={!followUpNote.trim() || actionBusy === lead.id} type="submit"><Check className="h-3.5 w-3.5" />{text.saveNote}</button>
                <button aria-label={text.cancel} className="icon-button" onClick={() => setFollowUpLead(null)} type="button"><X className="h-4 w-4" /></button>
              </div>
            </form>
          )}
        </>
      ),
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
            <button aria-pressed={!dueOnly} className={`rounded-xl px-4 py-2 text-sm font-semibold ${!dueOnly ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`} onClick={() => setDueOnly(false)} type="button">{text.all}</button>
            <button aria-pressed={dueOnly} className={`rounded-xl px-4 py-2 text-sm font-semibold ${dueOnly ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`} onClick={() => setDueOnly(true)} type="button">{text.due}</button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center gap-3 py-12 text-sm text-slate-500"><LoaderCircle className="h-5 w-5 animate-spin" />{isArabic ? 'جارٍ تحميل العملاء…' : 'Loading leads…'}</div>
        ) : listError ? (
          <div className="rounded-2xl bg-rose-50 p-5 text-sm text-rose-700" role="alert">
            <div className="flex items-center gap-2"><AlertCircle className="h-5 w-5" />{listError}</div>
            <button className="mt-3 font-bold underline" onClick={() => void load(page, dueOnly)} type="button">{text.retry}</button>
          </div>
        ) : !data?.items.length ? (
          <div className="py-12 text-center text-sm text-slate-500"><p>{text.empty}</p>{dueOnly && <button className="secondary-button mt-3" onClick={() => setDueOnly(false)} type="button">{isArabic ? 'عرض كل العملاء' : 'Show every lead'}</button>}</div>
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
          {fieldShown(layout, 'source') && <label className="block space-y-2 text-sm font-semibold text-slate-700">{text.source}<input className="form-control" onChange={(event) => setForm((current) => ({ ...current, source: event.target.value }))} required={fieldRequired(layout, 'source')} value={form.source} /></label>}
          {fieldShown(layout, 'nextFollowUpAt') && <label className="block space-y-2 text-sm font-semibold text-slate-700">{text.followDate}<input className="form-control" onChange={(event) => setForm((current) => ({ ...current, nextFollowUpAt: event.target.value }))} required={fieldRequired(layout, 'nextFollowUpAt')} type="datetime-local" value={form.nextFollowUpAt} /></label>}
          {formError && <p className="md:col-span-2 xl:col-span-4 text-sm text-rose-700" role="alert">{formError}</p>}
          <div className="md:col-span-2 xl:col-span-4"><button className="primary-button" disabled={saving} type="submit">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{saving ? text.saving : text.save}</button></div>
        </form>
      </section>
    </div>
  );
}
