import { useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import {
  fieldRequired,
  fieldShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import {
  Button,
  SelectField,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { Monogram } from "../../shared/ui/Shapes";
import { isoDay } from "../hr/hrShared";
import { send, stepKeys } from "../inventory/inventoryShared";
import MemberSearch, { type MemberName } from "../members/MemberSearch";
import {
  ABOUT_PEOPLE,
  CATEGORIES,
  CATEGORY_KEYS,
  KINDS,
  KIND_KEYS,
  feedbackError,
  say,
  type Category,
  type Feedback,
  type Kind,
  type Priority,
  type StaffChoice,
} from "./feedbackShared";

// CARE-01: records a complaint or a suggestion in the member's own words, or a visitor's, or with nobody named.
type From = "member" | "visitor" | "nobody";
type Props = {
  branchId: string;
  member: MemberName | null;
  staff: readonly StaffChoice[];
  /** feedback.manage: may give the case to anybody, not only take it. */
  canManage: boolean;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (row: Feedback) => void;
};

export default function FeedbackForm({
  branchId,
  member,
  staff,
  canManage,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const me = auth.user?.id;
  const [keyFor] = useState(stepKeys);
  const [from, setFrom] = useState<From>("member");
  const [who, setWho] = useState<MemberName | null>(member);
  const [draft, setDraft] = useState({
    kind: "COMPLAINT" as Kind,
    category: "" as Category | "",
    priority: "NORMAL" as Priority,
    details: "",
    contactName: "",
    contactPhone: "",
    aboutUserId: "",
    assignedToId: "",
    dueOn: "",
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const write = (next: Partial<typeof draft>) =>
    setDraft((d) => ({ ...d, ...next }));

  const phone = draft.contactPhone.trim();
  const aboutRequired =
    fieldRequired(layout, "aboutStaff") &&
    draft.kind === "COMPLAINT" &&
    draft.category !== "" &&
    ABOUT_PEOPLE.includes(draft.category);
  const missing = {
    member: from === "member" && !who,
    contactName: from === "visitor" && draft.contactName.trim().length < 2,
    contactPhone:
      from === "visitor" &&
      (phone
        ? !/^\+[0-9 ()-]{8,25}$/.test(phone)
        : fieldRequired(layout, "contactPhone")),
    category: draft.category === "",
    details: draft.details.trim().length < 5,
    aboutUserId: aboutRequired && !draft.aboutUserId,
    assignedToId:
      canManage && fieldRequired(layout, "assignee") && !draft.assignedToId,
    dueOn: draft.dueOn
      ? draft.dueOn < isoDay(new Date())
      : fieldRequired(layout, "dueOn"),
  };
  const problem = (key: keyof typeof missing, ar: string, en: string) =>
    checked && missing[key] ? p(ar, en) : undefined;

  async function save() {
    setChecked(true);
    if (Object.values(missing).some(Boolean) || saving) return;
    setSaving(true);
    setError(null);
    const body = {
      branchId,
      kind: draft.kind,
      category: draft.category,
      priority: draft.priority,
      details: draft.details.trim(),
      memberId: from === "member" ? (who?.id ?? null) : null,
      contactName: from === "visitor" ? draft.contactName.trim() : null,
      contactPhone: from === "visitor" ? phone || null : null,
      aboutUserId: draft.aboutUserId || null,
      assignedToId: draft.assignedToId || null,
      dueOn: draft.dueOn || null,
    };
    try {
      onSaved(await send<Feedback>("/feedback", body, keyFor("record", body)));
    } catch (reason) {
      setError(
        feedbackError(
          reason,
          isArabic,
          p("تعذر حفظ الملاحظة.", "Could not save it."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  // Nobody records a case about themselves, and who it is about never handles it.
  const others = staff.filter((one) => one.id !== me);
  const handlers = staff.filter(
    (one) =>
      one.canHandle &&
      one.id !== draft.aboutUserId &&
      (canManage || one.id === me),
  );

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("شكوى أو مقترح جديد", "New complaint or suggestion")}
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
        <SelectField
          label={p("من صاحبها", "Who it is from")}
          name="from"
          onChange={(e) => setFrom(e.target.value as From)}
          value={from}
        >
          <option value="member">{p("عضو", "A member")}</option>
          <option value="visitor">{p("زائر", "A visitor")}</option>
          <option value="nobody">{p("بلا اسم", "Not named")}</option>
        </SelectField>
        {from === "member" &&
          (who ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 p-3">
              <span className="flex items-center gap-3 font-bold">
                <Monogram name={who.fullName} size="sm" />
                {who.fullName}
              </span>
              <Button onClick={() => setWho(null)} size="sm" variant="tertiary">
                {p("تغيير العضو", "Change the member")}
              </Button>
            </div>
          ) : (
            <MemberSearch
              branchId={branchId}
              isArabic={isArabic}
              missing={checked && missing.member}
              onPick={setWho}
            />
          ))}
        {from === "visitor" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              error={problem("contactName", "اكتب الاسم.", "Write the name.")}
              label={p("اسم الزائر", "Visitor's name")}
              maxLength={120}
              name="contactName"
              onChange={(e) => write({ contactName: e.target.value })}
              required
              value={draft.contactName}
            />
            {fieldShown(layout, "contactPhone") && (
              <TextField
                dir="ltr"
                error={problem(
                  "contactPhone",
                  "اكتب الهاتف مع رمز الدولة، مثل +249912345678.",
                  "Write the phone with its country code, such as +249912345678.",
                )}
                inputMode="tel"
                label={p("هاتف الزائر", "Visitor's phone")}
                maxLength={30}
                name="contactPhone"
                onChange={(e) => write({ contactPhone: e.target.value })}
                required={fieldRequired(layout, "contactPhone")}
                value={draft.contactPhone}
              />
            )}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label={p("النوع", "Kind")}
            name="kind"
            onChange={(e) => write({ kind: e.target.value as Kind })}
            required
            value={draft.kind}
          >
            {KIND_KEYS.map((key) => (
              <option key={key} value={key}>
                {say(KINDS[key], isArabic)}
              </option>
            ))}
          </SelectField>
          <SelectField
            error={problem(
              "category",
              "اختر التصنيف.",
              "Choose what it is about.",
            )}
            label={p("عن ماذا", "What it is about")}
            name="category"
            onChange={(e) => write({ category: e.target.value as Category })}
            required
            value={draft.category}
          >
            <option value="">{p("اختر", "Choose")}</option>
            {CATEGORY_KEYS.map((key) => (
              <option key={key} value={key}>
                {say(CATEGORIES[key], isArabic)}
              </option>
            ))}
          </SelectField>
        </div>
        <TextAreaField
          error={problem(
            "details",
            "اكتب ما قاله صاحبها.",
            "Write what they said.",
          )}
          helpText={p(
            "بكلمات صاحبها قدر الإمكان، ولا تُعدّل بعد الحفظ.",
            "In their own words as far as you can. It is not edited after saving.",
          )}
          label={p("التفاصيل", "Details")}
          maxLength={2000}
          name="details"
          onChange={(e) => write({ details: e.target.value })}
          required
          value={draft.details}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label={p("الأولوية", "Priority")}
            name="priority"
            onChange={(e) => write({ priority: e.target.value as Priority })}
            value={draft.priority}
          >
            <option value="NORMAL">{p("عادية", "Normal")}</option>
            <option value="URGENT">{p("عاجلة", "Urgent")}</option>
          </SelectField>
          {fieldShown(layout, "dueOn") && (
            <TextField
              error={problem(
                "dueOn",
                "اختر يوماً لم يمضِ.",
                "Choose a day that has not passed.",
              )}
              label={p("موعد الرد", "Answer by")}
              min={isoDay(new Date())}
              name="dueOn"
              onChange={(e) => write({ dueOn: e.target.value })}
              required={fieldRequired(layout, "dueOn")}
              type="date"
              value={draft.dueOn}
            />
          )}
          {fieldShown(layout, "aboutStaff") && (
            <SelectField
              error={problem(
                "aboutUserId",
                "اختر الموظف المعني.",
                "Choose the staff member it is about.",
              )}
              helpText={p(
                "لا يرى الموظف هذه الملاحظة.",
                "They will not see this case.",
              )}
              label={p("الموظف المعني", "Staff member concerned")}
              name="aboutStaff"
              onChange={(e) =>
                write({
                  aboutUserId: e.target.value,
                  ...(e.target.value === draft.assignedToId
                    ? { assignedToId: "" }
                    : {}),
                })
              }
              required={aboutRequired}
              value={draft.aboutUserId}
            >
              <option value="">{p("لا أحد", "Nobody")}</option>
              {others.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </SelectField>
          )}
          {fieldShown(layout, "assignee") && handlers.length > 0 && (
            <SelectField
              error={problem(
                "assignedToId",
                "اختر المسؤول.",
                "Choose who handles it.",
              )}
              label={p("المسؤول عن المتابعة", "Who handles it")}
              name="assignee"
              onChange={(e) => write({ assignedToId: e.target.value })}
              required={canManage && fieldRequired(layout, "assignee")}
              value={draft.assignedToId}
            >
              <option value="">{p("لم يُحدد", "Not chosen yet")}</option>
              {handlers.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.id === me ? p("أنا", "Me") : one.name}
                </option>
              ))}
            </SelectField>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ", "Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
