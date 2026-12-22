import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { ClipboardList, Save } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { InlineAlert, LoadingState } from '../../shared/ui/Primitives';
import { systemRoleName } from '../roles/roleNames';
import type { WhatsappDailySummary } from './whatsappTypes';

type Draft = { enabled: boolean; hour: string; userIds: string[] };

const MAX_RECIPIENTS = 20;

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

function draftFrom(summary: WhatsappDailySummary): Draft {
  return {
    enabled: summary.enabled,
    hour: String(summary.hour),
    userIds: summary.recipients.filter((r) => r.selected).map((r) => r.userId),
  };
}

// WA-007: one WhatsApp message a day to the staff the owner picks, with the day before at the club: new members,
// new subscriptions, entries, money collected by payment method, subscriptions ending soon and those that ended.
// Each person sees only their own branches. It has its own save button, apart from the settings form above it.
export function WhatsappDailySummaryCard({ isArabic }: { isArabic: boolean }) {
  const t = isArabic
    ? {
        title: 'الملخص اليومي للنادي',
        help: 'رسالة واتساب واحدة كل يوم بأرقام اليوم السابق لكل فرع: الأعضاء الجدد، الاشتراكات، الدخول، التحصيل حسب طريقة الدفع، والاشتراكات المنتهية والقريبة من الانتهاء. يرى كل موظف فروعه فقط.',
        enabled: 'إرسال الملخص اليومي',
        hour: 'ساعة الإرسال',
        hourHelp: 'بتوقيت الإعدادات أعلاه. يُفضّل بعد نهاية ساعات الهدوء.',
        recipients: 'من يستلمه',
        recipientsHelp: `حتى ${MAX_RECIPIENTS} موظفاً. يصل إلى رقم الموظف المسجّل في حسابه.`,
        none: 'لا يوجد موظفون نشطون بعد.',
        allBranches: 'كل الفروع',
        preview: 'معاينة ملخص أمس',
        stats: (sent: number, waiting: number) => `أُرسل ${sent} خلال 30 يوماً، و${waiting} في الانتظار`,
        save: 'حفظ الملخص اليومي',
        saved: 'حُفظ الملخص اليومي.',
        needRecipient: 'اختر موظفاً واحداً على الأقل قبل التشغيل.',
        tooMany: `يمكن اختيار ${MAX_RECIPIENTS} موظفاً كحد أقصى.`,
        loading: 'جارٍ تحميل الملخص اليومي',
        failed: 'تعذر حفظ الملخص اليومي.',
        loadFailed: 'تعذر تحميل الملخص اليومي.',
        coach: 'ملخص المدرب لأعضائه يحتاج تسجيل المدرب على كل اشتراك، وسيُضاف مع شاشة إضافة العضو الجديدة.',
      }
    : {
        title: 'Daily club summary',
        help: "One WhatsApp message a day with the day before at each branch: new members, subscriptions, entries, money collected by payment method, and subscriptions that ended or end soon. Each person sees only their own branches.",
        enabled: 'Send the daily summary',
        hour: 'Sending hour',
        hourHelp: 'In the time zone set above. Best after quiet hours end.',
        recipients: 'Who receives it',
        recipientsHelp: `Up to ${MAX_RECIPIENTS} staff. It goes to the phone on their account.`,
        none: 'No active staff yet.',
        allBranches: 'All branches',
        preview: "Preview of yesterday's summary",
        stats: (sent: number, waiting: number) => `${sent} sent in 30 days, ${waiting} waiting`,
        save: 'Save daily summary',
        saved: 'Daily summary saved.',
        needRecipient: 'Choose at least one person before turning it on.',
        tooMany: `You can choose at most ${MAX_RECIPIENTS} people.`,
        loading: 'Loading the daily summary',
        failed: 'Could not save the daily summary.',
        loadFailed: 'Could not load the daily summary.',
        coach: "A coach's summary of their own members needs the coach recorded on each subscription; it comes with the new add-member screen.",
      };

  const [summary, setSummary] = useState<WhatsappDailySummary | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiRequest<WhatsappDailySummary>('/whatsapp/daily-summary')
      .then((data) => {
        if (cancelled) return;
        setSummary(data);
        setDraft(draftFrom(data));
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err ?? new Error('load failed'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function toggle(userId: string) {
    setNotice(null);
    setDraft((current) => {
      if (!current) return current;
      const has = current.userIds.includes(userId);
      return { ...current, userIds: has ? current.userIds.filter((id) => id !== userId) : [...current.userIds, userId] };
    });
  }

  async function save() {
    if (!draft) return;
    setError(null);
    setNotice(null);
    if (draft.enabled && draft.userIds.length === 0) {
      setError(t.needRecipient);
      return;
    }
    if (draft.userIds.length > MAX_RECIPIENTS) {
      setError(t.tooMany);
      return;
    }
    setSaving(true);
    try {
      const updated = await apiRequest<WhatsappDailySummary>('/whatsapp/daily-summary', {
        method: 'PUT',
        body: { enabled: draft.enabled, hour: Number(draft.hour), userIds: draft.userIds },
      });
      setSummary(updated);
      setDraft(draftFrom(updated));
      setNotice(t.saved);
    } catch (err) {
      setError(messageFor(err, t.failed));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingState label={t.loading} />;

  return (
    <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="whatsapp-daily-summary">
      <div className="flex items-start gap-3">
        <span className="app-icon-tile grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700"><ClipboardList aria-hidden="true" className="h-5 w-5" /></span>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-slate-900">{t.title}</h2>
          <p className="mt-1 text-xs text-slate-500">{t.help}</p>
        </div>
      </div>

      {loadError !== null && <InlineAlert message={messageFor(loadError, t.loadFailed)} />}
      {error && <InlineAlert message={error} />}

      {summary && draft && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            <label className="flex items-center gap-3 text-sm font-semibold text-slate-800">
              <input
                checked={draft.enabled}
                data-testid="whatsapp-daily-summary-enabled"
                onChange={(event) => {
                  setNotice(null);
                  setDraft({ ...draft, enabled: event.target.checked });
                }}
                type="checkbox"
              />
              {t.enabled}
            </label>
            <label className="block space-y-2 text-sm font-semibold text-slate-700">
              <span>{t.hour}</span>
              <select
                className="form-control"
                data-testid="whatsapp-daily-summary-hour"
                onChange={(event) => setDraft({ ...draft, hour: event.target.value })}
                value={draft.hour}
              >
                {Array.from({ length: 24 }, (_, hour) => (
                  <option key={hour} value={String(hour)}>{`${String(hour).padStart(2, '0')}:00`}</option>
                ))}
              </select>
              <span className="block text-xs font-normal text-slate-500">{t.hourHelp} ({summary.timezone})</span>
            </label>

            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-slate-700">{t.recipients}</legend>
              <p className="text-xs text-slate-500">{t.recipientsHelp}</p>
              {summary.recipients.length === 0 && <p className="text-sm text-slate-500">{t.none}</p>}
              <ul className="max-h-72 space-y-2 overflow-y-auto">
                {summary.recipients.map((person) => (
                  <li key={person.userId}>
                    <label className="flex items-start gap-3 rounded-2xl border border-slate-200 p-3 text-sm">
                      <input
                        checked={draft.userIds.includes(person.userId)}
                        data-testid={`whatsapp-daily-summary-recipient-${person.userId}`}
                        onChange={() => toggle(person.userId)}
                        type="checkbox"
                      />
                      <span className="min-w-0">
                        <span className="block font-bold text-slate-900">{person.fullName} <span className="font-normal text-slate-500" dir="ltr">…{person.phoneEnding}</span></span>
                        <span className="block text-xs text-slate-500">
                          {person.roles.map((role) => systemRoleName(role, isArabic)).join('، ')}
                          {' · '}
                          {person.allBranches ? t.allBranches : person.branchNames.join('، ')}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-800">{t.preview}</h3>
            <pre className="whitespace-pre-wrap rounded-2xl bg-slate-50 p-4 text-sm leading-6 text-slate-800" data-testid="whatsapp-daily-summary-preview" dir="auto">{summary.preview}</pre>
            <p className="text-xs text-slate-500">{t.stats(summary.sentLast30Days, summary.waiting)}</p>
            <p className="text-xs text-slate-500">{t.coach}</p>
          </div>
        </div>
      )}

      {notice && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800" role="status">{notice}</p>}
      {summary && (
        <button className="primary-button disabled:opacity-50" data-testid="whatsapp-daily-summary-save" disabled={saving} onClick={() => void save()} type="button">
          {saving ? <LoaderCircle aria-hidden="true" className="me-1 inline h-4 w-4 animate-spin" /> : <Save aria-hidden="true" className="me-1 inline h-4 w-4" />}
          {t.save}
        </button>
      )}
    </section>
  );
}
