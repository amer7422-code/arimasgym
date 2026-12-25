import { useState } from "react";
import { apiRequest } from "../../api/client";
import type { ScreenLayout } from "../../shared/screenLayout/screenLayouts";
import {
  Button,
  SelectField,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { send, stepKeys } from "../inventory/inventoryShared";
import LinesEditor from "./LinesEditor";
import {
  daysText,
  figureOk,
  fitnessError,
  linesToSend,
  toDraft,
  type DraftLine,
  type Exercise,
  type Kind,
  type Meal,
  type Template,
} from "./fitnessShared";

// FIT-PLANS-01: a ready plan for the club. Changing it later leaves the plans already made from it as they are.
type Props = {
  kind: Kind;
  template: Template | null;
  /** A copy starts from another template's lines and is saved as a new one. */
  copy?: boolean;
  library: readonly (Exercise | Meal)[];
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
};

export const linesOk = (lines: readonly DraftLine[]): boolean =>
  lines.every(
    (l) =>
      figureOk("sets", l.sets) &&
      figureOk("minutes", l.minutes) &&
      figureOk("restSeconds", l.restSeconds),
  );

export default function TemplateEditor({
  kind,
  template,
  copy = false,
  library,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const editing = template !== null && !copy;
  const [keyFor] = useState(stepKeys);
  const [draft, setDraft] = useState({
    name: template
      ? copy
        ? p(`نسخة من ${template.name}`, `Copy of ${template.name}`).slice(
            0,
            120,
          )
        : template.name
      : "",
    goal: template?.goal ?? "",
    note: template?.note ?? "",
    days: template?.days ?? (kind === "WORKOUT" ? 3 : 1),
    weeks: template?.weeks ? String(template.weeks) : "",
    isActive: copy ? true : (template?.isActive ?? true),
  });
  const [lines, setLines] = useState<DraftLine[]>(() =>
    toDraft(template?.lines ?? []),
  );
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const weeks = draft.weeks.trim() ? Number(draft.weeks) : null;
  const nameOk = draft.name.trim().length >= 2;
  const weeksOk =
    weeks === null || (Number.isInteger(weeks) && weeks >= 1 && weeks <= 52);
  const kept = lines.filter((l) => l.dayNo <= draft.days);

  async function save() {
    setChecked(true);
    if (!nameOk || !weeksOk || kept.length === 0 || !linesOk(kept) || saving)
      return;
    setSaving(true);
    setError(null);
    const body = {
      name: draft.name.trim(),
      goal: draft.goal.trim() || null,
      note: draft.note.trim() || null,
      days: draft.days,
      weeks,
      lines: linesToSend(kind, draft.days, lines),
    };
    try {
      if (editing)
        await apiRequest(
          `/fitness/templates/${encodeURIComponent(template.id)}`,
          { method: "PUT", body: { ...body, isActive: draft.isActive } },
        );
      else {
        const fresh = { kind, ...body };
        await send("/fitness/templates", fresh, keyFor("template", fresh));
      }
      onSaved();
    } catch (reason) {
      setError(
        fitnessError(
          reason,
          isArabic,
          p("تعذر حفظ القالب.", "Could not save the template."),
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
        editing
          ? p("تعديل القالب", "Edit the template")
          : kind === "WORKOUT"
            ? p("قالب تمارين جديد", "New workout template")
            : p("قالب وجبات جديد", "New meal template")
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
          error={
            checked && !nameOk
              ? p("اكتب اسم القالب.", "Write the template's name.")
              : undefined
          }
          label={p("اسم القالب", "Template name")}
          maxLength={120}
          name="name"
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          required
          value={draft.name}
        />
        <TextField
          label={p("الهدف", "Goal")}
          maxLength={160}
          name="goal"
          onChange={(e) => setDraft((d) => ({ ...d, goal: e.target.value }))}
          value={draft.goal}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label={p("عدد الأيام قبل أن تتكرر", "Days before it repeats")}
            name="days"
            onChange={(e) =>
              setDraft((d) => ({ ...d, days: Number(e.target.value) }))
            }
            value={String(draft.days)}
          >
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>
                {daysText(n, isArabic)}
              </option>
            ))}
          </SelectField>
          <TextField
            error={
              checked && !weeksOk
                ? p("اكتب عدداً من 1 إلى 52.", "Write a number from 1 to 52.")
                : undefined
            }
            helpText={p(
              "اتركها فارغة إن كانت الخطة بلا مدة محددة.",
              "Leave it empty when the plan has no set length.",
            )}
            inputMode="numeric"
            label={p("مدة الخطة بالأسابيع", "How many weeks it lasts")}
            name="weeks"
            onChange={(e) => setDraft((d) => ({ ...d, weeks: e.target.value }))}
            value={draft.weeks}
          />
        </div>
        <LinesEditor
          days={draft.days}
          isArabic={isArabic}
          kind={kind}
          layout={layout}
          library={library}
          lines={lines}
          onChange={setLines}
        />
        {checked && kept.length === 0 && (
          <p className="text-sm text-rose-700" role="alert">
            {p("أضف سطراً واحداً على الأقل.", "Add at least one line.")}
          </p>
        )}
        <TextAreaField
          label={p("ملاحظة للعضو", "Note for the member")}
          maxLength={2000}
          name="note"
          onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
          value={draft.note}
        />
        {editing && (
          <SettingToggleRow
            checked={draft.isActive}
            description={p(
              "الموقوف لا يُختار لخطة جديدة ولا يُعطى مع باقة.",
              "Off, it is not offered for a new plan or given with a package.",
            )}
            isArabic={isArabic}
            label={p("القالب متاح", "The template can be used")}
            onChange={(isActive) => setDraft((d) => ({ ...d, isActive }))}
          />
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ القالب", "Save the template")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
