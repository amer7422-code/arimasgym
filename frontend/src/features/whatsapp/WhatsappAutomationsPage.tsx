import { Stepper } from '../../shared/ui/Stepper';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useCallback, useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Zap } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { formatDate } from '../../shared/formatters';
import { InlineAlert, LoadingState, PageHeader } from '../../shared/ui/Primitives';
import type { WhatsappAutomation, WhatsappTemplate } from './whatsappTypes';

type Props = { isArabic: boolean };
type Draft = { templateId: string; delayMinutes: string; attachMemberCode: boolean };

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

// WA-004: automatic messages on club events. Each starts off; turning one on sends only for events from then on.
// WA-005: scheduled messages (before and after a subscription ends, absence, birthday), prepared once a day at the
// hour in WhatsApp settings. A registered member's number counts as consenting; a stop word still withdraws it.
function AutomationsList({ isArabic, embedded = false }: Props & { embedded?: boolean }) {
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
      ? 'رسائل واتساب تخرج وحدها للأعضاء. تبدأ كلها مطفأة. كل عضو مسجّل في النادي يُعدّ موافقاً، ومن يرسل كلمة إيقاف لا تصله الرسائل بعدها. أيام التذكير وساعة الإرسال في بطاقة توقيت الرسائل التلقائية بإعدادات واتساب.'
      : 'WhatsApp messages that go to members by themselves. All start off. Every registered member counts as consenting, and anyone who sends a stop word gets no more. Reminder days and the sending hour are in WhatsApp settings.',
    triggers: {
      MEMBER_CREATED: isArabic ? 'ترحيب العضو الجديد' : 'Welcome a new member',
      SUBSCRIPTION_SOLD: isArabic ? 'تأكيد الاشتراك ودفع التجديد' : 'Confirm a subscription or renewal payment',
      SUBSCRIPTION_EXPIRING: isArabic ? 'تذكير قبل انتهاء الاشتراك' : 'Reminder before a subscription ends',
      SUBSCRIPTION_EXPIRED: isArabic ? 'إشعار انتهاء الاشتراك' : 'Subscription has ended',
      MEMBER_WIN_BACK: isArabic ? 'دعوة للعودة بعد الانتهاء' : 'Come-back invitation after it ends',
      MEMBER_INACTIVE: isArabic ? 'تنبيه الغياب عن النادي' : 'Absence from the club',
      MEMBER_BIRTHDAY: isArabic ? 'تهنئة عيد الميلاد' : 'Birthday greeting',
      BOOKING_CONFIRMED: isArabic ? 'تأكيد حجز خدمة' : 'Service booking confirmed',
      BOOKING_REMINDER: isArabic ? 'تذكير بموعد الخدمة غداً' : "Reminder of tomorrow's service booking",
      SUBSCRIPTION_TRANSFERRED_OUT: isArabic ? 'تحويل الاشتراك: لصاحب الاشتراك' : 'Subscription transfer: to the member who gave it',
      SUBSCRIPTION_TRANSFERRED_IN: isArabic ? 'تحويل الاشتراك: للعضو المستلم' : 'Subscription transfer: to the member who got it',
      SUBSCRIPTION_CHANGED: isArabic ? 'تغيير الباقة' : 'Package change',
      SUBSCRIPTION_CANCELLED: isArabic ? 'إلغاء الاشتراك' : 'Subscription cancelled',
      INSTALMENT_DUE_SOON: isArabic ? 'تذكير بقسط قادم' : 'Upcoming instalment reminder',
      INSTALMENT_OVERDUE: isArabic ? 'قسط متأخر' : 'Overdue instalment',
      INVITE_CREATED: isArabic ? 'دعوة: تذكرة الضيف' : 'Invitation: guest pass',
      INVITE_VISITED: isArabic ? 'دعوة: زيارة ضيفك' : 'Invitation: your guest visited',
      INVITE_RATING: isArabic ? 'دعوة: تقييم الزيارة' : 'Invitation: visit rating',
    } as Record<string, string>,
    when: {
      MEMBER_CREATED: isArabic ? 'عند تسجيل عضو جديد.' : 'When a new member is registered.',
      SUBSCRIPTION_SOLD: isArabic ? 'عند بيع اشتراك أو دفع تجديد.' : 'When a subscription is sold or a renewal is paid.',
      SUBSCRIPTION_EXPIRING: isArabic ? 'قبل نهاية الاشتراك بالأيام المحددة في الإعدادات، إن لم يجدد العضو بعد.' : 'The set number of days before a subscription ends, unless the member already renewed.',
      SUBSCRIPTION_EXPIRED: isArabic ? 'في اليوم التالي لنهاية الاشتراك، إن لم يجدد العضو.' : 'The day after a subscription ends, unless the member renewed.',
      MEMBER_WIN_BACK: isArabic ? 'بعد الانتهاء بالأيام المحددة في الإعدادات، إن لم يجدد العضو. تُعدّ رسالة تسويقية.' : 'The set number of days after it ended, unless the member renewed. Counts as marketing.',
      MEMBER_INACTIVE: isArabic ? 'لعضو اشتراكه سارٍ ولم يحضر منذ الأيام المحددة في الإعدادات، مرة لكل غياب.' : 'To a member with a running subscription who has not visited for the set days, once per absence.',
      MEMBER_BIRTHDAY: isArabic ? 'في يوم ميلاد العضو، إن كان تاريخ ميلاده مسجلاً.' : "On the member's birthday, when it is recorded.",
      BOOKING_CONFIRMED: isArabic ? 'عند تأكيد حجز خدمة لعضو، من الاستقبال أو بعد تأكيد حجز من التطبيق.' : 'When a service booking for a member is confirmed, at reception or after an app booking is confirmed.',
      BOOKING_REMINDER: isArabic ? 'في ساعة الإرسال، لكل عضو له حجز مؤكد في اليوم التالي.' : 'At the sending hour, to each member with a confirmed booking the next day.',
      SUBSCRIPTION_TRANSFERRED_OUT: isArabic ? 'عند تحويل اشتراك إلى عضو آخر، للعضو الذي حوّل اشتراكه.' : 'When a subscription is transferred, to the member who gave it.',
      SUBSCRIPTION_TRANSFERRED_IN: isArabic ? 'عند تحويل اشتراك إلى عضو آخر، للعضو الذي استلمه، مع باقته وتواريخه.' : 'When a subscription is transferred, to the member who got it, with its package and dates.',
      SUBSCRIPTION_CHANGED: isArabic ? 'عند ترقية الاشتراك أو تخفيضه إلى باقة أخرى، مع الباقة الجديدة وتواريخها.' : 'When a subscription is upgraded or downgraded to another package, with the new package and its dates.',
      SUBSCRIPTION_CANCELLED: isArabic ? 'عند إلغاء اشتراك العضو من ملفه، مع اسم الباقة.' : 'When a member\'s subscription is cancelled from the profile, with the package name.',
      INSTALMENT_DUE_SOON: isArabic ? 'قبل استحقاق القسط بأيام التذكير في إعدادات الاشتراكات، ما دام غير مدفوع، مع المبلغ والتاريخ.' : 'The reminder days of the subscription settings before an unpaid instalment falls due, with its amount and date.',
      INSTALMENT_OVERDUE: isArabic ? 'في اليوم التالي لاستحقاق قسط لم يُدفع، مع المبلغ المتبقي والتاريخ.' : 'The day after an instalment fell due unpaid, with what is left of it and its date.',
      INVITE_CREATED: isArabic ? 'عند حفظ دعوة لها تذكرة، للضيف الذي وافق على الرسائل في نافذة الدعوة، مع صورة التذكرة ورمزها.' : 'When an invitation with a pass is saved, to a guest who agreed in the invite window, with the pass picture and code.',
      INVITE_VISITED: isArabic ? 'عند دخول الضيف بتذكرته، للعضو الذي دعاه.' : 'When the guest comes in with the pass, to the member who invited them.',
      INVITE_RATING: isArabic ? 'بعد زيارة الضيف (ساعتان إن لم تغيّر التأخير)، للضيف الذي وافق على الرسائل، مع رابط صفحة التقييم.' : 'After the guest visits (two hours unless you change the delay), to a guest who agreed, with the rating page link.',
    } as Record<string, string>,
    sent: isArabic ? 'أُرسلت خلال 30 يوماً' : 'Sent in 30 days',
    waiting: isArabic ? 'تنتظر الإرسال' : 'Waiting',
    template: isArabic ? 'القالب' : 'Template',
    choose: isArabic ? 'اختر قالباً' : 'Choose a template',
    delay: isArabic ? 'الانتظار قبل الإرسال (دقائق)' : 'Wait before sending (minutes)',
    delayHelp: isArabic ? 'تنتظر الرسالة هذه المدة بعد الحدث.' : 'The message waits this long after the event.',
    memberCode: isArabic ? 'أرسل صورة باركود العضو مع الرسالة' : "Send the member's barcode image with the message",
    memberCodeHelp: isArabic
      ? 'تخرج الرسالة صورة فيها رمز QR وباركود لرقم العضوية الذي يُعطى للعضو تلقائياً عند تسجيله، والنص تحتها. يمسحها جهاز الاستقبال عند الدخول. اضغط حفظ بعد التغيير.'
      : 'The message goes out as an image with a QR code and a barcode of the membership number the member gets automatically when registered, with the text under it. Reception scans it at the door. Press save after changing it.',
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
      setDrafts(Object.fromEntries(automations.map((item) => [item.trigger, { templateId: item.templateId ?? '', delayMinutes: String(item.delayMinutes), attachMemberCode: item.attachMemberCode ?? false }])));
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
        body: {
          enabled,
          templateId: draft.templateId || null,
          delayMinutes: Number(draft.delayMinutes),
          ...(item.supportsMemberCode ? { attachMemberCode: draft.attachMemberCode } : {}),
        },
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
    <div className="space-y-6" data-testid={embedded ? 'whatsapp-automations-section' : undefined}>
      {embedded ? (
        <header className="flex items-start gap-3">
          <span className="app-icon-tile grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700"><Zap aria-hidden="true" className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-slate-900">{t.title}</h2>
            <p className="mt-1 text-sm text-slate-500">{t.description}</p>
          </div>
        </header>
      ) : (
        <PageHeader icon="whatsappSettings" eyebrow={t.eyebrow} title={t.title} description={t.description} />
      )}
      {error && <InlineAlert message={error} />}
      <ul className={embedded ? 'grid gap-4 lg:grid-cols-2' : 'space-y-4'}>
        {(items ?? []).map((item) => {
          const draft = drafts[item.trigger] ?? { templateId: '', delayMinutes: '10', attachMemberCode: false };
          const options = templates.filter((template) => template.category === item.category && !template.archivedAt);
          return (
            <li className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="whatsapp-automation" key={item.trigger}>
              <div className="flex flex-wrap items-center gap-3">
                <Zap aria-hidden="true" className="h-5 w-5 text-emerald-700" />
                <h2 className="text-lg font-extrabold text-slate-900">{t.triggers[item.trigger] ?? item.trigger}</h2>
                <StatusBadge tone={item.enabled ? 'success' : 'neutral'}>
                  {item.enabled ? t.on : t.off}
                </StatusBadge>
                {item.enabled && item.enabledAt && (
                  <span className="text-xs text-slate-500">{t.since} {formatDate(item.enabledAt, locale, { dateStyle: 'medium', timeStyle: 'short' })}</span>
                )}
              </div>
              <p className="text-sm text-slate-600">{t.when[item.trigger] ?? ''}</p>
              <p className="text-xs text-slate-500" data-testid="whatsapp-automation-stats">
                {t.sent}: <span dir="ltr">{item.sentLast30Days}</span> · {t.waiting}: <span dir="ltr">{item.waiting}</span>
              </p>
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
                {item.kind === 'EVENT' && <label className="block space-y-2 text-sm font-semibold text-slate-700">
                  <span>{t.delay}</span>
                  <Stepper>
                    <input
                      className="form-control"
                      dir="ltr"
                      max={1440}
                      min={0}
                      onChange={(e) => setDrafts({ ...drafts, [item.trigger]: { ...draft, delayMinutes: e.target.value } })}
                      type="number"
                      value={draft.delayMinutes}
                    />
                  </Stepper>
                  <span className="block text-xs font-normal text-slate-500">{t.delayHelp}</span>
                </label>}
              </div>
              {item.supportsMemberCode && (
                <label className="flex items-start gap-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700" data-testid="whatsapp-member-code">
                  <input
                    checked={draft.attachMemberCode}
                    className="mt-1 h-4 w-4"
                    name="attachMemberCode"
                    onChange={(e) => setDrafts({ ...drafts, [item.trigger]: { ...draft, attachMemberCode: e.target.checked } })}
                    role="switch"
                    type="checkbox"
                  />
                  <span>
                    {t.memberCode}
                    <span className="mt-1 block text-xs font-normal text-slate-500">{t.memberCodeHelp}</span>
                  </span>
                </label>
              )}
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

// The automatic messages as their own screen, kept for existing links.
export default function WhatsappAutomationsPage({ isArabic }: Props) {
  return <AutomationsList isArabic={isArabic} />;
}

// The same list shown as a section inside WhatsApp settings.
export function WhatsappAutomationsSection({ isArabic }: Props) {
  return <AutomationsList embedded isArabic={isArabic} />;
}
