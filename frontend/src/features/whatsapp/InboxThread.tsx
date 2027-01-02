import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import {
  Button,
  SelectField,
  StatusBadge,
  TextAreaField,
} from "../../shared/ui/Controls";
import { BackArrow } from "../../shared/ui/DirectionIcons";
import { InlineAlert, LoadingState, Panel } from "../../shared/ui/Primitives";
import { Monogram } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { useLoaded } from "../followUp/useLoaded";
import InboxLeadForm from "./InboxLeadForm";
import {
  contactName,
  dayText,
  hourText,
  inboxError,
  kindName,
  mergeMessages,
  type InboxMessage,
  type InboxThreadData,
} from "./inboxShared";
import { MESSAGE_REASON_LABELS, MESSAGE_STATUS_LABELS } from "./whatsappTypes";

// WA-010: one conversation: what was written, the answer box, and who looks after it.

type Props = {
  id: string;
  isArabic: boolean;
  layout: ScreenLayout;
  /** Back to the list, on a phone. */
  onBack: () => void;
  onChanged: () => void;
};

export default function InboxThread({
  id,
  isArabic,
  layout,
  onBack,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const path = `/whatsapp/inbox/${encodeURIComponent(id)}`;
  const loaded = useLoaded<InboxThreadData>(
    path,
    isArabic,
    p("تعذر تحميل المحادثة.", "Could not load the conversation."),
    inboxError,
  );
  const data = loaded.data;
  // Everything read so far: the last messages come again with each refresh, the older ones are asked for once.
  const [seen, setSeen] = useState<InboxMessage[]>([]);
  // Null until somebody asked for older ones; until then the first answer says whether there are any.
  const [older, setOlder] = useState<boolean | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addsLead, setAddsLead] = useState(false);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (data) setSeen((before) => mergeMessages(before, data.messages));
  }, [data]);
  const newest = seen.at(-1)?.id;
  useEffect(() => {
    // The newest message is what somebody opens the conversation for.
    if (newest && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [newest]);

  async function run(
    work: () => Promise<unknown>,
    fallback: string,
  ): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await work();
      return true;
    } catch (reason) {
      setError(inboxError(reason, isArabic, fallback));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const change = async (body: object, done: string) => {
    const saved = await run(
      () => apiRequest<InboxThreadData>(path, { method: "PATCH", body }),
      p("تعذر حفظ التغيير.", "Could not save the change."),
    );
    if (!saved) return;
    if (done) notify(done, { tone: "success" });
    await loaded.reload();
    onChanged();
  };
  async function send(event: FormEvent) {
    event.preventDefault();
    const words = text.trim();
    if (!words) return;
    const sent = await run(
      () =>
        apiRequest<InboxThreadData>(`${path}/messages`, {
          method: "POST",
          body: { text: words },
        }),
      p("تعذر إرسال الرد.", "Could not send the answer."),
    );
    if (!sent) return;
    setText("");
    await loaded.reload();
    onChanged();
  }
  const showOlder = () =>
    run(
      async () => {
        const first = seen[0];
        if (!first) return;
        const answer = await apiRequest<InboxThreadData>(
          `${path}?before=${encodeURIComponent(first.at)}`,
        );
        setSeen((before) => mergeMessages(before, answer.messages));
        setOlder(answer.hasMore);
      },
      p("تعذر تحميل الرسائل الأقدم.", "Could not load the older messages."),
    );

  const back = (
    <Button
      aria-label={p("العودة إلى القائمة", "Back to the list")}
      className="lg:hidden"
      onClick={onBack}
      size="sm"
      variant="secondary"
    >
      <BackArrow />
    </Button>
  );
  if (loaded.error)
    return (
      <Panel className="flex flex-col items-start gap-4">
        {back}
        <InlineAlert message={loaded.error} />
      </Panel>
    );
  if (!data)
    return (
      <Panel>
        <LoadingState label={p("جارٍ تحميل المحادثة…", "Loading…")} />
      </Panel>
    );

  const { conversation: one, sending } = data;
  const messages = isShown(layout, "columns", "automatic")
    ? seen
    : seen.filter((message) => message.sent?.source !== "AUTOMATION");
  const name = contactName(one);
  const open = one.status === "OPEN";
  const canAddLead =
    !one.member &&
    !one.lead &&
    data.can.reply &&
    auth.branchId !== null &&
    auth.hasPermission("lead.manage") &&
    isShown(layout, "buttons", "addLead");
  const full = sending.sentToday >= sending.dailyLimit;

  return (
    <Panel className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 pb-4">
        {back}
        <Monogram id={one.phone} name={one.name ?? "#"} size="md" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-black">
            <bdi>{name}</bdi>
          </h2>
          <p className="text-sm text-slate-500">
            {one.name && <bdi dir="ltr">{one.phone}</bdi>}
            {one.member && (
              <>
                {" · "}
                {p("عضو رقم", "Member")} {one.member.memberNo}
              </>
            )}
            {one.lead && <> · {p("عميل محتمل", "Lead")}</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {one.member &&
            auth.hasPermission("member.read") &&
            isShown(layout, "columns", "memberFile") && (
              <a
                className="secondary-button"
                href={`#/members/${encodeURIComponent(one.member.id)}`}
              >
                {p("ملف العضو", "Member file")}
              </a>
            )}
          {one.lead && auth.hasPermission("lead.manage") && (
            <a className="secondary-button" href="#/leads">
              {p("العملاء المحتملون", "Leads")}
            </a>
          )}
          {canAddLead && (
            <Button
              onClick={() => setAddsLead(true)}
              size="sm"
              variant="secondary"
            >
              {p("إضافة عميل محتمل", "Add as a lead")}
            </Button>
          )}
          {data.can.reply && isShown(layout, "buttons", "close") && (
            <Button
              disabled={busy}
              onClick={() =>
                void change(
                  { status: open ? "CLOSED" : "OPEN" },
                  open
                    ? p("أُغلقت المحادثة.", "Conversation closed.")
                    : p("فُتحت المحادثة.", "Conversation opened."),
                )
              }
              size="sm"
              variant="secondary"
            >
              {open ? p("إغلاق المحادثة", "Close") : p("فتح المحادثة", "Open")}
            </Button>
          )}
        </div>
      </header>

      {data.can.reply && (
        <div className="grid gap-3 sm:grid-cols-2">
          {isShown(layout, "buttons", "assign") && (
            <SelectField
              disabled={busy}
              label={p("من يتابعها", "Looked after by")}
              onChange={(event) =>
                void change(
                  { assignedToId: event.target.value || null },
                  event.target.value
                    ? p("أُسندت المحادثة.", "Conversation given.")
                    : p("لم تعد مسندة لأحد.", "No longer given to anybody."),
                )
              }
              value={one.assignedTo?.id ?? ""}
            >
              <option value="">{p("كل الفريق", "The whole team")}</option>
              {one.assignedTo &&
                !data.staff.some((who) => who.id === one.assignedTo?.id) && (
                  <option value={one.assignedTo.id}>
                    {one.assignedTo.name}
                  </option>
                )}
              {data.staff.map((who) => (
                <option key={who.id} value={who.id}>
                  {who.name}
                </option>
              ))}
            </SelectField>
          )}
          {data.can.move && isShown(layout, "columns", "branch") && (
            <SelectField
              disabled={busy}
              label={p("الفرع", "Branch")}
              onChange={(event) => {
                if (event.target.value)
                  void change(
                    { branchId: event.target.value },
                    p("نُقلت المحادثة.", "Conversation moved."),
                  );
              }}
              value={one.branchId ?? ""}
            >
              {one.branchId === null && (
                <option value="">{p("غير معروف", "Not known")}</option>
              )}
              {auth.branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </SelectField>
          )}
        </div>
      )}

      <div
        aria-label={p("الرسائل", "Messages")}
        className="flex max-h-[28rem] flex-col gap-2 overflow-y-auto"
        ref={log}
        role="log"
        tabIndex={0}
      >
        {(older ?? data.hasMore) && (
          <Button
            className="self-center"
            disabled={busy}
            onClick={() => void showOlder()}
            size="sm"
            variant="secondary"
          >
            {p("رسائل أقدم", "Older messages")}
          </Button>
        )}
        {messages.map((message, index) => {
          const day = dayText(message.at, isArabic);
          const before = messages[index - 1];
          return (
            <Fragment key={message.id}>
              {(!before || dayText(before.at, isArabic) !== day) && (
                <p className="self-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                  {day}
                </p>
              )}
              <Bubble isArabic={isArabic} message={message} />
            </Fragment>
          );
        })}
      </div>
      <p className="text-xs text-slate-500">
        {p(
          `تُحذف الرسائل الواردة بعد ${data.retentionDays} يوماً. الصور والملفات تبقى على هاتف النادي.`,
          `What they write is deleted after ${data.retentionDays} days. Pictures and files stay on the club's phone.`,
        )}
      </p>

      {error && <InlineAlert message={error} />}
      {data.can.reply &&
        (sending.block ? (
          // Nothing went wrong: it is why there is no answer box here.
          <p
            className="rounded-xl bg-slate-100 p-4 text-sm text-slate-700"
            role="status"
          >
            {sending.block === "STOPPED"
              ? p(
                  "أوقف صاحب الرقم رسائل النادي، فلا يمكن الرد عليه.",
                  "This contact stopped the club's messages, so nobody can answer.",
                )
              : p(
                  "مضى أكثر من 24 ساعة على آخر رسالة منه ولم يسجّل موافقته. يمكن الرد عندما يكتب من جديد.",
                  "They last wrote more than 24 hours ago and never agreed to messages. You can answer once they write again.",
                )}
          </p>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={(e) => void send(e)}>
            {data.texts.length > 0 && isShown(layout, "buttons", "texts") && (
              <SelectField
                label={p("نص جاهز", "Ready text")}
                onChange={(event) => {
                  const chosen = data.texts.find(
                    (ready) => ready.id === event.target.value,
                  );
                  if (chosen) setText(chosen.text);
                }}
                value=""
              >
                <option value="">{p("اختر نصاً…", "Choose a text…")}</option>
                {data.texts.map((ready) => (
                  <option key={ready.id} value={ready.id}>
                    {ready.name}
                  </option>
                ))}
              </SelectField>
            )}
            <TextAreaField
              dir="auto"
              helpText={
                !sending.connected
                  ? p(
                      "رقم النادي غير متصل الآن. يخرج ردك وحده إن عاد الاتصال خلال يوم.",
                      "The club's number is not connected now. Your answer goes out by itself if it is back within a day.",
                    )
                  : full
                    ? p(
                        "بلغ هذا الرقم حده اليومي، فيخرج ردك غداً.",
                        "This number reached its daily limit, so your answer goes out tomorrow.",
                      )
                    : undefined
              }
              label={p("ردك", "Your answer")}
              maxLength={4096}
              onChange={(event) => setText(event.target.value)}
              rows={3}
              value={text}
            />
            <Button
              className="self-end"
              disabled={text.trim() === ""}
              loading={busy}
              type="submit"
            >
              {p("إرسال الرد", "Send the answer")}
            </Button>
          </form>
        ))}
      {addsLead && auth.branchId && (
        <InboxLeadForm
          branchId={one.branchId ?? auth.branchId}
          isArabic={isArabic}
          name={one.name ?? ""}
          onClose={() => setAddsLead(false)}
          onSaved={() => {
            setAddsLead(false);
            // Nothing to change: the server reads the branch of the new lead.
            void change({}, p("أُضيف العميل المحتمل.", "Lead added."));
          }}
          phone={one.phone}
        />
      )}
    </Panel>
  );
}

function Bubble({
  message,
  isArabic,
}: {
  message: InboxMessage;
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const kind = kindName(message.kind, isArabic);
  const { sent } = message;
  const status =
    sent && sent.status !== "SENT" ? MESSAGE_STATUS_LABELS[sent.status] : null;
  const reason = sent?.reason ? MESSAGE_REASON_LABELS[sent.reason] : undefined;
  const from = !message.fromUs
    ? null
    : !sent
      ? p("من هاتف النادي", "From the club's phone")
      : (sent.by?.name ?? p("رسالة تلقائية", "Automatic message"));
  return (
    <div
      className={`grid max-w-[85%] gap-1 rounded-2xl px-4 py-2 text-sm ${message.fromUs ? "self-end bg-emerald-50" : "self-start bg-slate-100"}`}
    >
      {kind && <span className="font-semibold">{kind}</span>}
      {message.text && (
        <span className="whitespace-pre-wrap wrap-anywhere" dir="auto">
          {message.text}
        </span>
      )}
      <span className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span className="sr-only">
          {message.fromUs ? p("من النادي", "From the club") : p("منه", "Them")}
        </span>
        {from && <span>{from}</span>}
        <span className="tabular-nums">{hourText(message.at, isArabic)}</span>
        {status && (
          <StatusBadge tone={status.tone}>
            {isArabic ? status.ar : status.en}
          </StatusBadge>
        )}
        {reason && <span>{isArabic ? reason.ar : reason.en}</span>}
      </span>
    </div>
  );
}
