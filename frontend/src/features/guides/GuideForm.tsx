import { useId, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  fieldShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button, TextAreaField, TextField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { guideError, safeVideo, type Guide } from "./guidesShared";

// SMALL-01: writes an article, a video link, or both. The text is kept as it was typed, line by line.
type Props = {
  /** Null writes a new one. */
  guide: Guide | null;
  sections: string[];
  /** Where a new guide goes: after the last one. */
  nextOrder: number;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (guide: Guide) => void;
};

export default function GuideForm({
  guide,
  sections,
  nextOrder,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const listId = useId();
  const [draft, setDraft] = useState({
    title: guide?.title ?? "",
    section: guide?.section ?? "",
    body: guide?.body ?? "",
    videoUrl: guide?.videoUrl ?? "",
    sortOrder: String(guide?.sortOrder ?? nextOrder),
    isPublished: guide?.isPublished ?? true,
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (next: Partial<typeof draft>) =>
    setDraft((d) => ({ ...d, ...next }));

  const video = draft.videoUrl.trim();
  const missing = {
    title:
      draft.title.trim().length >= 2 ? "" : p("اكتب عنواناً.", "Write a title."),
    videoUrl:
      video && !safeVideo(video)
        ? p(
            "انسخ العنوان كاملاً من المتصفح، ويبدأ بـ https.",
            "Copy the whole address from the browser; it starts with https.",
          )
        : "",
    body:
      draft.body.trim() || video
        ? ""
        : p(
            "اكتب الشرح أو أضف رابط فيديو.",
            "Write the article or add a video link.",
          ),
    sortOrder: /^\d{1,4}$/.test(draft.sortOrder.trim())
      ? ""
      : p("اكتب عدداً صحيحاً.", "Write a whole number."),
  };
  const complete = Object.values(missing).every((text) => text === "");
  const shown = (key: keyof typeof missing) =>
    checked && missing[key] ? missing[key] : undefined;

  async function save() {
    setChecked(true);
    if (!complete || saving) return;
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiRequest<Guide>(
          guide ? `/guides/${encodeURIComponent(guide.id)}` : "/guides",
          {
            method: guide ? "PUT" : "POST",
            body: {
              title: draft.title.trim(),
              section: draft.section.trim() || null,
              body: draft.body.trim() || null,
              videoUrl: video || null,
              sortOrder: Number(draft.sortOrder),
              isPublished: draft.isPublished,
            },
          },
        ),
      );
    } catch (reason) {
      setError(
        guideError(
          reason,
          isArabic,
          p("تعذر حفظ الشرح.", "Could not save the guide."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={
        guide ? p("تعديل الشرح", "Edit guide") : p("شرح جديد", "New guide")
      }
      wide
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && <InlineAlert message={error} />}
        <TextField
          error={shown("title")}
          label={p("العنوان", "Title")}
          maxLength={160}
          name="title"
          onChange={(event) => change({ title: event.target.value })}
          required
          value={draft.title}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          {fieldShown(layout, "section") && (
            <>
              <TextField
                autoComplete="off"
                helpText={p(
                  "مثل الاستقبال أو نقطة البيع. تُجمع الشروحات تحته.",
                  "Like reception or the shop. Guides are grouped under it.",
                )}
                label={p("القسم", "Section")}
                list={listId}
                maxLength={60}
                name="section"
                onChange={(event) => change({ section: event.target.value })}
                value={draft.section}
              />
              <datalist id={listId}>
                {sections.map((section) => (
                  <option key={section} value={section} />
                ))}
              </datalist>
            </>
          )}
          <TextField
            error={shown("sortOrder")}
            helpText={p("الأصغر يظهر أولاً.", "The smallest comes first.")}
            inputMode="numeric"
            label={p("الترتيب", "Order")}
            maxLength={4}
            name="sortOrder"
            onChange={(event) => change({ sortOrder: event.target.value })}
            value={draft.sortOrder}
          />
        </div>
        {fieldShown(layout, "videoUrl") && (
          <TextField
            autoComplete="off"
            dir="ltr"
            error={shown("videoUrl")}
            helpText={p(
              "يفتح الفيديو في صفحة جديدة.",
              "The video opens in a new page.",
            )}
            inputMode="url"
            label={p("رابط الفيديو", "Video link")}
            maxLength={500}
            name="videoUrl"
            onChange={(event) => change({ videoUrl: event.target.value })}
            value={draft.videoUrl}
          />
        )}
        <TextAreaField
          className="min-h-56"
          error={shown("body")}
          label={p("الشرح", "Article")}
          maxLength={20000}
          name="body"
          onChange={(event) => change({ body: event.target.value })}
          value={draft.body}
        />
        <SettingToggleRow
          checked={draft.isPublished}
          description={p(
            "مقفل: يراه من يدير المكتبة فقط.",
            "Off: only whoever manages the library sees it.",
          )}
          isArabic={isArabic}
          label={p("يظهر للفريق", "Shown to the team")}
          onChange={(isPublished) => change({ isPublished })}
        />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ الشرح", "Save guide")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
