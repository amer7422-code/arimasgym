import { Stepper } from "../../shared/ui/Stepper";
import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { ApiError, apiRequest } from "../../api/client";
import { AppIcon } from "../../shared/ui/AppIcon";
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { AlertCircle, CheckCircle2, Save } from "../../shared/ui/solidGlyphs";
import {
  KIND_LABELS,
  type KnownReceiveKind,
} from "../administration/StaffNotificationExceptions";

// SET-NOTIFY-05: Settings → Messages and notices → Notification centre (role.manage, organization-wide). On top of the
// Roles switches (who receives each kind) and each employee's exceptions: a kind turned off here reaches nobody, and
// two limits that were fixed in code are the club's to set. Everything starts as the bell behaved before.
//
// Linked to the rest of the app: Roles decides who receives each kind, and the expiring-subscription window lives in
// the subscription settings, so both are one tap away.

export type NotificationSettingsLink = "roles" | "subscriptionSettings";

export type NotificationSettings = {
  kinds: { kind: string; enabled: boolean }[];
  endedLookbackDays: number;
  whatsappFailedHours: number;
};

type Props = {
  isArabic: boolean;
  onOpen?: (link: NotificationSettingsLink) => void;
  canOpenRoles?: boolean;
  canOpenSubscriptionSettings?: boolean;
};
type Draft = {
  enabled: Record<string, boolean>;
  order: string[];
  endedLookbackDays: string;
  whatsappFailedHours: string;
};

const ENDED_RANGE = { min: 1, max: 30 };
const WHATSAPP_RANGE = { min: 1, max: 168 };

function toDraft(s: NotificationSettings): Draft {
  return {
    enabled: Object.fromEntries(s.kinds.map((k) => [k.kind, k.enabled])),
    order: s.kinds.map((k) => k.kind),
    endedLookbackDays: String(s.endedLookbackDays),
    whatsappFailedHours: String(s.whatsappFailedHours),
  };
}

function whole(
  value: string,
  range: { min: number; max: number },
): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const n = Number(value);
  return n >= range.min && n <= range.max ? n : null;
}

const errorText = (reason: unknown, fallback: string) =>
  reason instanceof ApiError || reason instanceof Error
    ? reason.message
    : fallback;

export default function NotificationSettingsPanel({
  isArabic,
  onOpen,
  canOpenRoles = false,
  canOpenSubscriptionSettings = false,
}: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<NotificationSettings>("/notifications/settings")
      .then((loaded) => {
        if (active) setDraft(toDraft(loaded));
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            errorText(
              reason,
              pick(
                "تعذر تحميل إعدادات مركز التنبيهات.",
                "Could not load the notification centre settings.",
              ),
            ),
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const label = (kind: string) => {
    const known = KIND_LABELS[kind as KnownReceiveKind];
    return known ? pick(known.ar, known.en) : kind;
  };

  function toggle(kind: string, on: boolean) {
    setDraft((d) => (d ? { ...d, enabled: { ...d.enabled, [kind]: on } } : d));
    setSaved(false);
  }

  function setNumber(
    key: "endedLookbackDays" | "whatsappFailedHours",
    value: string,
  ) {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
    setSaved(false);
  }

  async function save() {
    if (!draft) return;
    const ended = whole(draft.endedLookbackDays, ENDED_RANGE);
    const hours = whole(draft.whatsappFailedHours, WHATSAPP_RANGE);
    if (ended === null || hours === null) {
      setError(
        pick(
          "اكتب الأيام من 1 إلى 30، والساعات من 1 إلى 168.",
          "Enter days from 1 to 30 and hours from 1 to 168.",
        ),
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body = {
        disabledKinds: draft.order.filter((kind) => !draft.enabled[kind]),
        endedLookbackDays: ended,
        whatsappFailedHours: hours,
      };
      setDraft(
        toDraft(
          await apiRequest<NotificationSettings>("/notifications/settings", {
            method: "PUT",
            body,
          }),
        ),
      );
      setSaved(true);
    } catch (reason) {
      setError(
        errorText(
          reason,
          pick(
            "تعذر حفظ إعدادات مركز التنبيهات.",
            "Could not save the notification centre settings.",
          ),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="notification-settings"
      className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon
          className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl"
          iconClassName="h-5 w-5"
          name="notifications"
          variant="badge"
        />
        <div>
          <h2 className="text-lg font-black" id="notification-settings">
            {pick("مركز التنبيهات", "Notification centre")}
          </h2>
          <p className="text-sm text-slate-500">
            {pick(
              "ما يوقف هنا لا يصل إلى أحد، مهما كان دوره أو استثناؤه. من يستلم كل نوع تحدده الأدوار.",
              "What is off here reaches nobody, whatever their role or exception. Roles decide who receives each kind.",
            )}
          </p>
        </div>
      </header>

      {loading && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          {pick("جارٍ التحميل…", "Loading…")}
        </p>
      )}
      {error && (
        <p
          className="flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800"
          role="alert"
        >
          <AlertCircle className="h-4 w-4" />
          {error}
        </p>
      )}

      {draft && (
        <div className="space-y-5">
          <fieldset disabled={saving}>
            <legend className="text-sm font-bold text-slate-500">
              {pick(
                "أنواع التنبيهات للنادي كله",
                "Alert kinds for the whole club",
              )}
            </legend>
            {draft.order.map((kind) => (
              <SettingToggleRow
                checked={draft.enabled[kind] ?? true}
                isArabic={isArabic}
                key={kind}
                label={label(kind)}
                onChange={(on) => toggle(kind, on)}
              />
            ))}
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="block font-bold">
                {pick(
                  "بقاء الاشتراكات المنتهية في التنبيهات (أيام)",
                  "Ended subscriptions stay in the bell (days)",
                )}
              </span>
              <span className="mb-1 block text-xs text-slate-500">
                {pick(
                  "من 1 إلى 30 يوماً بعد الانتهاء.",
                  "From 1 to 30 days after they end.",
                )}
              </span>
              <Stepper>
                <input
                  className="form-control w-full tabular-nums"
                  inputMode="numeric"
                  max={ENDED_RANGE.max}
                  min={ENDED_RANGE.min}
                  name="endedLookbackDays"
                  onChange={(e) => setNumber("endedLookbackDays", e.target.value)}
                  type="number"
                  value={draft.endedLookbackDays}
                />
              </Stepper>
            </label>
            <label className="block text-sm">
              <span className="block font-bold">
                {pick(
                  "رسائل واتساب الفاشلة خلال آخر (ساعات)",
                  "Failed WhatsApp messages in the last (hours)",
                )}
              </span>
              <span className="mb-1 block text-xs text-slate-500">
                {pick("من ساعة إلى 168 ساعة.", "From 1 to 168 hours.")}
              </span>
              <Stepper>
                <input
                  className="form-control w-full tabular-nums"
                  inputMode="numeric"
                  max={WHATSAPP_RANGE.max}
                  min={WHATSAPP_RANGE.min}
                  name="whatsappFailedHours"
                  onChange={(e) =>
                    setNumber("whatsappFailedHours", e.target.value)
                  }
                  type="number"
                  value={draft.whatsappFailedHours}
                />
              </Stepper>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              className="primary-button"
              disabled={saving}
              onClick={() => void save()}
              type="button"
            >
              {saving ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {pick("حفظ", "Save")}
            </button>
            {saved && (
              <span
                className="flex items-center gap-1 text-sm text-emerald-700"
                role="status"
              >
                <CheckCircle2 className="h-4 w-4" />
                {pick(
                  "حُفظت إعدادات مركز التنبيهات.",
                  "Notification centre settings saved.",
                )}
              </span>
            )}
          </div>
        </div>
      )}

      {onOpen && (canOpenRoles || canOpenSubscriptionSettings) && (
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          {canOpenRoles && (
            <button
              className="secondary-button"
              onClick={() => onOpen("roles")}
              type="button"
            >
              <AppIcon
                className="grid h-5 w-5 place-items-center"
                iconClassName="h-4 w-4"
                name="roles"
              />
              {pick(
                "من يستلم كل نوع (الأدوار)",
                "Who receives each kind (roles)",
              )}
            </button>
          )}
          {canOpenSubscriptionSettings && (
            <button
              className="secondary-button"
              onClick={() => onOpen("subscriptionSettings")}
              type="button"
            >
              <AppIcon
                className="grid h-5 w-5 place-items-center"
                iconClassName="h-4 w-4"
                name="subscriptionSettings"
              />
              {pick(
                "مدة التنبيه قبل انتهاء الاشتراك",
                "Warning period before a subscription ends",
              )}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
