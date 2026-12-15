import { useCallback, useEffect, useState } from 'react';
import { LoaderCircle, Zap } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { formatDate } from '../../shared/formatters';
import { InlineAlert, LoadingState, PageHeader } from '../../shared/ui/Primitives';
import type { WhatsappAutomation, WhatsappTemplate } from './whatsappTypes';

type Props = { isArabic: boolean };
type Draft = { templateId: string; delayMinutes: string };

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

// WA-004: automatic messages on events. Each starts off; turning one on sends only for events from then on, and
// each message waits its delay so staff can record the member's consent first.
export default function WhatsappAutomationsPage({ isArabic }: Props) {
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [items, setItems] = useState<WhatsappAutomation[] | null>(null);
  const [templates, setTemplates] = useState<WhatsappTemplate[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const t = {
    eyebrow: isArabic ? 'التسويق' : 'Marketing',
    title: isArabic ? 'الرسائل التلقائية' : 'Automatic messages',
    description: isArabic
      ? 'رسالة واتساب تخرج وحدها عند حدث في النادي. تبدأ كلها مطفأة، ولا تُرسل إلا لأحداث ما بعد التفعيل، ولا تخرج إلا لرقم سجّل موافقته على الرسائل الخدمية.'
      : 'A WhatsApp message that goes out by itself when something happens. All start off, send only for events after you turn them on, and only to numbers with service consent.',
    triggers: {
      MEMBER_CREATED: isArabic ? 'ترحيب العضو الجديد' : 'Welcome a new member',
      SUBSCRIPTION_SOLD: isArabic ? 'تأكيد الاشتراك والتجديد' : 'Confirm a subscription or renewal',
    } as Record<string, string>,
    template: isArabic ? 'القالب' : 'Template',
    choose: isArabic ? 'اختر قالباً' : 'Choose a template',
    delay: isArabic ? 'الانتظار قبل الإرسال (دقائق)' : 'Wait before sending (minutes)',
    delayHelp: isArabic ? 'يمنح الموظف وقتاً لتسجيل موافقة العضو.' : 'Gives staff time to record the member’s consent.',
    on: isArabic ? 'مفعّلة' : 'On',
    off: isArabic ? 'مطفأة' : 'Off',
    since: isArabic ? 'منذ' : 'since',
    turnOn: isArabic ? 'تفعيل' : 'Turn on',
    turnOff: isArabic ? 'إيقاف' : 'Turn off',
    save: isArabic ? 'حفظ' : 'Save',
    archived: isArabic ? 'القالب المختار مؤرشف، فلن تخرج الرسالة حتى تختار غيره.' : 'The chosen template is archived, so nothing sends until you choose another.',
    noTemplates: isArabic ? 'لا يوجد قالب من هذا النوع بعد. أنشئه من مكتبة القوالب.' : 'No template of this kind yet. Create one in the template library.',
    loading: isArabic ? 'جارٍ التحميل' : 'Loading',
    failed: isArabic ? 'تعذر تنفيذ الطلب.' : 'The request failed.',
  };

  const load = useCallback(async () => {
    try {
      const [automations, library] = await Promise.all([
        apiRequest<WhatsappAutomation[]>('/whatsapp/automations'),
        apiRequest<{ items: WhatsappTemplate[] }>('/whatsapp/templates'),
      ]);
      setItems(automations);
      setTemplates(library.items);
      setDrafts(Object.fromEntries(automations.map((item) => [item.trigger, { templateId: item.templateId ?? '', delayMinutes: String(item.delayMinutes) }])));
      setError(null);
    } catch (err) {
      setError(messageFor(err, t.failed));
    } finally {
      setLoading(false);
    }
  }, [t.failed]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(item: WhatsappAutomation, enabled: boolean) {
    const draft = drafts[item.trigger];
    if (!draft) return;
    setBusy(item.trigger);
    setError(null);
    try {
      const updated = await apiRequest<WhatsappAutomation>(`/whatsapp/automations/${item.trigger}`, {
        method: 'PUT',
        body: { enabled, templateId: draft.templateId || null, delayMinutes: Number(draft.delayMinutes) },
      });
      setItems((current) => current?.map((row) => (row.trigger === updated.trigger ? updated : row)) ?? null);
    } catch (err) {
      setError(messageFor(err, t.failed));
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <LoadingState label={t.loading} />;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t.eyebrow} title={t.title} description={t.description} />
      {error && <InlineAlert message={error} />}
      <ul className="space-y-4">
        {(items ?? []).map((item) => {
          const draft = drafts[item.trigger] ?? { templateId: '', delayMinutes: '10' };
          const options = templates.filter((template) => template.category === item.category && !template.archivedAt);
          return (
            <li className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="whatsapp-automation" key={item.trigger}>
              <div className="flex flex-wrap items-center gap-3">
                <Zap aria-hidden="true" className="h-5 w-5 text-emerald-700" />
                <h2 className="text-lg font-extrabold text-slate-900">{t.triggers[item.trigger] ?? item.trigger}</h2>
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${item.enabled ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                  {item.enabled ? t.on : t.off}
                </span>
                {item.enabled && item.enabledAt && (
                  <span className="text-xs text-slate-500">{t.since} {formatDate(item.enabledAt, locale, { dateStyle: 'medium', timeStyle: 'short' })}</span>
                )}
              </div>
              {item.templateArchived && <InlineAlert message={t.archived} />}
              <div className="grid gap-4 md:grid-cols-2">
                <label className="block space-y-2 text-sm font-semibold text-slate-700">
                  <span>{t.template}</span>
                  <select
                    className="form-control"
                    onChange={(e) => setDrafts({ ...drafts, [item.trigger]: { ...draft, templateId: e.target.value } })}
                    value={draft.templateId}
                  >
                    <option value="">{t.choose}</option>
                    {options.map((template) => (
                      <option key={template.id} value={template.id}>{template.name}</option>
                    ))}
                  </select>
                  {options.length === 0 && <span className="block text-xs font-normal text-slate-500">{t.noTemplates}</span>}
                </label>
                <label className="block space-y-2 text-sm font-semibold text-slate-700">
                  <span>{t.delay}</span>
                  <input
                    className="form-control"
                    dir="ltr"
                    max={1440}
                    min={0}
                    onChange={(e) => setDrafts({ ...drafts, [item.trigger]: { ...draft, delayMinutes: e.target.value } })}
                    type="number"
                    value={draft.delayMinutes}
                  />
                  <span className="block text-xs font-normal text-slate-500">{t.delayHelp}</span>
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="primary-button disabled:opacity-50" disabled={busy !== null || (!item.enabled && draft.templateId === '')} onClick={() => void save(item, !item.enabled)} type="button">
                  {busy === item.trigger && <LoaderCircle aria-hidden="true" className="me-1 inline h-4 w-4 animate-spin" />}
                  {item.enabled ? t.turnOff : t.turnOn}
                </button>
                <button className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50" disabled={busy !== null} onClick={() => void save(item, item.enabled)} type="button">
                  {t.save}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
