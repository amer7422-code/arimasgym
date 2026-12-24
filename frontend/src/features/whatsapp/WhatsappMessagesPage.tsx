import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LoaderCircle, RotateCcw, X } from 'lucide-react';
import { CircleAlert, Send } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { formatDate } from '../../shared/formatters';
import { InlineAlert, LoadingState, PageHeader } from '../../shared/ui/Primitives';
import {
  MESSAGE_REASON_LABELS,
  MESSAGE_STATUS_LABELS,
  type ConsentKind,
  type MessageStatus,
  type WhatsappMessage,
  type WhatsappMessageList,
  type WhatsappTemplate,
} from './whatsappTypes';

type Props = { isArabic: boolean };

const SECONDARY = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50';
const FILTERS: (MessageStatus | 'ALL')[] = ['ALL', 'QUEUED', 'HELD', 'SENT', 'FAILED', 'CANCELLED'];
const CANCELLABLE: MessageStatus[] = ['QUEUED', 'HELD', 'FAILED'];
const REFRESH_MS = 10_000;

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

// WA-003: the send queue. Staff queue a message to a number that has given the matching consent; the server
// sends it from the automatic-send number with random gaps, within the daily limit and outside quiet hours.
export default function WhatsappMessagesPage({ isArabic }: Props) {
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [list, setList] = useState<WhatsappMessageList | null>(null);
  const [filter, setFilter] = useState<MessageStatus | 'ALL'>('ALL');
  const [templates, setTemplates] = useState<WhatsappTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [to, setTo] = useState('');
  const [kind, setKind] = useState<ConsentKind>('SERVICE');
  const [text, setText] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [busy, setBusy] = useState(false);

  const t = {
    eyebrow: isArabic ? 'التسويق' : 'Marketing',
    title: isArabic ? 'رسائل واتساب' : 'WhatsApp messages',
    description: isArabic
      ? 'كل رسالة تنتظر دورها في الطابور، وتخرج من رقم الإرسال التلقائي بفواصل عشوائية، ضمن الحد اليومي، وخارج ساعات الهدوء. لا تُرسل إلا لرقم سجّل موافقته.'
      : 'Each message waits its turn and leaves from the automatic-send number with random gaps, within the daily limit and outside quiet hours. Only numbers that have given consent receive messages.',
    compose: isArabic ? 'رسالة جديدة' : 'New message',
    to: isArabic ? 'رقم الهاتف' : 'Phone number',
    kind: isArabic ? 'نوع الرسالة' : 'Message type',
    service: isArabic ? 'خدمية (تأكيد أو تذكير)' : 'Service (confirmation or reminder)',
    marketing: isArabic ? 'تسويقية (عرض أو دعوة)' : 'Marketing (offer or invitation)',
    template: isArabic ? 'البدء من قالب (اختياري)' : 'Start from a template (optional)',
    noTemplate: isArabic ? 'بلا قالب' : 'No template',
    text: isArabic ? 'نص الرسالة' : 'Message text',
    queue: isArabic ? 'إضافة إلى الطابور' : 'Add to the queue',
    queued: isArabic ? 'أُضيفت الرسالة إلى الطابور.' : 'The message was added to the queue.',
    heldNow: isArabic ? 'أُضيفت الرسالة لكنها معلقة حتى يتصل رقم الإرسال التلقائي.' : 'The message was added but is held until the automatic-send number connects.',
    release: isArabic ? 'إعادة إرسال المعلقة' : 'Send held messages again',
    released: (queued: number, held: number) =>
      isArabic ? `عادت ${queued} رسالة إلى الطابور، وبقيت ${held} معلقة.` : `${queued} back in the queue, ${held} still held.`,
    cancel: isArabic ? 'إلغاء' : 'Cancel',
    all: isArabic ? 'الكل' : 'All',
    empty: isArabic ? 'لا توجد رسائل.' : 'No messages.',
    loading: isArabic ? 'جارٍ تحميل الرسائل' : 'Loading messages',
    failed: isArabic ? 'تعذر تنفيذ الطلب.' : 'The request failed.',
    templateFilled: isArabic ? 'استبدل المتغيرات بين { } بقيمها قبل الإرسال.' : 'Replace the {placeholders} with their values before sending.',
  };

  const load = useCallback(async () => {
    try {
      const query = filter === 'ALL' ? '' : `?status=${filter}`;
      setList(await apiRequest<WhatsappMessageList>(`/whatsapp/messages${query}`));
      setError(null);
    } catch (err) {
      setError(messageFor(err, t.failed));
    } finally {
      setLoading(false);
    }
  }, [filter, t.failed]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    apiRequest<{ items: WhatsappTemplate[] }>('/whatsapp/templates')
      .then((result) => setTemplates(result.items))
      .catch(() => setTemplates([]));
  }, []);

  function pickTemplate(id: string) {
    setTemplateId(id);
    const template = templates.find((item) => item.id === id);
    if (template) setText(template.body);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || to.trim() === '' || text.trim() === '') return;
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const created = await apiRequest<WhatsappMessage>('/whatsapp/messages', {
        method: 'POST',
        body: { to: to.trim(), kind, text: text.trim(), ...(templateId ? { templateId } : {}) },
      });
      setNotice(created.status === 'HELD' ? t.heldNow : t.queued);
      setTo('');
      setText('');
      setTemplateId('');
      await load();
    } catch (err) {
      setError(messageFor(err, t.failed));
    } finally {
      setBusy(false);
    }
  }

  async function releaseHeld() {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const result = await apiRequest<{ queued: number; stillHeld: number }>('/whatsapp/messages/release', { method: 'POST', body: {} });
      setNotice(t.released(result.queued, result.stillHeld));
      await load();
    } catch (err) {
      setError(messageFor(err, t.failed));
    } finally {
      setBusy(false);
    }
  }

  async function cancel(id: string) {
    setError(null);
    try {
      await apiRequest<WhatsappMessage>(`/whatsapp/messages/${id}/cancel`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(messageFor(err, t.failed));
    }
  }

  if (loading) return <LoadingState label={t.loading} />;

  const counts = list?.counts;
  const waiting = (counts?.HELD ?? 0) + (counts?.FAILED ?? 0);

  return (
    <div className="space-y-6">
      <PageHeader icon="whatsappMessages" eyebrow={t.eyebrow} title={t.title} description={t.description} />

      <form className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="whatsapp-compose" onSubmit={(event) => void submit(event)}>
        <h2 className="text-lg font-extrabold text-slate-900">{t.compose}</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="block space-y-2 text-sm font-semibold text-slate-700">
            <span>{t.to}</span>
            <input className="form-control" dir="ltr" maxLength={20} onChange={(e) => setTo(e.target.value)} required value={to} />
          </label>
          <label className="block space-y-2 text-sm font-semibold text-slate-700">
            <span>{t.kind}</span>
            <select className="form-control" onChange={(e) => setKind(e.target.value as ConsentKind)} value={kind}>
              <option value="SERVICE">{t.service}</option>
              <option value="MARKETING">{t.marketing}</option>
            </select>
          </label>
          <label className="block space-y-2 text-sm font-semibold text-slate-700">
            <span>{t.template}</span>
            <select className="form-control" onChange={(e) => pickTemplate(e.target.value)} value={templateId}>
              <option value="">{t.noTemplate}</option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>{template.name}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="block space-y-2 text-sm font-semibold text-slate-700">
          <span>{t.text}</span>
          <textarea className="form-control min-h-28" maxLength={4096} onChange={(e) => setText(e.target.value)} required value={text} />
        </label>
        {templateId && /\{[a-z_]+\}/.test(text) && <p className="text-xs font-semibold text-amber-800">{t.templateFilled}</p>}
        <button className="primary-button disabled:opacity-50" disabled={busy || to.trim() === '' || text.trim() === ''} type="submit">
          {busy ? <LoaderCircle aria-hidden="true" className="me-1 inline h-4 w-4 animate-spin" /> : <Send aria-hidden="true" className="me-1 inline h-4 w-4" />}
          {t.queue}
        </button>
      </form>

      {notice && <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800" data-testid="whatsapp-notice">{notice}</p>}
      {error && <InlineAlert message={error} />}

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((status) => (
          <button
            className={`${SECONDARY} ${filter === status ? 'border-emerald-600 text-emerald-800' : ''}`}
            key={status}
            onClick={() => setFilter(status)}
            type="button"
          >
            {status === 'ALL' ? t.all : isArabic ? MESSAGE_STATUS_LABELS[status].ar : MESSAGE_STATUS_LABELS[status].en}
            {status !== 'ALL' && counts ? ` (${counts[status]})` : ''}
          </button>
        ))}
        <button className={`${SECONDARY} ms-auto`} disabled={busy || waiting === 0} onClick={() => void releaseHeld()} type="button">
          <RotateCcw aria-hidden="true" className="me-1 inline h-4 w-4" />{t.release} ({waiting})
        </button>
      </div>

      {!list || list.items.length === 0 ? (
        <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">{t.empty}</p>
      ) : (
        <ul className="space-y-3">
          {list.items.map((message) => {
            const status = MESSAGE_STATUS_LABELS[message.status];
            const reason = message.reason ? MESSAGE_REASON_LABELS[message.reason] : null;
            return (
              <li className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="whatsapp-message" key={message.id}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-bold text-slate-900" dir="ltr">{message.toPhone}</span>
                  <StatusBadge tone={status.tone}>{isArabic ? status.ar : status.en}</StatusBadge>
                  <span className="text-xs text-slate-500">{message.consentKind === 'MARKETING' ? t.marketing : t.service}</span>
                  <span className="text-xs text-slate-500">
                    {formatDate(message.sentAt ?? message.createdAt, locale, { dateStyle: 'medium', timeStyle: 'short' })}
                  </span>
                  {CANCELLABLE.includes(message.status) && (
                    <button className={`${SECONDARY} ms-auto`} onClick={() => void cancel(message.id)} type="button">
                      <X aria-hidden="true" className="me-1 inline h-4 w-4" />{t.cancel}
                    </button>
                  )}
                </div>
                {reason && (
                  <p className="mt-2 flex items-center gap-1 text-xs font-semibold text-amber-800">
                    <CircleAlert aria-hidden="true" className="h-3.5 w-3.5" />{isArabic ? reason.ar : reason.en}
                  </p>
                )}
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{message.body}</p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
