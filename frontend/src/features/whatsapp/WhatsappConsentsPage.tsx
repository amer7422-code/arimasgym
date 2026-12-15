import { useState, type FormEvent } from 'react';
import { LoaderCircle, Search } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { formatDate } from '../../shared/formatters';
import { InlineAlert, PageHeader } from '../../shared/ui/Primitives';
import type { ConsentEntry, ConsentKind, ConsentStatus, WhatsappConsent } from './whatsappTypes';

type Props = { isArabic: boolean };

const SECONDARY = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50';

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

// WA-002: service and marketing consent per phone number, recorded by staff. Having a number or a membership is
// not consent; a stop word from the contact withdraws both.
export default function WhatsappConsentsPage({ isArabic }: Props) {
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [consent, setConsent] = useState<WhatsappConsent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const t = {
    eyebrow: isArabic ? 'التسويق' : 'Marketing',
    title: isArabic ? 'موافقات واتساب' : 'WhatsApp consent',
    description: isArabic
      ? 'سجّل موافقة الشخص على الرسائل الخدمية (تأكيد اشتراك، تذكير انتهاء) وعلى الرسائل التسويقية، كلٌّ على حدة. وجود الرقم أو العضوية ليس موافقة.'
      : 'Record consent to service messages (subscription confirmations, expiry reminders) and to marketing messages separately. Having a number or a membership is not consent.',
    phone: isArabic ? 'رقم الهاتف' : 'Phone number',
    find: isArabic ? 'بحث' : 'Look up',
    service: isArabic ? 'الرسائل الخدمية' : 'Service messages',
    marketing: isArabic ? 'الرسائل التسويقية' : 'Marketing messages',
    none: isArabic ? 'لم تُسجل بعد' : 'Not recorded',
    granted: isArabic ? 'موافق' : 'Agreed',
    revoked: isArabic ? 'غير موافق' : 'Withdrawn',
    byStaff: isArabic ? 'سجّلها موظف' : 'Recorded by staff',
    byStop: isArabic ? 'أرسل كلمة إيقاف' : 'Sent a stop word',
    grant: isArabic ? 'تسجيل الموافقة' : 'Record agreement',
    revoke: isArabic ? 'سحب الموافقة' : 'Withdraw',
    note: isArabic ? 'ملاحظة (اختيارية)، مثل: وافق شفهياً عند التسجيل' : 'Note (optional), e.g. agreed in person at sign-up',
    member: isArabic ? 'العضو' : 'Member',
    failed: isArabic ? 'تعذر تنفيذ الطلب.' : 'The request failed.',
  };

  async function lookUp(event: FormEvent) {
    event.preventDefault();
    if (busy || phone.trim() === '') return;
    setBusy(true);
    setError(null);
    try {
      setConsent(await apiRequest<WhatsappConsent>(`/whatsapp/consents?phone=${encodeURIComponent(phone.trim())}`));
    } catch (err) {
      setConsent(null);
      setError(messageFor(err, t.failed));
    } finally {
      setBusy(false);
    }
  }

  async function change(kind: ConsentKind, status: ConsentStatus) {
    if (!consent || busy) return;
    setBusy(true);
    setError(null);
    try {
      setConsent(await apiRequest<WhatsappConsent>('/whatsapp/consents', {
        method: 'PUT',
        body: { phone: consent.phone, kind, status, note: note.trim() || null },
      }));
      setNote('');
    } catch (err) {
      setError(messageFor(err, t.failed));
    } finally {
      setBusy(false);
    }
  }

  function card(kind: ConsentKind, title: string, entry: ConsentEntry | null) {
    const granted = entry?.status === 'GRANTED';
    return (
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" data-testid={`consent-${kind.toLowerCase()}`}>
        <h2 className="font-extrabold text-slate-900">{title}</h2>
        <p className={`mt-2 text-sm font-bold ${granted ? 'text-emerald-700' : entry ? 'text-rose-700' : 'text-slate-500'}`}>
          {entry ? (granted ? t.granted : t.revoked) : t.none}
        </p>
        {entry && (
          <p className="mt-1 text-xs text-slate-500">
            {entry.source === 'STOP_WORD' ? t.byStop : t.byStaff} · {formatDate(entry.recordedAt, locale, { dateStyle: 'medium', timeStyle: 'short' })}
            {entry.note ? ` · ${entry.note}` : ''}
          </p>
        )}
        <div className="mt-4 flex gap-2">
          <button className="primary-button disabled:opacity-50" disabled={busy || granted} onClick={() => void change(kind, 'GRANTED')} type="button">{t.grant}</button>
          <button className={SECONDARY} disabled={busy || !granted} onClick={() => void change(kind, 'REVOKED')} type="button">{t.revoke}</button>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t.eyebrow} title={t.title} description={t.description} />

      <form className="flex flex-wrap items-end gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" onSubmit={(event) => void lookUp(event)}>
        <label className="block min-w-[14rem] flex-1 space-y-2 text-sm font-semibold text-slate-700">
          <span>{t.phone}</span>
          <input className="form-control" dir="ltr" inputMode="tel" onChange={(e) => setPhone(e.target.value)} placeholder="0912 345 678" required value={phone} />
        </label>
        <button className="primary-button disabled:opacity-50" disabled={busy} type="submit">
          {busy ? <LoaderCircle aria-hidden="true" className="me-1 inline h-4 w-4 animate-spin" /> : <Search aria-hidden="true" className="me-1 inline h-4 w-4" />}
          {t.find}
        </button>
      </form>

      {error && <InlineAlert message={error} />}

      {consent && (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            <span dir="ltr">{consent.phone}</span>
            {consent.memberName && <> · {t.member}: {consent.memberName}</>}
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            {card('SERVICE', t.service, consent.service)}
            {card('MARKETING', t.marketing, consent.marketing)}
          </div>
          <label className="block space-y-2 text-sm font-semibold text-slate-700">
            <span>{t.note}</span>
            <input className="form-control" maxLength={200} onChange={(e) => setNote(e.target.value)} value={note} />
          </label>
        </div>
      )}
    </div>
  );
}
