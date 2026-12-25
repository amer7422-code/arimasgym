import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  fieldRequired,
  fieldShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import {
  Button,
  SelectField,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { SearchField } from "../../shared/ui/SearchField";
import { Monogram } from "../../shared/ui/Shapes";
import { isoDay, query } from "../hr/hrShared";
import { send, stepKeys } from "../inventory/inventoryShared";
import LinesEditor from "./LinesEditor";
import { linesOk } from "./TemplateEditor";
import {
  daysText,
  endOfWeeks,
  fitnessError,
  linesToSend,
  toDraft,
  type DraftLine,
  type Exercise,
  type Kind,
  type Meal,
  type MemberPlans,
  type Page,
  type Plan,
  type Template,
  type TemplateSummary,
} from "./fitnessShared";

// FIT-PLANS-01: writes a member's plan, from a template or line by line, or changes the running one. Whoever may read
// the member's health profile sees the injuries and allergies while writing. A running plan of the same kind ends only
// after the writer agrees to it.
type MemberName = { id: string; fullName: string };
type MemberHit = MemberName & { memberNo: number };
type Props = {
  kind: Kind;
  plan: Plan | null;
  member: MemberName | null;
  branchId: string;
  library: readonly (Exercise | Meal)[];
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (plan: Plan) => void;
};

export default function PlanEditor({
  kind,
  plan,
  member,
  branchId,
  library,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [keyFor] = useState(stepKeys);
  const [who, setWho] = useState<MemberName | null>(plan?.member ?? member);
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [draft, setDraft] = useState({
    name: plan?.name ?? "",
    goal: plan?.goal ?? "",
    note: plan?.note ?? "",
    days: plan?.days ?? (kind === "WORKOUT" ? 3 : 1),
    startsOn: plan?.startsOn ?? isoDay(new Date()),
    endsOn: plan?.endsOn ?? "",
  });
  const [lines, setLines] = useState<DraftLine[]>(() =>
    toDraft(plan?.lines ?? []),
  );
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (plan) return;
    let active = true;
    apiRequest<TemplateSummary[]>(`/fitness/templates${query({ kind })}`)
      .then((list) => {
        if (active) setTemplates(list.filter((t) => t.isActive));
      })
      .catch(() => {
        // Without the list the plan can still be written line by line.
        if (active) setTemplates([]);
      });
    return () => {
      active = false;
    };
  }, [kind, plan]);

  async function pickTemplate(id: string) {
    setTemplateId(id);
    if (!id) return;
    setError(null);
    try {
      const t = await apiRequest<Template>(
        `/fitness/templates/${encodeURIComponent(id)}`,
      );
      setDraft((d) => ({
        ...d,
        name: t.name,
        goal: t.goal ?? "",
        note: t.note ?? "",
        days: t.days,
        endsOn: endOfWeeks(d.startsOn, t.weeks),
      }));
      setLines(toDraft(t.lines));
    } catch (reason) {
      setTemplateId("");
      setError(
        fitnessError(
          reason,
          isArabic,
          p("تعذر فتح القالب.", "Could not open the template."),
        ),
      );
    }
  }

  const kept = lines.filter((l) => l.dayNo <= draft.days);
  const missing = {
    member: !who,
    name: draft.name.trim().length < 2,
    goal: fieldRequired(layout, "goal") && !draft.goal.trim(),
    note: fieldRequired(layout, "note") && !draft.note.trim(),
    startsOn: !draft.startsOn,
    endsOn: fieldRequired(layout, "endsOn")
      ? !draft.endsOn || draft.endsOn < draft.startsOn
      : draft.endsOn !== "" && draft.endsOn < draft.startsOn,
    lines: kept.length === 0,
  };

  // Whether a plan of this kind is running, so its end is agreed to before the new one is sent.
  async function agreesToReplace(memberId: string): Promise<boolean | null> {
    const mine = await apiRequest<MemberPlans>(
      `/members/${encodeURIComponent(memberId)}/fitness-plans`,
    );
    const running = mine.plans.find(
      (x) => x.kind === kind && x.state !== "ENDED",
    );
    if (!running) return false;
    const yes = await askConfirm({
      title: p("إنهاء الخطة الجارية؟", "End the running plan?"),
      message: p(
        `للعضو خطة «${running.name}». تنتهي الآن وتبقى في السجل، وتبدأ الخطة الجديدة.`,
        `The member has "${running.name}". It ends now, stays in the history, and the new plan takes its place.`,
      ),
      confirmLabel: p("إنهاؤها وحفظ الجديدة", "End it and save the new one"),
    });
    return yes ? true : null;
  }

  async function save() {
    setChecked(true);
    if (Object.values(missing).some(Boolean) || !linesOk(kept) || saving)
      return;
    setSaving(true);
    setError(null);
    const body = {
      name: draft.name.trim(),
      goal: draft.goal.trim() || null,
      note: draft.note.trim() || null,
      days: draft.days,
      startsOn: draft.startsOn,
      endsOn: draft.endsOn || null,
      lines: linesToSend(kind, draft.days, lines),
    };
    try {
      if (plan) {
        onSaved(
          await apiRequest<Plan>(
            `/fitness/plans/${encodeURIComponent(plan.id)}`,
            { method: "PUT", body },
          ),
        );
        return;
      }
      const memberId = (who as MemberName).id;
      const replace = await agreesToReplace(memberId);
      if (replace === null) return;
      const fresh = {
        memberId,
        kind,
        ...body,
        templateId: templateId || null,
        replace,
      };
      onSaved(await send<Plan>("/fitness/plans", fresh, keyFor("plan", fresh)));
    } catch (reason) {
      setError(
        fitnessError(
          reason,
          isArabic,
          p("تعذر حفظ الخطة.", "Could not save the plan."),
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
        plan
          ? p(
              `تعديل خطة ${plan.member.fullName}`,
              `Edit ${plan.member.fullName}'s plan`,
            )
          : kind === "WORKOUT"
            ? p("خطة تمارين جديدة", "New workout plan")
            : p("خطة تغذية جديدة", "New nutrition plan")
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
        {who ? (
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-3 font-bold">
              <Monogram name={who.fullName} size="sm" />
              {who.fullName}
            </p>
            {!plan && !member && (
              <Button onClick={() => setWho(null)} size="sm" variant="tertiary">
                {p("عضو آخر", "Another member")}
              </Button>
            )}
          </div>
        ) : (
          <MemberSearch
            branchId={branchId}
            isArabic={isArabic}
            missing={checked}
            onPick={setWho}
          />
        )}
        {who && auth.hasPermission("member.health.read") && (
          <HealthNotice
            isArabic={isArabic}
            key={who.id}
            kind={kind}
            memberId={who.id}
          />
        )}
        {!plan && templates.length > 0 && (
          <SelectField
            helpText={p(
              "يملأ الخطة، ثم عدّل عليها ما يناسب العضو.",
              "It fills the plan in; then change what suits the member.",
            )}
            label={p("ابدأ من قالب", "Start from a template")}
            name="template"
            onChange={(e) => void pickTemplate(e.target.value)}
            value={templateId}
          >
            <option value="">{p("بلا قالب", "No template")}</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {daysText(t.days, isArabic)}
              </option>
            ))}
          </SelectField>
        )}
        <TextField
          error={
            checked && missing.name
              ? p("اكتب اسم الخطة.", "Write the plan's name.")
              : undefined
          }
          label={p("اسم الخطة", "Plan name")}
          maxLength={120}
          name="name"
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          required
          value={draft.name}
        />
        {fieldShown(layout, "goal") && (
          <TextField
            error={
              checked && missing.goal
                ? p("اكتب هدف الخطة.", "Write the plan's goal.")
                : undefined
            }
            label={p("الهدف", "Goal")}
            maxLength={160}
            name="goal"
            onChange={(e) => setDraft((d) => ({ ...d, goal: e.target.value }))}
            required={fieldRequired(layout, "goal")}
            value={draft.goal}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-3">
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
              checked && missing.startsOn
                ? p("اختر يوم البداية.", "Choose the first day.")
                : undefined
            }
            label={p("تبدأ في", "Starts on")}
            name="startsOn"
            onChange={(e) =>
              setDraft((d) => ({ ...d, startsOn: e.target.value }))
            }
            required
            type="date"
            value={draft.startsOn}
          />
          {fieldShown(layout, "endsOn") && (
            <TextField
              error={
                checked && missing.endsOn
                  ? p(
                      "اختر يوماً بعد البداية.",
                      "Choose a day after the first one.",
                    )
                  : undefined
              }
              label={p("آخر يوم", "Last day")}
              min={draft.startsOn}
              name="endsOn"
              onChange={(e) =>
                setDraft((d) => ({ ...d, endsOn: e.target.value }))
              }
              required={fieldRequired(layout, "endsOn")}
              type="date"
              value={draft.endsOn}
            />
          )}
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
        {checked && missing.lines && (
          <p className="text-sm text-rose-700" role="alert">
            {p("أضف سطراً واحداً على الأقل.", "Add at least one line.")}
          </p>
        )}
        {fieldShown(layout, "note") && (
          <TextAreaField
            error={
              checked && missing.note
                ? p("اكتب ملاحظة للعضو.", "Write a note for the member.")
                : undefined
            }
            label={p("ملاحظة للعضو", "Note for the member")}
            maxLength={2000}
            name="note"
            onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
            required={fieldRequired(layout, "note")}
            value={draft.note}
          />
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ الخطة", "Save the plan")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function MemberSearch({
  branchId,
  isArabic,
  missing,
  onPick,
}: {
  branchId: string;
  isArabic: boolean;
  missing: boolean;
  onPick: (member: MemberName) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [search, setSearch] = useState("");
  const [hits, setHits] = useState<MemberHit[] | null>(null);
  useEffect(() => {
    const words = search.trim();
    if (words.length < 2) {
      setHits(null);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      apiRequest<Page<MemberHit>>(
        `/members${query({ branchId, q: words, page: "1", pageSize: "8" })}`,
      )
        .then((page) => {
          if (active) setHits(page.items);
        })
        .catch(() => {
          if (active) setHits([]);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [branchId, search]);

  return (
    <div className="space-y-2">
      <SearchField
        clearLabel={p("مسح البحث", "Clear the search")}
        label={p("العضو", "Member")}
        onChange={setSearch}
        placeholder={p("الاسم أو رقم العضوية", "Name or member number")}
        showLabel
        value={search}
      />
      {hits === null && missing && (
        <p className="text-sm text-rose-700" role="alert">
          {p("اختر العضو.", "Choose the member.")}
        </p>
      )}
      {hits?.length === 0 && (
        <p className="text-sm text-slate-500">
          {p("لا عضو بهذا الاسم في الفرع.", "No such member at this branch.")}
        </p>
      )}
      <ul className="space-y-1">
        {(hits ?? []).map((hit) => (
          <li key={hit.id}>
            <button
              className="flex w-full items-center gap-3 rounded-xl p-2 text-start text-sm font-bold hover:bg-slate-50"
              onClick={() => onPick({ id: hit.id, fullName: hit.fullName })}
              type="button"
            >
              <Monogram name={hit.fullName} size="sm" />
              {hit.fullName}
              <span className="text-slate-500">#{hit.memberNo}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

type Health = {
  injuries: string | null;
  medicalConditions: string | null;
  allergies: string | null;
  doctorClearance: boolean | null;
};

/** What the health profile says that this kind of plan has to respect. Says nothing when there is nothing to say. */
function HealthNotice({
  kind,
  memberId,
  isArabic,
}: {
  kind: Kind;
  memberId: string;
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    let active = true;
    apiRequest<Health>(
      `/members/${encodeURIComponent(memberId)}/health-profile`,
    )
      .then((answer) => {
        if (active) setHealth(answer);
      })
      .catch(() => {
        // The plan can be written without it; the profile itself says why it could not open.
        if (active) setHealth(null);
      });
    return () => {
      active = false;
    };
  }, [memberId]);
  if (!health) return null;
  const facts: [label: string, value: string | null][] = [
    kind === "WORKOUT"
      ? [p("إصابات", "Injuries"), health.injuries]
      : [p("حساسية", "Allergies"), health.allergies],
    [p("حالات صحية", "Health conditions"), health.medicalConditions],
  ];
  const known = facts.filter(([, value]) => value);
  if (known.length === 0 && health.doctorClearance !== false) return null;
  return (
    <div className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
      <p className="font-bold">
        {p("راعِ في الخطة", "Keep in mind for this plan")}
      </p>
      <ul className="mt-1 space-y-1">
        {known.map(([label, value]) => (
          <li key={label}>
            {label}: {value}
          </li>
        ))}
        {health.doctorClearance === false && (
          <li>{p("لا يوجد إذن طبيب.", "There is no doctor's clearance.")}</li>
        )}
      </ul>
    </div>
  );
}
