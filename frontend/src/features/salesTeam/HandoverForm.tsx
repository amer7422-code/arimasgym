import { useState, type FormEvent } from "react";
import { apiRequest } from "../../api/client";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import { Button, CheckboxField, TextAreaField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import {
  movedText,
  nameOf,
  salesTeamError,
  type HandoverHolder,
  type HandoverPart,
  type HandoverReceiver,
} from "./salesTeamShared";

// SALES-TEAM-01: gives a seller's customers to one seller or more. What was sold and what was collected until today stays
// with whoever had it; the server counts it that way, and the form says so before anything moves.

type Props = {
  isArabic: boolean;
  branchId: string;
  holder: HandoverHolder;
  receivers: readonly HandoverReceiver[];
  onDone: () => void;
  onClose: () => void;
};

/** As many as the server shares one handover among. */
const MAX_RECEIVERS = 10;
const MIN_REASON = 3;
const MAX_REASON = 300;

export default function HandoverForm({
  isArabic,
  branchId,
  holder,
  receivers,
  onDone,
  onClose,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const from = nameOf(holder.person, isArabic);
  const has: Record<HandoverPart, number> = {
    SUBSCRIPTIONS: holder.subscriptions,
    LEADS: holder.openLeads,
    FOLLOW_UPS: holder.openFollowUps,
  };
  const choices: { part: HandoverPart; label: string }[] = [
    {
      part: "SUBSCRIPTIONS",
      label: p("الأعضاء واشتراكاتهم", "Members and their subscriptions"),
    },
    {
      part: "LEADS",
      label: p("العملاء المحتملون المفتوحون", "Open leads"),
    },
    {
      part: "FOLLOW_UPS",
      label: p("متابعات الأعضاء المفتوحة", "Open member follow-ups"),
    },
  ];
  const [parts, setParts] = useState<HandoverPart[]>(() =>
    choices.flatMap(({ part }) => (has[part] > 0 ? [part] : [])),
  );
  const [ticked, setTicked] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** What somebody cannot take of the chosen parts, or null. */
  const lacks = (one: HandoverReceiver): string | null => {
    if (parts.includes("LEADS") && !one.takesLeads)
      return p(
        "الدور لا يشمل العملاء المحتملين.",
        "Their role does not cover the leads.",
      );
    if (parts.includes("FOLLOW_UPS") && !one.takesFollowUps)
      return p(
        "الدور لا يشمل متابعات الأعضاء.",
        "Their role does not cover member follow-ups.",
      );
    return null;
  };
  const others = receivers.filter((one) => one.person.id !== holder.person.id);
  const chosen = others.filter(
    (one) => ticked.includes(one.person.id) && lacks(one) === null,
  );
  const flip = <T,>(list: readonly T[], one: T): T[] =>
    list.includes(one) ? list.filter((other) => other !== one) : [...list, one];
  const wrong = {
    parts: parts.length === 0,
    receivers: chosen.length === 0 || chosen.length > MAX_RECEIVERS,
    reason: reason.trim().length < MIN_REASON,
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    setChecked(true);
    if (saving || Object.values(wrong).some(Boolean)) return;
    const names = chosen.map((one) => nameOf(one.person, isArabic));
    const moved = movedText(
      {
        subscriptions: parts.includes("SUBSCRIPTIONS") ? has.SUBSCRIPTIONS : 0,
        leads: parts.includes("LEADS") ? has.LEADS : 0,
        followUps: parts.includes("FOLLOW_UPS") ? has.FOLLOW_UPS : 0,
      },
      isArabic,
    );
    const agreed = await askConfirm({
      title: p(`نقل عملاء ${from}؟`, `Hand over ${from}'s customers?`),
      message: p(
        `ينتقل: ${moved}. إلى: ${names.join("، ")}. لا يوجد زر يعيد كل شيء مرة واحدة.`,
        `Moving: ${moved}. To: ${names.join(", ")}. No single button puts it all back.`,
      ),
      confirmLabel: p("نقل العملاء", "Hand over"),
    });
    if (!agreed) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest("/sales-team/handover", {
        method: "POST",
        body: {
          branchId,
          fromUserId: holder.person.id,
          toUserIds: chosen.map((one) => one.person.id),
          parts,
          reason: reason.trim(),
        },
      });
      onDone();
    } catch (failure) {
      setError(
        salesTeamError(
          failure,
          isArabic,
          p("تعذر نقل العملاء.", "Could not hand over the customers."),
        ),
      );
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p(`نقل عملاء ${from}`, `Hand over ${from}'s customers`)}
    >
      <form
        className="space-y-5"
        noValidate
        onSubmit={(event) => void save(event)}
      >
        <p className="rounded-2xl bg-slate-50 p-3 text-sm leading-6 text-slate-600">
          {p(
            `مبيعات ${from} السابقة وعمولة ما حُصّل حتى الآن تبقى كما هي. ما يُحصّل بعد النقل يُحسب لمن يستلم.`,
            `What ${from} sold, and the commission on what was collected until now, stay as they are. What is collected afterwards counts for whoever takes over.`,
          )}
        </p>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-bold">
            {p("ما يُنقل", "What moves")}
          </legend>
          {choices
            .filter(({ part }) => has[part] > 0)
            .map(({ part, label }) => (
              <CheckboxField
                checked={parts.includes(part)}
                helpText={movedText(
                  {
                    subscriptions: part === "SUBSCRIPTIONS" ? has[part] : 0,
                    leads: part === "LEADS" ? has[part] : 0,
                    followUps: part === "FOLLOW_UPS" ? has[part] : 0,
                  },
                  isArabic,
                )}
                key={part}
                label={label}
                name={`part-${part}`}
                onChange={() => setParts((all) => flip(all, part))}
              />
            ))}
          {checked && wrong.parts && (
            <p className="text-xs font-medium text-danger" role="alert">
              {p("اختر ما يُنقل.", "Choose what moves.")}
            </p>
          )}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-bold">
            {p("من يستلم", "Who takes over")}
          </legend>
          {others.length === 0 && (
            <p className="text-sm text-slate-500">
              {p(
                "لا بائع آخر في هذا الفرع. أعطِ موظفاً صلاحية البيع من الأدوار أولاً.",
                "Nobody else sells at this branch. Let somebody sell from Roles first.",
              )}
            </p>
          )}
          {others.map((one) => {
            const missing = lacks(one);
            return (
              <CheckboxField
                checked={missing === null && ticked.includes(one.person.id)}
                disabled={missing !== null}
                helpText={missing ?? undefined}
                key={one.person.id}
                label={nameOf(one.person, isArabic)}
                name={`to-${one.person.id}`}
                onChange={() => setTicked((all) => flip(all, one.person.id))}
              />
            );
          })}
          {chosen.length > 1 && (
            <p className="text-xs text-slate-500">
              {p(
                "يُقسم العملاء بينهم بالتساوي، وكل ما يخص العميل الواحد ينتقل إلى شخص واحد.",
                "The customers are shared evenly, and everything of one customer goes to one person.",
              )}
            </p>
          )}
          {checked && wrong.receivers && (
            <p className="text-xs font-medium text-danger" role="alert">
              {chosen.length > MAX_RECEIVERS
                ? p(
                    `اختر ${MAX_RECEIVERS} أشخاص على الأكثر.`,
                    `Choose ${MAX_RECEIVERS} people at most.`,
                  )
                : p("اختر من يستلم العملاء.", "Choose who takes over.")}
            </p>
          )}
        </fieldset>
        <TextAreaField
          error={
            checked && wrong.reason
              ? p("اكتب سبب النقل.", "Write the reason.")
              : undefined
          }
          label={p("السبب", "Reason")}
          maxLength={MAX_REASON}
          name="reason"
          onChange={(event) => setReason(event.target.value)}
          required
          rows={2}
          value={reason}
        />
        {error && <InlineAlert message={error} />}
        <div className="flex flex-wrap gap-2">
          <Button disabled={others.length === 0} loading={saving} type="submit">
            {p("نقل العملاء", "Hand over")}
          </Button>
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
