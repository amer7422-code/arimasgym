import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LoaderCircle, X } from 'lucide-react';
import { CheckCircle2, Download, MessageCircle, Search } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { useDialogFocus } from '../../shared/ui/dialogFocus';
import { useUnsavedGuard } from '../../shared/ui/unsavedGuard';
import { INVITE_SOURCE, inviteBlocker, inviteMessage, passLastDay, whatsappLink, type InviteAllowance } from './inviteFriend';

// REF-001: invite a friend from the dashboard "+" menu. The member's current subscription grants the invitations;
// the friend gets a one-visit pass shown as a QR code and a barcode.

type MemberHit = { id: string; memberNo: number; fullName: string };
type Props = { isArabic: boolean; branchId: string; clubName: string; onClose: () => void };
type Saved = { link: string | null; code: string | null; lastDay: string | null; image: string | null };

export default function InviteFriendDialog({ isArabic, branchId, clubName, onClose }: Props) {
  const t = text(isArabic);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<MemberHit[]>([]);
  const [inviter, setInviter] = useState<MemberHit | null>(null);
  const [allowance, setAllowance] = useState<InviteAllowance | null>(null);
  const [friendName, setFriendName] = useState('');
  const [friendPhone, setFriendPhone] = useState('');
  // SUB-INVITES-01: the guest's national ID, and what the invitation policy asks back.
  const [nationalId, setNationalId] = useState('');
  const [confirmNationalId, setConfirmNationalId] = useState(false);
  const [askOverride, setAskOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [askConfirm, setAskConfirm] = useState(false);
  // SUB-INVITES-02: the guest's agreement to WhatsApp, and an override request when a limit stops the invitation.
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [askRequest, setAskRequest] = useState(false);
  const [requestReason, setRequestReason] = useState('');
  const [requestSent, setRequestSent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = useUnsavedGuard(panel, onClose, isArabic, saved === null && !requestSent);

  function inviteBody(): Record<string, unknown> {
    return {
      branchId, fullName: friendName.trim(), phone: friendPhone.trim(), source: INVITE_SOURCE, referredByMemberId: inviter?.id,
      ...(nationalId.trim() ? { nationalId: nationalId.trim() } : {}),
      ...(confirmNationalId ? { confirmNationalId: true } : {}),
      ...(askOverride && overrideReason.trim() ? { overrideReason: overrideReason.trim() } : {}),
      ...(whatsappConsent ? { whatsappConsent: true } : {}),
    };
  }

  async function sendRequest() {
    if (requestReason.trim().length < 3) { setError(t.requestReasonNeeded); return; }
    setSaving(true);
    setError(null);
    try {
      await apiRequest('/leads/invite-override-requests', { method: 'POST', body: { invite: inviteBody(), reason: requestReason.trim() } });
      setRequestSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.failed);
    } finally {
      setSaving(false);
    }
  }
  useDialogFocus(panel, close);

  useEffect(() => {
    if (inviter || query.trim().length < 2) { setHits([]); return; }
    let cancelled = false;
    const handle = window.setTimeout(() => {
      const params = new URLSearchParams({ branchId, page: '1', pageSize: '8', q: query.trim() });
      apiRequest<{ items: MemberHit[] }>(`/members?${params.toString()}`)
        .then((page) => { if (!cancelled) setHits(page.items); })
        .catch(() => { if (!cancelled) setHits([]); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(handle); };
  }, [query, inviter, branchId]);

  useEffect(() => {
    setAllowance(null);
    if (!inviter) return;
    let cancelled = false;
    const params = new URLSearchParams({ branchId, memberId: inviter.id });
    apiRequest<InviteAllowance>(`/leads/invite-allowance?${params.toString()}`)
      .then((result) => { if (!cancelled) setAllowance(result); })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : (isArabic ? 'تعذر قراءة دعوات العضو.' : "Could not read the member's invitations."));
      });
    return () => { cancelled = true; };
  }, [inviter, branchId, isArabic]);

  const blocker = allowance ? inviteBlocker(allowance, isArabic) : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!inviter || friendName.trim().length < 2 || !friendPhone.trim()) { setError(t.missing); return; }
    if (blocker) { setError(blocker); return; }
    setSaving(true);
    setError(null);
    try {
      const lead = await apiRequest<{ id: string; phone: string; inviteCode: string | null; inviteExpiresAt: string | null }>('/leads', {
        method: 'POST',
        body: inviteBody(),
      });
      const lastDay = lead.inviteExpiresAt ? passLastDay(lead.inviteExpiresAt, 'ar-EG') : null;
      const pass = lead.inviteCode && lastDay ? { code: lead.inviteCode, lastDay } : undefined;
      // The picture is a convenience; the code in the message works on its own.
      const card = lead.inviteCode
        ? await apiRequest<{ image: string }>(`/leads/${lead.id}/invite-card`).catch(() => null)
        : null;
      setSaved({
        link: whatsappLink(lead.phone, inviteMessage(friendName, inviter.fullName, clubName, pass)),
        code: lead.inviteCode,
        lastDay: lead.inviteExpiresAt ? passLastDay(lead.inviteExpiresAt, locale) : null,
        image: card?.image ?? null,
      });
    } catch (err) {
      // SUB-INVITES-01: the policy can warn about a national ID used before, or ask for an override reason.
      if (err instanceof ApiError && err.status === 409 && err.message.includes('Confirm to invite anyway')) {
        setAskConfirm(true);
        setError(t.nationalIdSeen);
      } else if (err instanceof ApiError && err.status === 409 && err.message.includes('Write an override reason')) {
        setAskOverride(true);
        setError(t.overrideNeeded(err.message.split('. Write')[0] ?? err.message));
      } else if (err instanceof ApiError && err.status === 409 && err.message.includes('Send an override request')) {
        // SUB-INVITES-02: without the permission, the invitation can wait for a manager's approval.
        setAskRequest(true);
        setError(t.requestNeeded(err.message.split('. Send')[0] ?? err.message));
      } else {
        setError(err instanceof ApiError ? err.message : t.failed);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div aria-labelledby="invite-title" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 outline-none" ref={panel} role="dialog" tabIndex={-1}>
      <div className="max-h-[90dvh] w-full max-w-md space-y-4 overflow-auto rounded-3xl bg-white p-5 shadow-xl" dir={isArabic ? 'rtl' : 'ltr'}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-black" id="invite-title">{t.title}</h2>
          <button aria-label={t.close} className="icon-button" onClick={close} type="button"><X className="h-4 w-4" /></button>
        </div>

        {requestSent ? (
          <div className="space-y-3" role="status">
            <p className="flex items-center gap-2 font-bold text-emerald-700"><CheckCircle2 className="h-5 w-5" />{t.requestSent}</p>
            <p className="text-sm text-slate-600">{t.requestSentNote}</p>
            <button className="primary-button w-full justify-center" onClick={onClose} type="button">{t.done}</button>
          </div>
        ) : saved ? (
          <div className="space-y-3" role="status">
            <p className="flex items-center gap-2 font-bold text-emerald-700"><CheckCircle2 className="h-5 w-5" />{t.saved}</p>
            {saved.code && (
              <div className="space-y-2 rounded-2xl border border-slate-200 p-3 text-center">
                {saved.image && <img alt={t.passAlt} className="mx-auto max-h-64" src={saved.image} />}
                <p className="font-mono text-lg font-black" dir="ltr">{saved.code}</p>
                {saved.lastDay && <p className="text-sm text-slate-600">{t.validUntil(saved.lastDay)}</p>}
                {saved.image && (
                  <a className="inline-flex items-center gap-2 text-sm font-bold text-teal-700" download={`${saved.code}.png`} href={saved.image}><Download className="h-4 w-4" />{t.download}</a>
                )}
              </div>
            )}
            {saved.link ? (
              <a className="primary-button w-full justify-center" href={saved.link} rel="noopener noreferrer" target="_blank"><MessageCircle className="h-4 w-4" />{t.whatsapp}</a>
            ) : <p className="text-sm text-slate-500">{t.noLink}</p>}
            <button className="w-full rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold" onClick={onClose} type="button">{t.done}</button>
          </div>
        ) : (
          <form className="space-y-3" onSubmit={submit}>
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold">{t.inviter} *</span>
              {inviter ? (
                <span className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                  <span className="font-bold">{inviter.fullName} · #{inviter.memberNo}</span>
                  <button className="text-xs font-bold text-teal-700" onClick={() => { setInviter(null); setQuery(''); setError(null); }} type="button">{t.change}</button>
                </span>
              ) : (
                <span className="relative block">
                  <Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input autoComplete="off" className="form-control ps-9! pe-10!" data-unsaved="ignore" enterKeyHint="search" onChange={(e) => setQuery(e.target.value)} placeholder={t.searchHint} value={query} />
                </span>
              )}
            </label>
            {!inviter && hits.length > 0 && (
              <ul className="max-h-48 overflow-auto rounded-xl border border-slate-200" role="listbox" aria-label={t.inviter}>
                {hits.map((hit) => (
                  <li key={hit.id}>
                    <button className="w-full px-3 py-2 text-start text-sm hover:bg-slate-50" onClick={() => { setInviter(hit); setHits([]); }} role="option" aria-selected={false} type="button">{hit.fullName} · #{hit.memberNo}</button>
                  </li>
                ))}
              </ul>
            )}
            {inviter && allowance && (
              blocker
                ? <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="note">{blocker}</p>
                : <p className="text-sm font-semibold text-slate-600">{t.left(allowance.remaining, allowance.total)}</p>
            )}
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{t.friendName} *</span><input className="form-control" maxLength={120} onChange={(e) => setFriendName(e.target.value)} value={friendName} /></label>
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{t.friendPhone} *</span><input className="form-control" dir="ltr" maxLength={30} onChange={(e) => setFriendPhone(e.target.value)} placeholder="+2499…" value={friendPhone} /></label>
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{t.nationalId}</span><input className="form-control" dir="ltr" maxLength={40} name="nationalId" onChange={(e) => { setNationalId(e.target.value); setConfirmNationalId(false); setAskConfirm(false); }} value={nationalId} /></label>
            {askConfirm && (
              <label className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                <input checked={confirmNationalId} className="kit-switch mt-0.5" name="confirmNationalId" onChange={(e) => setConfirmNationalId(e.target.checked)} role="switch" type="checkbox" />
                <span>{t.confirmNationalId}</span>
              </label>
            )}
            {askOverride && (
              <label className="block space-y-1.5"><span className="text-sm font-semibold">{t.overrideReason} *</span><input className="form-control" maxLength={500} minLength={3} name="overrideReason" onChange={(e) => setOverrideReason(e.target.value)} value={overrideReason} /></label>
            )}
            <label className="setting-toggle-row flex items-start gap-2 rounded-xl p-1 text-sm">
              <input checked={whatsappConsent} className="kit-switch mt-0.5" name="whatsappConsent" onChange={(e) => setWhatsappConsent(e.target.checked)} role="switch" type="checkbox" />
              <span><span className="font-semibold">{t.consent}</span><span className="block text-xs text-slate-500">{t.consentHint}</span></span>
            </label>
            {askRequest && (
              <div className="space-y-2 rounded-xl bg-amber-50 p-3">
                <label className="block space-y-1.5"><span className="text-sm font-semibold text-amber-900">{t.requestReason} *</span><input className="form-control" maxLength={500} minLength={3} name="requestReason" onChange={(e) => setRequestReason(e.target.value)} value={requestReason} /></label>
                <button className="secondary-button w-full justify-center" disabled={saving} onClick={() => void sendRequest()} type="button">{t.sendRequest}</button>
              </div>
            )}
            <p className="text-xs text-slate-500">{allowance && !blocker ? (allowance.passEnabled === false ? t.noteNoPass(allowance.rewardDays) : t.notePass(allowance.validDays, allowance.rewardDays, allowance.validUnit === 'HOURS')) : t.note}</p>
            {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>}
            <button className="primary-button w-full justify-center" disabled={saving || Boolean(blocker)} type="submit">{saving && <LoaderCircle className="h-4 w-4 animate-spin" />}{t.save}</button>
          </form>
        )}
      </div>
    </div>
  );
}

function text(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    title: p('دعوة صديق', 'Invite a friend'),
    close: p('إغلاق', 'Close'),
    inviter: p('العضو الذي يدعو', 'Inviting member'),
    searchHint: p('ابحث بالاسم أو الهاتف أو رقم العضوية', 'Search by name, phone or member number'),
    change: p('تغيير', 'Change'),
    friendName: p('اسم الصديق', "Friend's name"),
    friendPhone: p('هاتف الصديق', "Friend's phone"),
    left: (remaining: number, total: number) => p(`الدعوات المتبقية في اشتراكه: ${remaining} من ${total}`, `Invitations left on this subscription: ${remaining} of ${total}`),
    note: p('يُسجَّل الصديق عميلاً محتملاً مرتبطاً بالعضو. الدعوة تُرسل من واتساب على هاتفك، ولا يُرسل للضيف شيء تلقائياً إلا بموافقته.', 'The friend is saved as a lead linked to the member. You send the invitation from WhatsApp on your phone; nothing goes to the guest automatically without their agreement.'),
    notePass: (days: number, reward: number, hours = false) => p(
      `يحصل الصديق على رمز لزيارة واحدة صالح ${days} ${hours ? 'ساعة' : 'أيام'}.${reward > 0 ? ` وعند أول اشتراك مدفوع له تُضاف ${reward} أيام لاشتراك العضو.` : ''} الدعوة تُرسل من واتساب على هاتفك.`,
      `The friend gets a one-visit code valid for ${days} ${hours ? 'hours' : 'days'}.${reward > 0 ? ` When they first pay for a subscription, the member gets ${reward} extra days.` : ''} You send it from WhatsApp on your phone.`,
    ),
    save: p('حفظ الدعوة', 'Save invitation'),
    nationalId: p('الرقم القومي للصديق (اختياري)', "Friend's national ID (optional)"),
    nationalIdSeen: p('هذا الرقم القومي استُخدم من قبل لعضو أو لدعوة سابقة. فعّل التأكيد لتدعو رغم ذلك.', 'This national ID was used before by a member or an earlier invitation. Turn on the confirmation to invite anyway.'),
    confirmNationalId: p('أؤكد الدعوة رغم تكرار الرقم القومي', 'Invite anyway, though the national ID was used before'),
    overrideReason: p('سبب تجاوز حد الدعوات', 'Reason to pass the invitation limit'),
    consent: p('الضيف موافق على رسائل واتساب من النادي', 'The guest agrees to WhatsApp messages from the club'),
    consentHint: p('تذكرة الدعوة ورابط تقييم الزيارة، حين تكون رسائلهما التلقائية مشغّلة.', 'The pass and the visit rating link, when their automatic messages are on.'),
    requestNeeded: (why: string) => p(`${why}. يمكنك إرسال طلب تجاوز للمدير، ويظهر له في مركز الموافقات.`, `${why}. You can send an override request to a manager; it shows in the approvals center.`),
    requestReason: p('سبب طلب التجاوز', 'Reason for the override request'),
    requestReasonNeeded: p('اكتب سبب طلب التجاوز.', 'Write the reason for the override request.'),
    sendRequest: p('إرسال طلب للمدير', 'Send the request to a manager'),
    requestSent: p('أُرسل طلب التجاوز', 'Override request sent'),
    requestSentNote: p('تُحفظ الدعوة حين يوافق عليها من يملك صلاحية التجاوز في مركز الموافقات.', 'The invitation is saved when someone with the override permission approves it in the approvals center.'),
    done: p('تم', 'Done'),
    overrideNeeded: (why: string) => p(`تجاوزت الدعوة حداً في سياسة الدعوات (${why}). اكتب سبب التجاوز ثم احفظ.`, `This invitation passes a limit of the invitation policy (${why}). Write the reason, then save.`),
    noteNoPass: (reward: number) => p(
      `يُسجَّل الصديق عميلاً محتملاً بلا تذكرة دخول.${reward > 0 ? ` وعند أول اشتراك مدفوع له تُضاف ${reward} أيام لاشتراك العضو.` : ''}`,
      `The friend is saved as a lead with no entry pass.${reward > 0 ? ` When they first pay for a subscription, the member gets ${reward} extra days.` : ''}`,
    ),
    saved: p('حُفظت الدعوة في العملاء المحتملين.', 'The invitation is saved in leads.'),
    passAlt: p('رمز الدعوة: QR وباركود', 'Invitation code: QR and barcode'),
    validUntil: (day: string) => p(`صالح لزيارة واحدة حتى ${day}`, `Valid for one visit until ${day}`),
    download: p('تنزيل صورة الرمز', 'Download the code picture'),
    whatsapp: p('إرسال الدعوة على واتساب', 'Send the invitation on WhatsApp'),
    noLink: p('تعذر تجهيز رابط واتساب لهذا الرقم.', 'A WhatsApp link could not be made for this number.'),
    done: p('تم', 'Done'),
    missing: p('اختر العضو واكتب اسم الصديق وهاتفه.', "Choose the member and enter the friend's name and phone."),
    failed: p('تعذر حفظ الدعوة.', 'Could not save the invitation.'),
  };
}
