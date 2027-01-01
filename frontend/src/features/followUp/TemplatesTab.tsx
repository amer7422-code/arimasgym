import { useRef, useState, type FormEvent } from "react";
import { apiRequest } from "../../api/client";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import {
  Button,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
} from "../../shared/ui/Primitives";
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { MessageSquareText } from "../../shared/ui/solidGlyphs";
import { notify } from "../../shared/ui/Toast";
import {
  PLACEHOLDERS,
  SITUATIONS,
  SITUATION_KEYS,
  fillText,
  followUpError,
  say,
  type Situation,
  type Template,
  type Templates,
  type TextValues,
} from "./followUpShared";
import { useLoaded } from "./useLoaded";

// FOLLOW-UP-01: the ready texts for calls and messages, by the situation they are for. Everybody who follows people up uses
// them; whoever holds followup.template.manage writes them.

type Props = {
  isArabic: boolean;
  /** What the braces stand for in the example. */
  example: TextValues;
};

export default function TemplatesTab({ isArabic, example }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { data, error, reload } = useLoaded<Templates>(
    "/follow-up/templates",
    isArabic,
    p("تعذر تحميل النصوص.", "Could not load the texts."),
  );
  const [writing, setWriting] = useState<Template | "new" | null>(null);
  const [adding, setAdding] = useState(false);
  const manage = data?.actions.manage ?? false;
  const templates = data?.templates ?? [];

  async function addStarters() {
    setAdding(true);
    try {
      await apiRequest("/follow-up/templates/starters", { method: "POST" });
      notify(
        p(
          "أُضيفت النصوص. عدّلها كما تحب.",
          "The texts were added. Change them as you like.",
        ),
        { tone: "success" },
      );
      await reload();
    } catch (reason) {
      notify(
        followUpError(
          reason,
          isArabic,
          p("تعذر إضافة النصوص.", "Could not add the texts."),
        ),
        { tone: "error" },
      );
    } finally {
      setAdding(false);
    }
  }

  async function remove(template: Template) {
    const sure = await askConfirm({
      title: p(`حذف «${template.title}»؟`, `Delete "${template.title}"?`),
      message: p(
        "الخطوات التي تستخدمه تبقى دون نص. لإخفائه فقط، أوقفه.",
        "The steps that use it go on without a text. To only hide it, switch it off.",
      ),
      tone: "danger",
      confirmLabel: p("حذف", "Delete"),
    });
    if (!sure) return;
    try {
      await apiRequest(`/follow-up/templates/${template.id}`, {
        method: "DELETE",
      });
      await reload();
    } catch (reason) {
      notify(
        followUpError(
          reason,
          isArabic,
          p("تعذر حذف النص.", "Could not delete the text."),
        ),
        { tone: "error" },
      );
    }
  }

  async function copy(template: Template) {
    try {
      await navigator.clipboard.writeText(template.body);
      notify(p("نُسخ النص.", "Copied."), { tone: "success" });
    } catch {
      notify(p("تعذر النسخ من هذا المتصفح.", "This browser could not copy."), {
        tone: "error",
      });
    }
  }

  const card = (template: Template) => (
    <li
      className="flex flex-col gap-3 rounded-ui-card border border-border-default bg-surface p-4"
      key={template.id}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-bold text-slate-950">{template.title}</h3>
        {!template.isActive && (
          <StatusBadge status="INACTIVE">{p("موقوف", "Off")}</StatusBadge>
        )}
      </div>
      <p className="whitespace-pre-line text-sm leading-6 text-slate-600">
        {fillText(template.body, example)}
      </p>
      <div className="mt-auto flex flex-wrap gap-2">
        <Button
          onClick={() => void copy(template)}
          size="sm"
          variant="secondary"
        >
          {p("نسخ", "Copy")}
          <span className="sr-only">{template.title}</span>
        </Button>
        {manage && (
          <Button
            onClick={() => setWriting(template)}
            size="sm"
            variant="tertiary"
          >
            {p("تعديل", "Edit")}
            <span className="sr-only">{template.title}</span>
          </Button>
        )}
        {manage && (
          <Button
            onClick={() => void remove(template)}
            size="sm"
            variant="tertiary"
          >
            {p("حذف", "Delete")}
            <span className="sr-only">{template.title}</span>
          </Button>
        )}
      </div>
    </li>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-sm text-slate-600">
          {p(
            "تظهر هذه النصوص عند تسجيل التواصل، باسم الشخص واسمك. لا يرسلها النظام وحده.",
            "These texts show when a contact is recorded, with the person's name and yours. The system does not send them by itself.",
          )}
        </p>
        {manage && templates.length > 0 && (
          <Button onClick={() => setWriting("new")}>
            {p("نص جديد", "New text")}
          </Button>
        )}
      </div>
      {error && (
        <InlineAlert
          action={
            <Button onClick={() => void reload()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Retry")}
            </Button>
          }
          message={error}
        />
      )}
      {!data && !error && (
        <LoadingState label={p("جارٍ تحميل النصوص…", "Loading the texts…")} />
      )}
      {data && templates.length === 0 && (
        <EmptyState
          action={
            manage ? (
              <span className="flex flex-wrap justify-center gap-2">
                <Button loading={adding} onClick={() => void addStarters()}>
                  {p("إضافة نصوص مقترحة", "Add suggested texts")}
                </Button>
                <Button onClick={() => setWriting("new")} variant="secondary">
                  {p("كتابة نص", "Write a text")}
                </Button>
              </span>
            ) : undefined
          }
          description={
            manage
              ? p(
                  "ابدأ بستة نصوص مقترحة ثم عدّلها، أو اكتب نصك.",
                  "Start with six suggested texts and change them, or write your own.",
                )
              : p(
                  "يضيفها صاحب النادي أو من يأذن له.",
                  "The club's owner, or whoever they allow, adds them.",
                )
          }
          icon={<MessageSquareText className="h-6 w-6" />}
          title={p("لا نصوص جاهزة بعد", "No ready texts yet")}
        />
      )}
      {SITUATION_KEYS.map((situation) => {
        const some = templates.filter((one) => one.situation === situation);
        if (some.length === 0) return null;
        return (
          <section className="flex flex-col gap-3" key={situation}>
            <h2 className="text-base font-extrabold text-slate-900">
              {say(SITUATIONS[situation], isArabic)}
            </h2>
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {some.map(card)}
            </ul>
          </section>
        );
      })}
      {writing && (
        <TemplateForm
          example={example}
          isArabic={isArabic}
          onClose={() => setWriting(null)}
          onSaved={() => {
            setWriting(null);
            void reload();
          }}
          template={writing === "new" ? null : writing}
        />
      )}
    </div>
  );
}

function TemplateForm({
  isArabic,
  example,
  template,
  onSaved,
  onClose,
}: {
  isArabic: boolean;
  example: TextValues;
  template: Template | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const layout = useScreenLayout("followUp");
  const text = useRef<HTMLDivElement>(null);
  const [situation, setSituation] = useState<Situation>(
    template?.situation ?? "NEW_LEAD",
  );
  const [title, setTitle] = useState(template?.title ?? "");
  const [body, setBody] = useState(template?.body ?? "");
  const [isActive, setIsActive] = useState(template?.isActive ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Puts the word where the person is writing, or at the end. */
  function add(key: string) {
    const field = text.current?.querySelector("textarea");
    const at = field?.selectionStart ?? body.length;
    setBody(`${body.slice(0, at)}{${key}}${body.slice(at)}`);
    field?.focus();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (title.trim().length < 2 || body.trim().length < 2) {
      setError(p("اكتب العنوان والنص.", "Write the title and the text."));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiRequest(
        template
          ? `/follow-up/templates/${template.id}`
          : "/follow-up/templates",
        {
          method: template ? "PUT" : "POST",
          body: {
            situation,
            title: title.trim(),
            body: body.trim(),
            isActive,
          },
        },
      );
      onSaved();
    } catch (reason) {
      setError(
        followUpError(
          reason,
          isArabic,
          p("تعذر حفظ النص.", "Could not save the text."),
        ),
      );
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={
        template ? p("تعديل النص", "Edit the text") : p("نص جديد", "New text")
      }
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => void save(event)}
      >
        <SelectField
          label={p("متى يُستخدم", "When to use it")}
          onChange={(event) => setSituation(event.target.value as Situation)}
          value={situation}
        >
          {SITUATION_KEYS.map((key) => (
            <option key={key} value={key}>
              {say(SITUATIONS[key], isArabic)}
            </option>
          ))}
        </SelectField>
        <TextField
          label={p("العنوان", "Title")}
          maxLength={120}
          onChange={(event) => setTitle(event.target.value)}
          required
          value={title}
        />
        <div className="space-y-2" ref={text}>
          <TextAreaField
            className="min-h-36"
            label={p("النص", "Text")}
            maxLength={1000}
            onChange={(event) => setBody(event.target.value)}
            required
            value={body}
          />
          <div
            aria-label={p("كلمات تُملأ وحدها", "Words filled in by themselves")}
            className="flex flex-wrap gap-2"
            role="group"
          >
            {PLACEHOLDERS.map((one) => (
              <Button
                key={one.key}
                onClick={() => add(one.key)}
                size="sm"
                variant="secondary"
              >
                {say(one, isArabic)}
              </Button>
            ))}
          </div>
        </div>
        {body.trim() && (
          <div className="rounded-ui-card border border-border-default bg-surface-muted p-4">
            <p className="text-xs font-semibold text-slate-500">
              {p("كما يظهر", "As it will show")}
            </p>
            <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700">
              {fillText(body, example)}
            </p>
          </div>
        )}
        <SettingToggleRow
          checked={isActive}
          description={
            isShown(layout, "buttons", "readyText")
              ? p(
                  "عند الإيقاف لا يظهر لمن يسجّل التواصل.",
                  "When off, it does not show to whoever records a contact.",
                )
              : p(
                  "النصوص الجاهزة مخفية الآن من تخصيص الصفحة.",
                  "Ready texts are hidden now in the page's settings.",
                )
          }
          isArabic={isArabic}
          label={p("متاح للاستخدام", "In use")}
          onChange={setIsActive}
        />
        {error && <InlineAlert message={error} />}
        <div className="flex flex-wrap gap-2">
          <Button loading={saving} type="submit">
            {p("حفظ", "Save")}
          </Button>
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
