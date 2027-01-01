import { useEffect, useMemo, useState, type FormEvent } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  fieldRequired,
  fieldShown,
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import {
  Button,
  SelectField,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import { InlineAlert } from "../../shared/ui/Primitives";
import { ContactChannelMark } from "../../shared/ui/Shapes";
import { MessageCircle, PhoneCall } from "../../shared/ui/solidGlyphs";
import { notify } from "../../shared/ui/Toast";
import { whatsappLink } from "../dashboard/inviteFriend";
import {
  CHANNELS,
  CHANNEL_KEYS,
  RESULTS,
  SITUATIONS,
  fillText,
  followUpError,
  say,
  shownResults,
  textValues,
  type Channel,
  type ContactResult,
  type Situation,
  type Template,
  type Templates,
} from "./followUpShared";

// FOLLOW-UP-01: one form records every contact, with a lead or with a member. It opens the phone or WhatsApp with a ready
// text in it, and keeps what came of it. The system sends nothing: the staff member presses send in their own WhatsApp.

export type Contact = {
  channel?: Channel;
  result?: ContactResult;
  note?: string;
  /** A moment with its zone, as the server takes it. */
  next?: string;
};
type Props = {
  isArabic: boolean;
  person: string;
  phone: string | null;
  /** What was planned: its channel, and the ready text of its step. */
  planned?: { channel?: string | null; templateId?: string | null };
  /** The texts of this situation come first. */
  situation?: Situation;
  /** The person is going through steps, so a contact without a date opens the next one. */
  inSteps?: boolean;
  /** A planned contact can be closed without a word, as it always could. */
  mayBeEmpty?: boolean;
  onSave: (contact: Contact) => Promise<void>;
  onCancel: () => void;
};

const LINK =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-ui-control border border-border-default bg-surface px-4 text-sm font-semibold text-text-primary hover:bg-surface-muted";
const isChannel = (value: string | null | undefined): value is Channel =>
  CHANNEL_KEYS.some((key) => key === value);
/** The number as a phone dials it. */
const dialled = (phone: string) => phone.replace(/[^\d+]/g, "");

export default function ContactForm({
  isArabic,
  person,
  phone,
  planned,
  situation,
  inSteps = false,
  mayBeEmpty = false,
  onSave,
  onCancel,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const layout = useScreenLayout("followUp");
  const plannedText = planned?.templateId;
  const plannedChannel = planned?.channel;
  const [channel, setChannel] = useState<Channel>(
    isChannel(plannedChannel) ? plannedChannel : "CALL",
  );
  const [result, setResult] = useState<ContactResult | null>(null);
  const [note, setNote] = useState("");
  const [next, setNext] = useState("");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const branch =
    auth.branches.find((one) => one.id === auth.branchId)?.name ?? "";
  const staff = auth.user?.fullName ?? "";
  const values = useMemo(
    () => textValues(person, staff, branch),
    [person, staff, branch],
  );
  const showTexts = isShown(layout, "buttons", "readyText");
  // The steps of a person can arrive after the window has opened.
  useEffect(() => {
    if (isChannel(plannedChannel)) setChannel(plannedChannel);
  }, [plannedChannel]);

  // Without the texts the form works as before, with nothing to choose.
  useEffect(() => {
    if (!showTexts) return;
    let active = true;
    apiRequest<Partial<Templates>>("/follow-up/templates")
      .then((loaded) => {
        if (!active) return;
        const list = (loaded.templates ?? []).filter((one) => one.isActive);
        setTemplates(
          situation
            ? [
                ...list.filter((one) => one.situation === situation),
                ...list.filter((one) => one.situation !== situation),
              ]
            : list,
        );
        const first = list.find((one) => one.id === plannedText);
        if (first) {
          setTemplateId(first.id);
          setMessage(fillText(first.body, values));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [showTexts, situation, plannedText, values]);

  function choose(id: string) {
    const chosen = templates.find((one) => one.id === id);
    setTemplateId(chosen?.id ?? "");
    setMessage(chosen ? fillText(chosen.body, values) : "");
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      notify(p("نُسخ النص.", "Copied."), { tone: "success" });
    } catch {
      notify(p("تعذر النسخ من هذا المتصفح.", "This browser could not copy."), {
        tone: "error",
      });
    }
  }

  const results = shownResults(layout);
  const showResult = fieldShown(layout, "result") && results.length > 0;
  const needsResult = showResult && fieldRequired(layout, "result");
  // With both hidden there would be nothing left to keep of a contact.
  const showNote =
    fieldShown(layout, "note") || (!showResult && !mayBeEmpty);
  const needsNote = showNote && fieldRequired(layout, "note");

  async function save(event: FormEvent) {
    event.preventDefault();
    const words = note.trim();
    if (needsResult && !result) {
      setError(p("اختر نتيجة التواصل.", "Choose what came of the contact."));
      return;
    }
    if (needsNote && !words) {
      setError(p("اكتب ملاحظة عن التواصل.", "Write a note about the contact."));
      return;
    }
    if (!mayBeEmpty && !result && !words) {
      setError(
        showResult
          ? p(
              "اختر نتيجة التواصل أو اكتب ملاحظة.",
              "Choose what came of the contact, or write a note.",
            )
          : p("اكتب ملاحظة عن التواصل.", "Write a note about the contact."),
      );
      return;
    }
    const date = next ? new Date(next) : null;
    if (date && Number.isNaN(date.getTime())) {
      setError(
        p("الموعد القادم غير صالح.", "The next date is not a valid one."),
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        ...(fieldShown(layout, "channel") ? { channel } : {}),
        ...(result ? { result } : {}),
        ...(words ? { note: words } : {}),
        ...(date ? { next: date.toISOString() } : {}),
      });
    } catch (reason) {
      setError(
        followUpError(
          reason,
          isArabic,
          p("تعذر حفظ التواصل.", "Could not save the contact."),
        ),
      );
      setSaving(false);
    }
  }

  const number = phone ? dialled(phone) : "";
  const whatsapp = phone ? whatsappLink(phone, message) : null;
  const showCall = Boolean(number) && isShown(layout, "buttons", "call");
  const showWhatsapp =
    whatsapp !== null && isShown(layout, "buttons", "whatsapp");

  return (
    <form
      className="space-y-5"
      noValidate
      onSubmit={(event) => void save(event)}
    >
      {(showCall || showWhatsapp) && (
        <div className="flex flex-wrap items-center gap-2">
          {showCall && (
            <a
              className={LINK}
              href={`tel:${number}`}
              onClick={() => setChannel("CALL")}
            >
              <PhoneCall aria-hidden="true" className="h-4 w-4" />
              {p("اتصال", "Call")}
            </a>
          )}
          {showWhatsapp && (
            <a
              className={LINK}
              href={whatsapp}
              onClick={() => {
                setChannel("WHATSAPP");
                if (results.includes("MESSAGE_SENT"))
                  setResult((chosen) => chosen ?? "MESSAGE_SENT");
              }}
              rel="noopener noreferrer"
              target="_blank"
            >
              <MessageCircle aria-hidden="true" className="h-4 w-4" />
              {p("فتح واتساب", "Open WhatsApp")}
            </a>
          )}
          <bdi className="text-sm font-semibold text-slate-600" dir="ltr">
            {phone}
          </bdi>
        </div>
      )}

      {showTexts && templates.length > 0 && (
        <SelectField
          label={p("نص جاهز (اختياري)", "Ready text (optional)")}
          onChange={(event) => choose(event.target.value)}
          value={templateId}
        >
          <option value="">{p("بلا نص", "No text")}</option>
          {templates.map((one) => (
            <option key={one.id} value={one.id}>
              {say(SITUATIONS[one.situation], isArabic)}: {one.title}
            </option>
          ))}
        </SelectField>
      )}

      {fieldShown(layout, "channel") && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-text-primary">
            {p("طريقة التواصل", "How")}
          </legend>
          <div className="flex flex-wrap gap-2">
            {CHANNEL_KEYS.map((key) => (
              <Button
                aria-pressed={channel === key}
                key={key}
                onClick={() => setChannel(key)}
                size="sm"
                variant={channel === key ? "primary" : "secondary"}
              >
                <ContactChannelMark
                  channel={key}
                  name={say(CHANNELS[key], isArabic)}
                />
              </Button>
            ))}
          </div>
        </fieldset>
      )}

      {showResult && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-text-primary">
            {p("النتيجة", "What came of it")}
            {needsResult && (
              <span aria-hidden="true" className="ms-1 text-danger">
                *
              </span>
            )}
          </legend>
          <div className="flex flex-wrap gap-2">
            {results.map((key) => (
              <Button
                aria-pressed={result === key}
                key={key}
                onClick={() => setResult(result === key ? null : key)}
                size="sm"
                variant={result === key ? "primary" : "secondary"}
              >
                {say(RESULTS[key], isArabic)}
              </Button>
            ))}
          </div>
        </fieldset>
      )}

      {showNote && (
        <TextAreaField
          label={p("ملاحظة", "Note")}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
          required={needsNote}
          value={note}
        />
      )}

      {fieldShown(layout, "nextDate") && (
        <TextField
          helpText={
            inSteps
              ? p(
                  "اتركه فارغاً لتُفتح الخطوة التالية بموعدها.",
                  "Leave it empty to open the next step on its own day.",
                )
              : undefined
          }
          label={p("الموعد القادم (اختياري)", "Next contact (optional)")}
          onChange={(event) => setNext(event.target.value)}
          type="datetime-local"
          value={next}
        />
      )}

      {templateId && (
        <div className="space-y-2 rounded-ui-card border border-border-default bg-surface-muted p-4">
          <TextAreaField
            helpText={p(
              "يُفتح هذا النص في واتساب على هاتفك، وأنت من يرسله.",
              "This text opens in WhatsApp on your phone, and you send it.",
            )}
            label={p("نص الرسالة", "The message")}
            onChange={(event) => setMessage(event.target.value)}
            value={message}
          />
          <Button onClick={() => void copy()} size="sm" variant="secondary">
            {p("نسخ النص", "Copy the text")}
          </Button>
        </div>
      )}

      {error && <InlineAlert message={error} />}
      <div className="flex flex-wrap gap-2">
        <Button loading={saving} type="submit">
          {p("حفظ التواصل", "Save the contact")}
        </Button>
        <Button onClick={onCancel} variant="secondary">
          {p("إلغاء", "Cancel")}
        </Button>
      </div>
    </form>
  );
}
