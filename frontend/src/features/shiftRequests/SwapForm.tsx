import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  fieldRequired,
  fieldShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button, SelectField, TextAreaField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
} from "../../shared/ui/Primitives";
import AppIcon from "../../shared/ui/AppIcon";
import { query } from "../hr/hrShared";
import { send, stepKeys } from "../inventory/inventoryShared";
import {
  OBSTACLES,
  reasonMissing,
  requestError,
  say,
  shiftChoice,
  shiftText,
  swapKindsShown,
  type MyShift,
  type Swap,
  type SwapColleagues,
  type SwapKind,
} from "./shiftRequestsShared";

// SHIFT-SWAP-01: asks a colleague to exchange a shift or to cover it. The list comes from the server with only the
// shifts that both can really exchange, so what is chosen here is not refused later for a clash.
type Props = {
  shift: MyShift;
  timeZone: string;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (swap: Swap) => void;
};

export default function SwapForm({
  shift,
  timeZone,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [keyFor] = useState(stepKeys);
  const kinds = swapKindsShown(layout);
  const [kind, setKind] = useState<SwapKind>(kinds[0] ?? "SWAP");
  const [found, setFound] = useState<SwapColleagues | null>(null);
  const [colleagueId, setColleagueId] = useState("");
  const [theirShiftId, setTheirShiftId] = useState("");
  const [reason, setReason] = useState("");
  const [refused, setRefused] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let active = true;
    apiRequest<SwapColleagues>(
      `/hr/shift-requests/colleagues${query({ shiftId: shift.id })}`,
    )
      .then((answer) => {
        if (active) setFound(answer);
      })
      .catch((failed: unknown) => {
        if (active)
          setError(
            requestError(
              failed,
              isArabic,
              isArabic
                ? "تعذر تحميل الزملاء."
                : "Could not load the colleagues.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [shift.id, isArabic]);

  // A refused save takes the person to the first field that is missing, which may be out of sight on a phone.
  useEffect(() => {
    if (refused > 0)
      form.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
  }, [refused]);

  const colleagues = found?.colleagues ?? [];
  const listed =
    kind === "SWAP"
      ? colleagues.filter((one) => one.shifts.length > 0)
      : colleagues;
  const colleague = listed.find((one) => one.employeeProfileId === colleagueId);
  const theirShift = colleague?.shifts.find((one) => one.id === theirShiftId);
  const missing = {
    colleague: !colleague,
    theirShift: kind === "SWAP" && !theirShiftId,
    reason: reasonMissing(layout, reason),
  };
  const problem = (key: keyof typeof missing, ar: string, en: string) =>
    refused > 0 && missing[key] ? p(ar, en) : undefined;

  function choose(next: SwapKind) {
    setKind(next);
    setColleagueId("");
    setTheirShiftId("");
    setRefused(0);
  }

  async function save() {
    if (saving) return;
    if (Object.values(missing).some(Boolean)) {
      setRefused((times) => times + 1);
      return;
    }
    setSaving(true);
    setError(null);
    const body = {
      shiftId: shift.id,
      colleagueId,
      colleagueShiftId: kind === "SWAP" ? theirShiftId : null,
      reason: reason.trim() || null,
    };
    try {
      onSaved(await send<Swap>("/hr/shift-swaps", body, keyFor("swap", body)));
    } catch (failed) {
      setError(
        requestError(
          failed,
          isArabic,
          p("تعذر إرسال الطلب.", "Could not send the request."),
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
      title={p("تبديل الوردية", "Swap the shift")}
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        ref={form}
      >
        <p className="rounded-2xl bg-slate-50 p-3 text-sm font-bold">
          {shiftText(shift, timeZone, isArabic)}
        </p>
        {kinds.length > 1 && (
          <div
            aria-label={p("نوع الطلب", "Kind of request")}
            className="view-switch flex w-fit flex-wrap rounded-lg border border-slate-200 p-1"
            role="group"
          >
            {kinds.map((one) => (
              <button
                aria-pressed={kind === one}
                className={`rounded-md px-3 py-1 text-xs font-bold ${kind === one ? "bg-slate-900 text-white" : "text-slate-600"}`}
                key={one}
                onClick={() => choose(one)}
                type="button"
              >
                {one === "SWAP"
                  ? p("وردية بوردية", "A shift for a shift")
                  : p("زميل يغطيها", "A colleague covers it")}
              </button>
            ))}
          </div>
        )}
        {error && <InlineAlert message={error} />}
        {!found && !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
        )}
        {found && listed.length === 0 && (
          <EmptyState
            description={
              kind === "SWAP"
                ? p(
                    "لا وردية لزميل تناسبك وتناسبه في الأسابيع الأربعة القادمة.",
                    "No colleague has a shift that suits you both in the next four weeks.",
                  )
                : p(
                    "لا زميل آخر يعمل في هذا الفرع ذلك اليوم.",
                    "No other colleague works at this branch that day.",
                  )
            }
            icon={<AppIcon name="shiftRequests" variant="tile" />}
            title={p("لا أحد يمكن سؤاله", "Nobody to ask")}
          />
        )}
        {listed.length > 0 && (
          <>
            <SelectField
              error={problem(
                "colleague",
                "اختر الزميل.",
                "Choose the colleague.",
              )}
              label={p("الزميل", "Colleague")}
              name="colleague"
              onChange={(e) => {
                setColleagueId(e.target.value);
                setTheirShiftId("");
              }}
              required
              value={colleagueId}
            >
              <option value="">
                {p("اختر زميلاً…", "Choose a colleague…")}
              </option>
              {listed.map((one) => {
                const why = kind === "COVER" ? one.obstacle : null;
                return (
                  <option
                    disabled={why !== null}
                    key={one.employeeProfileId}
                    value={one.employeeProfileId}
                  >
                    {why
                      ? `${one.fullName} (${say(OBSTACLES[why], isArabic)})`
                      : one.fullName}
                  </option>
                );
              })}
            </SelectField>
            {kind === "SWAP" && colleague && (
              <SelectField
                error={problem(
                  "theirShift",
                  "اختر الوردية التي ستأخذها.",
                  "Choose the shift you take.",
                )}
                helpText={
                  theirShift && shiftText(theirShift, timeZone, isArabic)
                }
                label={p("الوردية التي تأخذها", "The shift you take")}
                name="colleagueShift"
                onChange={(e) => setTheirShiftId(e.target.value)}
                required
                value={theirShiftId}
              >
                <option value="">{p("اختر وردية…", "Choose a shift…")}</option>
                {colleague.shifts.map((one) => (
                  <option key={one.id} value={one.id}>
                    {shiftChoice(one, timeZone, isArabic)}
                  </option>
                ))}
              </SelectField>
            )}
            {fieldShown(layout, "reason") && (
              <TextAreaField
                error={problem("reason", "اكتب السبب.", "Write the reason.")}
                helpText={p(
                  "يقرؤه الزميل والمدير.",
                  "The colleague and the manager read it.",
                )}
                label={p("السبب", "Reason")}
                maxLength={300}
                name="reason"
                onChange={(e) => setReason(e.target.value)}
                required={fieldRequired(layout, "reason")}
                value={reason}
              />
            )}
            <p className="text-sm text-slate-500">
              {p(
                "يصل الطلب إلى الزميل أولاً، ثم إلى المدير بعد موافقته. لا يتغير الجدول قبل ذلك.",
                "The colleague gets it first, then a manager once they agree. The plan does not change before that.",
              )}
            </p>
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button disabled={listed.length === 0} loading={saving} type="submit">
            {p("إرسال الطلب", "Send the request")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
