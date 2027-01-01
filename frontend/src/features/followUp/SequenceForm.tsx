import { useState, type FormEvent } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { Button, SelectField, TextField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { Stepper } from "../../shared/ui/Stepper";
import { branchWords } from "../targets/targetsShared";
import {
  AUDIENCES,
  CHANNELS,
  CHANNEL_KEYS,
  followUpError,
  say,
  type Channel,
  type Sequence,
  type Step,
  type Template,
} from "./followUpShared";

// FOLLOW-UP-01: writing the steps: on which day, how, with which text. Nobody is contacted by the system: each step opens a
// follow-up for a staff member when its day comes.

type Props = {
  isArabic: boolean;
  sequence: Sequence | null;
  templates: Template[];
  onSaved: () => void;
  onClose: () => void;
};
/** A number for each row, so that taking one out never moves what is typed in the next. */
type Row = Step & { row: number };

const MAX_STEPS = 12;
const MAX_DAYS = 365;
const FIRST: readonly Step[] = [
  { afterDays: 0, channel: "CALL", templateId: null, note: null },
  { afterDays: 2, channel: "WHATSAPP", templateId: null, note: null },
  { afterDays: 5, channel: "CALL", templateId: null, note: null },
];

export default function SequenceForm({
  isArabic,
  sequence,
  templates,
  onSaved,
  onClose,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [name, setName] = useState(sequence?.name ?? "");
  const [audience, setAudience] = useState<Sequence["audience"]>(
    sequence?.audience ?? "LEAD",
  );
  const [branchId, setBranchId] = useState(sequence?.branchId ?? "");
  const [byItself, setByItself] = useState(sequence?.starts === "NEW_LEAD");
  const [isActive, setIsActive] = useState(sequence?.isActive ?? true);
  const [rows, setRows] = useState<Row[]>(() =>
    (sequence?.steps ?? FIRST).map((step, row) => ({ ...step, row })),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = (row: number, part: Partial<Step>) =>
    setRows((all) =>
      all.map((one) => (one.row === row ? { ...one, ...part } : one)),
    );
  const addRow = () =>
    setRows((all) => {
      const last = all.at(-1);
      return [
        ...all,
        {
          row: Math.max(-1, ...all.map((one) => one.row)) + 1,
          afterDays: Math.min(MAX_DAYS, (last?.afterDays ?? -2) + 2),
          channel: "CALL",
          templateId: null,
          note: null,
        },
      ];
    });

  async function save(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) {
      setError(p("اكتب اسماً للخطوات.", "Give the steps a name."));
      return;
    }
    if (
      rows.some(
        (one, index) =>
          index > 0 && one.afterDays < (rows[index - 1]?.afterDays ?? 0),
      )
    ) {
      setError(
        p(
          "رتّب الأيام: لا تسبق خطوة ما قبلها.",
          "Put the days in order: a step cannot come before the one it follows.",
        ),
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiRequest(
        sequence
          ? `/follow-up/sequences/${sequence.id}`
          : "/follow-up/sequences",
        {
          method: sequence ? "PUT" : "POST",
          body: {
            branchId: branchId || null,
            name: name.trim(),
            audience,
            starts: audience === "LEAD" && byItself ? "NEW_LEAD" : "MANUAL",
            isActive,
            steps: rows.map(({ afterDays, channel, templateId, note }) => ({
              afterDays,
              channel,
              templateId,
              note: note?.trim() || null,
            })),
          },
        },
      );
      onSaved();
    } catch (reason) {
      setError(
        followUpError(
          reason,
          isArabic,
          p("تعذر حفظ الخطوات.", "Could not save the steps."),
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
        sequence
          ? p("تعديل الخطوات", "Edit the steps")
          : p("خطوات جديدة", "New steps")
      }
      wide
    >
      <form
        className="space-y-5"
        noValidate
        onSubmit={(event) => void save(event)}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField
            label={p("الاسم", "Name")}
            maxLength={120}
            onChange={(event) => setName(event.target.value)}
            required
            value={name}
          />
          <SelectField
            disabled={(sequence?.running ?? 0) > 0}
            helpText={
              (sequence?.running ?? 0) > 0
                ? p(
                    "يسير فيها أشخاص الآن، فلا يتغير لمن هي.",
                    "People are going through them now, so this stays.",
                  )
                : undefined
            }
            label={p("لمن", "For")}
            onChange={(event) =>
              setAudience(event.target.value as Sequence["audience"])
            }
            value={audience}
          >
            <option value="LEAD">{say(AUDIENCES.LEAD, isArabic)}</option>
            <option value="MEMBER">{say(AUDIENCES.MEMBER, isArabic)}</option>
          </SelectField>
          <SelectField
            label={p("الفرع", "Branch")}
            onChange={(event) => setBranchId(event.target.value)}
            value={branchId}
          >
            <option value="">{p("كل الفروع", "Every branch")}</option>
            {auth.branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branchWords(branch.name, isArabic)}
              </option>
            ))}
          </SelectField>
        </div>

        <fieldset className="space-y-3">
          <legend className="text-base font-extrabold text-slate-900">
            {p("الخطوات", "The steps")}
          </legend>
          <ol className="space-y-3">
            {rows.map((one, index) => {
              const title = p(`الخطوة ${index + 1}`, `Step ${index + 1}`);
              return (
                <li
                  aria-label={title}
                  className="space-y-3 rounded-ui-card border border-border-default bg-surface-muted p-4"
                  key={one.row}
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-bold text-slate-900">{title}</p>
                    {rows.length > 1 && (
                      <Button
                        onClick={() =>
                          setRows((all) =>
                            all.filter((other) => other.row !== one.row),
                          )
                        }
                        size="sm"
                        variant="tertiary"
                      >
                        {p("حذف", "Remove")}
                        <span className="sr-only">{title}</span>
                      </Button>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="grid content-start gap-1.5 text-sm font-semibold text-text-primary">
                      {p("بعد كم يوم من البدء", "Days after the start")}
                      <Stepper>
                        <input
                          className="form-control"
                          inputMode="numeric"
                          max={MAX_DAYS}
                          min={0}
                          onChange={(event) =>
                            change(one.row, {
                              afterDays: Math.min(
                                MAX_DAYS,
                                Math.max(
                                  0,
                                  Math.trunc(Number(event.target.value) || 0),
                                ),
                              ),
                            })
                          }
                          type="number"
                          value={one.afterDays}
                        />
                      </Stepper>
                    </label>
                    <SelectField
                      label={p("الطريقة", "How")}
                      onChange={(event) =>
                        change(one.row, {
                          channel: event.target.value as Channel,
                        })
                      }
                      value={one.channel}
                    >
                      {CHANNEL_KEYS.map((key) => (
                        <option key={key} value={key}>
                          {say(CHANNELS[key], isArabic)}
                        </option>
                      ))}
                    </SelectField>
                    <SelectField
                      label={p("النص الجاهز", "Ready text")}
                      onChange={(event) =>
                        change(one.row, {
                          templateId: event.target.value || null,
                        })
                      }
                      value={one.templateId ?? ""}
                    >
                      <option value="">{p("بلا نص", "No text")}</option>
                      {templates.map((template) => (
                        <option key={template.id} value={template.id}>
                          {template.title}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  <TextField
                    label={p(
                      "ما المطلوب من الموظف (اختياري)",
                      "What the staff member should do (optional)",
                    )}
                    maxLength={500}
                    onChange={(event) =>
                      change(one.row, { note: event.target.value })
                    }
                    value={one.note ?? ""}
                  />
                </li>
              );
            })}
          </ol>
          {rows.length < MAX_STEPS && (
            <Button onClick={addRow} variant="secondary">
              {p("إضافة خطوة", "Add a step")}
            </Button>
          )}
        </fieldset>

        {audience === "LEAD" && (
          <SettingToggleRow
            checked={byItself}
            description={p(
              "تبدأ لكل استفسار جديد لم يُحدد له موعد متابعة. الاستفسارات المسجلة من قبل أو المستوردة من ملف لا تبدأ وحدها.",
              "They start for each new enquiry that was given no follow-up date. Enquiries recorded before, or imported from a file, do not start by themselves.",
            )}
            isArabic={isArabic}
            label={p(
              "تبدأ وحدها للاستفسار الجديد",
              "Start by themselves for a new enquiry",
            )}
            onChange={setByItself}
          />
        )}
        <SettingToggleRow
          checked={isActive}
          description={p(
            "عند الإيقاف لا يبدأ بها أحد، ومن بدأ يكملها.",
            "When off nobody starts them, and whoever started finishes.",
          )}
          isArabic={isArabic}
          label={p("مشغّلة", "On")}
          onChange={setIsActive}
        />
        {sequence && sequence.running > 0 && (
          <p className="text-sm text-slate-600">
            {p(
              "من يسير فيها الآن يكملها كما كانت عند بدئه.",
              "Whoever is going through them now finishes them as they were at the start.",
            )}
          </p>
        )}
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
