import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, LoaderCircle, MessageCircle, Search, X } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { INVITE_SOURCE, inviteMessage, whatsappLink } from './inviteFriend';

// REF-001: invite a friend from the dashboard "+" menu.

type MemberHit = { id: string; memberNo: number; fullName: string };
type Props = { isArabic: boolean; branchId: string; clubName: string; onClose: () => void };

export default function InviteFriendDialog({ isArabic, branchId, clubName, onClose }: Props) {
  const t = text(isArabic);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<MemberHit[]>([]);
  const [inviter, setInviter] = useState<MemberHit | null>(null);
  const [friendName, setFriendName] = useState('');
  const [friendPhone, setFriendPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ link: string | null } | null>(null);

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

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!inviter || friendName.trim().length < 2 || !friendPhone.trim()) { setError(t.missing); return; }
    setSaving(true);
    setError(null);
    try {
      const lead = await apiRequest<{ phone: string }>('/leads', {
        method: 'POST',
        body: { branchId, fullName: friendName.trim(), phone: friendPhone.trim(), source: INVITE_SOURCE, referredByMemberId: inviter.id },
      });
      setSaved({ link: whatsappLink(lead.phone, inviteMessage(friendName, inviter.fullName, clubName)) });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.failed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div aria-labelledby="invite-title" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" role="dialog">
      <div className="w-full max-w-md space-y-4 rounded-3xl bg-white p-5 shadow-xl" dir={isArabic ? 'rtl' : 'ltr'}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-black" id="invite-title">{t.title}</h2>
          <button aria-label={t.close} className="icon-button" onClick={onClose} type="button"><X className="h-4 w-4" /></button>
        </div>

        {saved ? (
          <div className="space-y-3" role="status">
            <p className="flex items-center gap-2 font-bold text-emerald-700"><CheckCircle2 className="h-5 w-5" />{t.saved}</p>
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
                  <button className="text-xs font-bold text-teal-700" onClick={() => { setInviter(null); setQuery(''); }} type="button">{t.change}</button>
                </span>
              ) : (
                <span className="relative block">
                  <Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input className="form-control ps-9" onChange={(e) => setQuery(e.target.value)} placeholder={t.searchHint} value={query} />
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
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{t.friendName} *</span><input className="form-control" maxLength={120} onChange={(e) => setFriendName(e.target.value)} value={friendName} /></label>
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{t.friendPhone} *</span><input className="form-control" dir="ltr" maxLength={30} onChange={(e) => setFriendPhone(e.target.value)} placeholder="+2499…" value={friendPhone} /></label>
            <p className="text-xs text-slate-500">{t.note}</p>
            {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>}
            <button className="primary-button w-full justify-center" disabled={saving} type="submit">{saving && <LoaderCircle className="h-4 w-4 animate-spin" />}{t.save}</button>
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
    note: p('يُسجَّل الصديق عميلاً محتملاً مرتبطاً بالعضو. الدعوة تُرسل من واتساب على هاتفك، ولا يُرسل شيء تلقائياً.', 'The friend is saved as a lead linked to the member. You send the invitation from WhatsApp on your phone; nothing is sent automatically.'),
    save: p('حفظ الدعوة', 'Save invitation'),
    saved: p('حُفظت الدعوة في العملاء المحتملين.', 'The invitation is saved in leads.'),
    whatsapp: p('إرسال الدعوة على واتساب', 'Send the invitation on WhatsApp'),
    noLink: p('تعذر تجهيز رابط واتساب لهذا الرقم.', 'A WhatsApp link could not be made for this number.'),
    done: p('تم', 'Done'),
    missing: p('اختر العضو واكتب اسم الصديق وهاتفه.', "Choose the member and enter the friend's name and phone."),
    failed: p('تعذر حفظ الدعوة.', 'Could not save the invitation.'),
  };
}
