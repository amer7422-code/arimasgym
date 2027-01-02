import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import AppIcon from "../../shared/ui/AppIcon";
import { Button } from "../../shared/ui/Controls";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { Stepper } from "../../shared/ui/Stepper";
import { notify } from "../../shared/ui/Toast";
import { INBOX_HASH } from "./inboxLinks";
import { inboxError, type InboxSettings } from "./inboxShared";

// WA-010: the inbox on or off, for how long its messages are kept, and when the bell rings. It has its own save button, apart
// from the settings form above it.

type Draft = { enabled: boolean; retentionDays: string; replyMinutes: string };
const LIMITS = {
  retentionDays: { min: 7, max: 365 },
  replyMinutes: { min: 5, max: 1440 },
} as const;
const draftFrom = (one: InboxSettings): Draft => ({
  enabled: one.enabled,
  retentionDays: String(one.retentionDays),
  replyMinutes: String(one.replyMinutes),
});

export function WhatsappInboxCard({ isArabic }: { isArabic: boolean }) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [settings, setSettings] = useState<InboxSettings | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<InboxSettings>("/whatsapp/inbox/settings")
      .then((answer) => {
        if (!active) return;
        setSettings(answer);
        setDraft(draftFrom(answer));
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            inboxError(
              reason,
              isArabic,
              isArabic
                ? "تعذر تحميل إعدادات الصندوق."
                : "Could not load the inbox settings.",
            ),
          );
      });
    return () => {
      active = false;
    };
    // Loaded once when the page opens.
  }, []);

  const wrong = (key: keyof typeof LIMITS): string | undefined => {
    const value = Number(draft?.[key]);
    const { min, max } = LIMITS[key];
    return Number.isInteger(value) && value >= min && value <= max
      ? undefined
      : p(
          `اكتب عدداً من ${min} إلى ${max}.`,
          `Write a number from ${min} to ${max}.`,
        );
  };

  async function save() {
    if (!draft || saving || wrong("retentionDays") || wrong("replyMinutes"))
      return;
    setSaving(true);
    setError(null);
    try {
      const answer = await apiRequest<InboxSettings>(
        "/whatsapp/inbox/settings",
        {
          method: "PUT",
          body: {
            enabled: draft.enabled,
            retentionDays: Number(draft.retentionDays),
            replyMinutes: Number(draft.replyMinutes),
          },
        },
      );
      setSettings(answer);
      setDraft(draftFrom(answer));
      notify(p("حُفظت إعدادات الصندوق.", "Inbox settings saved."), {
        tone: "success",
      });
    } catch (reason) {
      setError(
        inboxError(
          reason,
          isArabic,
          p("تعذر حفظ إعدادات الصندوق.", "Could not save the inbox settings."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const number = (key: keyof typeof LIMITS, label: string, help: string) =>
    draft && (
      <label className="grid content-start gap-1.5 text-sm font-semibold">
        {label}
        <Stepper>
          <input
            aria-invalid={wrong(key) ? true : undefined}
            className="form-control"
            inputMode="numeric"
            max={LIMITS[key].max}
            min={LIMITS[key].min}
            name={key}
            onChange={(event) =>
              setDraft({ ...draft, [key]: event.target.value })
            }
            type="number"
            value={draft[key]}
          />
        </Stepper>
        {wrong(key) ? (
          <span className="text-xs font-medium text-danger" role="alert">
            {wrong(key)}
          </span>
        ) : (
          <span className="text-xs font-normal text-slate-500">{help}</span>
        )}
      </label>
    );

  return (
    <section
      className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
      data-testid="whatsapp-inbox-settings"
    >
      <div className="flex items-start gap-3">
        <AppIcon
          className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl"
          iconClassName="h-5 w-5"
          name="whatsappInbox"
          variant="tile"
        />
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-slate-900">
            {p("صندوق الرسائل الواردة", "The inbox")}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {p(
              "يقرأ الفريق ما يكتبه الأعضاء والعملاء المحتملون ويرد من التطبيق. تُحفظ النصوص فقط، أما الصور والملفات فيظهر نوعها وتبقى على هاتف النادي.",
              "The team reads what members and leads write, and answers from the app. Only texts are kept; of a picture or a file only its kind shows, and it stays on the club's phone.",
            )}
          </p>
        </div>
      </div>
      {error && <InlineAlert message={error} />}
      {!draft && !error && (
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
      )}
      {draft && settings && (
        <>
          <SettingToggleRow
            checked={draft.enabled}
            description={p(
              "عند الإيقاف لا تُحفظ الرسائل الجديدة، وما حُفظ قبله يبقى حتى تنتهي مدته.",
              "While it is off new messages are not kept. What was kept before stays until its time is over.",
            )}
            isArabic={isArabic}
            label={p("تشغيل الصندوق", "Keep an inbox")}
            onChange={(enabled) => setDraft({ ...draft, enabled })}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            {number(
              "retentionDays",
              p("مدة حفظ الرسائل بالأيام", "Days to keep messages"),
              p(
                "يُحذف ما هو أقدم منها كل ساعة.",
                "Older ones are deleted every hour.",
              ),
            )}
            {number(
              "replyMinutes",
              p(
                "التنبيه بعد كم دقيقة بلا رد",
                "Ring after minutes without an answer",
              ),
              p(
                "يصل التنبيه لمن يرى صندوق الرسائل في الفرع.",
                "The alert goes to whoever reads the inbox at the branch.",
              ),
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button loading={saving} onClick={() => void save()}>
              {p("حفظ إعدادات الصندوق", "Save the inbox settings")}
            </Button>
            <a className="secondary-button" href={INBOX_HASH}>
              {p("فتح الصندوق", "Open the inbox")}
            </a>
          </div>
        </>
      )}
    </section>
  );
}
