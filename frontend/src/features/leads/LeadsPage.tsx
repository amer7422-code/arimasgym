import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Check, ChevronLeft, ChevronRight, LoaderCircle, Plus, RefreshCw, UserRoundPlus, X } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { PageHeader } from '../../shared/ui/Primitives';
import { useAuth } from '../../auth/AuthProvider';
import { formatDate } from '../../shared/formatters';

type LeadStatus = 'NEW' | 'CONTACTED' | 'TRIAL' | 'CONVERTED' | 'LOST';

type Lead = {
  id: string;
  fullName: string;
  phone: string;
  source: string | null;
  status: LeadStatus;
  nextFollowUpAt: string | null;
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
type ConvertForm = {
  gender: '' | 'MALE' | 'FEMALE'; birthDate: string;
  identityType: '' | 'NATIONAL_ID' | 'PASSPORT' | 'RESIDENCE_PERMIT' | 'OTHER'; identityNumber: string;
  guardianName: string; guardianPhone: string; guardianRelation: string; overrideReason: string;
};
const emptyConvertForm: ConvertForm = { gender: '', birthDate: '', identityType: '', identityNumber: '', guardianName: '', guardianPhone: '', guardianRelation: '', overrideReason: '' };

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
  const branchId = auth.branchId;
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const requestVersion = useRef(0);
  const canConvert = auth.hasPermission('lead.manage') && auth.hasPermission('member.write');
  const canManageContacts = auth.hasPermission('member.contact.manage');
  const canOverrideIdentity = auth.hasPermission('member.identity.override');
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
  const [convertTarget, setConvertTarget] = useState<Lead | null>(null);
  const [convertForm, setConvertForm] = useState<ConvertForm>(emptyConvertForm);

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

  const load = useCallback(async (nextPage = 1, due = dueOnly) => {
    if (!branchId) {
      setData(null);
      setLoading(false);
      setListError(isArabic ? 'لا يوجد فرع نشط.' : 'No active branch.');
      return;
    }
    const version = ++requestVersion.current;
    setLoading(true);
    setListError(null);
    try {
      const params = new URLSearchParams({ branchId, page: String(nextPage), pageSize: '50' });
      if (due) params.set('due', 'true');
      const result = await apiRequest<LeadPageResponse>(`/leads?${params.toString()}`);
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setData(result);
      setPage(result.page);
    } catch (error) {
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setListError(messageFor(error, isArabic ? 'تعذر تحميل العملاء المحتملين.' : 'Could not load leads.'));
    } finally {
      if (version === requestVersion.current && activeBranch.current === branchId) setLoading(false);
    }
  }, [branchId, dueOnly, isArabic]);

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

  function convertLead(lead: Lead) {
    setConvertTarget(lead);
    setConvertForm(emptyConvertForm);
    setActionError(null);
    setNotice(null);
  }

  async function submitConversion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!convertTarget) return;
    if (Boolean(convertForm.identityType) !== Boolean(convertForm.identityNumber.trim())) {
      setActionError(isArabic ? 'أدخل نوع وثيقة الهوية ورقمها معاً.' : 'Enter both the identity document type and number.');
      return;
    }
    setActionBusy(convertTarget.id);
    setActionError(null);
    setNotice(null);
    try {
      const member = await apiRequest<{ memberNo: number }>(`/leads/${convertTarget.id}/convert`, {
        method: 'POST',
        body: {
          ...(convertForm.gender ? { gender: convertForm.gender } : {}),
          ...(convertForm.birthDate ? { birthDate: convertForm.birthDate } : {}),
          ...(convertForm.identityType && convertForm.identityNumber.trim() ? { identityType: convertForm.identityType, identityNumber: convertForm.identityNumber.trim() } : {}),
          ...(canManageContacts && convertForm.guardianName.trim() ? { guardianName: convertForm.guardianName.trim() } : {}),
          ...(canManageContacts && convertForm.guardianPhone.trim() ? { guardianPhone: convertForm.guardianPhone.trim() } : {}),
          ...(canManageContacts && convertForm.guardianRelation.trim() ? { guardianRelation: convertForm.guardianRelation.trim() } : {}),
          ...(canOverrideIdentity && convertForm.overrideReason.trim() ? { overrideReason: convertForm.overrideReason.trim() } : {}),
        },
      });
      setConvertTarget(null);
      setConvertForm(emptyConvertForm);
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

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="CRM" title={text.title} description={text.description} actions={<span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">{data?.total ?? '—'} {isArabic ? 'استفسار' : 'leads'}</span>} />

      {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{notice}</p>}
      {actionError && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{actionError}</p>}

      {convertTarget && (
        <form className="space-y-4 rounded-3xl border border-teal-200 bg-white p-5 shadow-sm" onSubmit={submitConversion}>
          <div className="flex items-center justify-between gap-3">
            <div><h2 className="font-extrabold">{isArabic ? 'استكمال بيانات العضو قبل التحويل' : 'Complete member details before conversion'}</h2><p className="mt-1 text-sm text-slate-500">{convertTarget.fullName} · {convertTarget.phone}</p></div>
            <button className="icon-button" onClick={() => setConvertTarget(null)} type="button" aria-label={isArabic ? 'إلغاء' : 'Cancel'}><X className="h-4 w-4" /></button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{isArabic ? 'الجنس' : 'Gender'}</span><select className="form-control" value={convertForm.gender} onChange={(event) => setConvertForm({ ...convertForm, gender: event.target.value as ConvertForm['gender'] })}><option value="">—</option><option value="MALE">{isArabic ? 'ذكر' : 'Male'}</option><option value="FEMALE">{isArabic ? 'أنثى' : 'Female'}</option></select></label>
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{isArabic ? 'تاريخ الميلاد' : 'Birth date'}</span><input className="form-control" type="date" value={convertForm.birthDate} onChange={(event) => setConvertForm({ ...convertForm, birthDate: event.target.value })} /></label>
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{isArabic ? 'نوع وثيقة الهوية' : 'Identity document type'}</span><select className="form-control" value={convertForm.identityType} onChange={(event) => setConvertForm({ ...convertForm, identityType: event.target.value as ConvertForm['identityType'] })}><option value="">—</option><option value="NATIONAL_ID">{isArabic ? 'رقم وطني' : 'National ID'}</option><option value="PASSPORT">{isArabic ? 'جواز سفر' : 'Passport'}</option><option value="RESIDENCE_PERMIT">{isArabic ? 'إقامة' : 'Residence permit'}</option><option value="OTHER">{isArabic ? 'أخرى' : 'Other'}</option></select></label>
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{isArabic ? 'رقم الهوية' : 'Identity number'}</span><input className="form-control" maxLength={40} value={convertForm.identityNumber} onChange={(event) => setConvertForm({ ...convertForm, identityNumber: event.target.value })} /></label>
          </div>
          {canManageContacts && <div className="grid gap-3 rounded-2xl border border-slate-200 p-4 sm:grid-cols-2">
            <p className="text-sm font-bold sm:col-span-2">{isArabic ? 'بيانات ولي الأمر' : 'Guardian details'}</p>
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{isArabic ? 'اسم ولي الأمر' : 'Guardian name'}</span><input className="form-control" maxLength={120} value={convertForm.guardianName} onChange={(event) => setConvertForm({ ...convertForm, guardianName: event.target.value })} /></label>
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{isArabic ? 'هاتف ولي الأمر' : 'Guardian phone'}</span><input className="form-control" dir="ltr" maxLength={30} value={convertForm.guardianPhone} onChange={(event) => setConvertForm({ ...convertForm, guardianPhone: event.target.value })} /></label>
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{isArabic ? 'صلة القرابة' : 'Relationship'}</span><input className="form-control" maxLength={40} value={convertForm.guardianRelation} onChange={(event) => setConvertForm({ ...convertForm, guardianRelation: event.target.value })} /></label>
          </div>}
          {canOverrideIdentity && <label className="block space-y-1.5"><span className="text-sm font-semibold">{isArabic ? 'سبب تجاوز شرط الهوية (إن لزم)' : 'Reason to override identity requirement (if needed)'}</span><textarea className="form-control" maxLength={500} value={convertForm.overrideReason} onChange={(event) => setConvertForm({ ...convertForm, overrideReason: event.target.value })} /></label>}
          <div className="flex flex-wrap gap-2"><button className="primary-button" disabled={Boolean(actionBusy)} type="submit">{actionBusy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{isArabic ? 'تحويل إلى عضو' : 'Convert to member'}</button><button className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold" onClick={() => setConvertTarget(null)} type="button">{isArabic ? 'إلغاء' : 'Cancel'}</button></div>
        </form>
      )}

      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold">{text.title}</h2>
          <div className="flex flex-wrap gap-2">
            <button aria-pressed={!dueOnly} className={`rounded-xl px-4 py-2 text-sm font-semibold ${!dueOnly ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`} onClick={() => setDueOnly(false)} type="button">{text.all}</button>
            <button aria-pressed={dueOnly} className={`rounded-xl px-4 py-2 text-sm font-semibold ${dueOnly ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`} onClick={() => setDueOnly(true)} type="button">{text.due}</button>
            <button aria-label={isArabic ? 'تحديث القائمة' : 'Refresh list'} className="icon-button" disabled={loading} onClick={() => void load(page, dueOnly)} type="button"><RefreshCw className="h-4 w-4" /></button>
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
          <div className="py-12 text-center text-sm text-slate-500">{text.empty}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-start text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  {[text.name, text.phone, text.source, text.status, text.followDate, text.actions].map((label) => <th className="px-3 py-3 text-start font-semibold" key={label}>{label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((lead) => (
                  <tr key={lead.id} className="align-top">
                    <td className="px-3 py-4 font-bold text-slate-900">{lead.fullName}</td>
                    <td className="px-3 py-4"><bdi dir="ltr">{lead.phone}</bdi></td>
                    <td className="px-3 py-4 text-slate-600">{lead.source || '—'}</td>
                    <td className="px-3 py-4"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold">{statusLabels[lead.status] ?? lead.status}</span></td>
                    <td className="px-3 py-4 text-slate-600">{lead.nextFollowUpAt ? formatDate(lead.nextFollowUpAt, locale) : '—'}</td>
                    <td className="px-3 py-4">
                      {lead.status !== 'CONVERTED' && lead.status !== 'LOST' && (
                        <div className="flex flex-wrap gap-2">
                          <button className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-50" disabled={actionBusy === lead.id} onClick={() => { setFollowUpLead(lead.id); setFollowUpNote(''); setActionError(null); }} type="button">{text.follow}</button>
                          {canConvert && <button className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-700" disabled={actionBusy === lead.id} onClick={() => void convertLead(lead)} type="button">{text.convert}</button>}
                          <button className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50" disabled={actionBusy === lead.id} onClick={() => void markLost(lead)} type="button">{text.lost}</button>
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && data.total > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-sm text-slate-500">
            <span>{isArabic ? `صفحة ${data.page} من ${pages} · ${data.total} عميل محتمل` : `Page ${data.page} of ${pages} · ${data.total} leads`}</span>
            <div className="flex gap-2">
              <button className="rounded-xl border border-slate-200 px-3 py-2 disabled:opacity-40" disabled={page <= 1 || loading} onClick={() => void load(page - 1, dueOnly)} type="button"><ChevronRight className="h-4 w-4" />{text.previous}</button>
              <button className="rounded-xl border border-slate-200 px-3 py-2 disabled:opacity-40" disabled={page >= pages || loading} onClick={() => void load(page + 1, dueOnly)} type="button">{text.next}<ChevronLeft className="h-4 w-4" /></button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-2xl bg-slate-100 text-slate-700"><UserRoundPlus className="h-5 w-5" /></div>
          <div><h2 className="font-extrabold">{text.add}</h2><p className="mt-1 text-xs text-slate-500">{isArabic ? 'تسجيل بيانات المهتم ومصدر الاستفسار.' : 'Capture the prospect and enquiry source.'}</p></div>
        </div>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-4" onSubmit={createLead}>
          <label className="block space-y-2 text-sm font-semibold text-slate-700">{text.name}<input className="form-control" minLength={2} onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))} required value={form.fullName} /></label>
          <label className="block space-y-2 text-sm font-semibold text-slate-700">{text.phone}<input className="form-control" dir="ltr" onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} required value={form.phone} /></label>
          <label className="block space-y-2 text-sm font-semibold text-slate-700">{text.source}<input className="form-control" onChange={(event) => setForm((current) => ({ ...current, source: event.target.value }))} value={form.source} /></label>
          <label className="block space-y-2 text-sm font-semibold text-slate-700">{text.followDate}<input className="form-control" onChange={(event) => setForm((current) => ({ ...current, nextFollowUpAt: event.target.value }))} type="datetime-local" value={form.nextFollowUpAt} /></label>
          {formError && <p className="md:col-span-2 xl:col-span-4 text-sm text-rose-700" role="alert">{formError}</p>}
          <div className="md:col-span-2 xl:col-span-4"><button className="primary-button" disabled={saving} type="submit">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{saving ? text.saving : text.save}</button></div>
        </form>
      </section>
    </div>
  );
}
