import { ApiError } from "../../api/client";
import { formatDate, formatTime } from "../../shared/formatters";
import type { WhatsappMessage } from "./whatsappTypes";

// WA-010: the shapes of the /whatsapp/inbox routes, with the words the screens share. Shapes follow docs/openapi.json.

export type InboxView = "waiting" | "mine" | "open" | "closed";
export type InboxKind =
  | "TEXT"
  | "IMAGE"
  | "VIDEO"
  | "AUDIO"
  | "DOCUMENT"
  | "STICKER"
  | "LOCATION"
  | "CONTACT"
  | "OTHER";
export type InboxPerson = { id: string; name: string };

export type InboxConversation = {
  id: string;
  phone: string;
  name: string | null;
  member: { id: string; fullName: string; memberNo: number } | null;
  lead: { id: string; fullName: string; status: string } | null;
  account: { id: string; label: string };
  branchId: string | null;
  status: "OPEN" | "CLOSED";
  assignedTo: InboxPerson | null;
  waitingSince: string | null;
  late: boolean;
  lastMessage: {
    at: string;
    fromUs: boolean;
    kind: InboxKind;
    text: string | null;
  };
};
export type InboxList = {
  enabled: boolean;
  counts: { waiting: number; mine: number; open: number };
  items: InboxConversation[];
  page: number;
  hasMore: boolean;
};
export type InboxMessage = {
  id: string;
  at: string;
  fromUs: boolean;
  kind: InboxKind;
  text: string | null;
  sent: {
    status: WhatsappMessage["status"];
    reason: string | null;
    source: WhatsappMessage["source"];
    by: InboxPerson | null;
  } | null;
};
export type InboxThreadData = {
  conversation: InboxConversation;
  messages: InboxMessage[];
  hasMore: boolean;
  retentionDays: number;
  sending: {
    connected: boolean;
    sentToday: number;
    dailyLimit: number;
    block: "STOPPED" | "NO_CONSENT" | null;
  };
  can: { reply: boolean; move: boolean };
  staff: InboxPerson[];
  texts: { id: string; name: string; text: string }[];
};
export type InboxSettings = {
  enabled: boolean;
  retentionDays: number;
  replyMinutes: number;
  conversations: number;
};

type Label = { ar: string; en: string };
const say = (words: Label, isArabic: boolean): string =>
  isArabic ? words.ar : words.en;
const localeOf = (isArabic: boolean) => (isArabic ? "ar-EG" : "en-GB");

/** What stands in the place of something that is not a text: the inbox keeps its kind, never the file. */
const KINDS: Record<Exclude<InboxKind, "TEXT">, Label> = {
  IMAGE: { ar: "صورة", en: "Picture" },
  VIDEO: { ar: "فيديو", en: "Video" },
  AUDIO: { ar: "تسجيل صوتي", en: "Voice message" },
  DOCUMENT: { ar: "ملف", en: "File" },
  STICKER: { ar: "ملصق", en: "Sticker" },
  LOCATION: { ar: "موقع", en: "Location" },
  CONTACT: { ar: "جهة اتصال", en: "Contact card" },
  OTHER: { ar: "رسالة من نوع آخر", en: "Another kind of message" },
};
export const kindName = (kind: InboxKind, isArabic: boolean): string | null =>
  kind === "TEXT" ? null : say(KINDS[kind], isArabic);

/** One line for the list: who wrote last, and what. */
export function lastLine(
  last: InboxConversation["lastMessage"],
  isArabic: boolean,
): string {
  const kind = kindName(last.kind, isArabic);
  const words = [kind, last.text].filter(Boolean).join(": ");
  return last.fromUs ? `${isArabic ? "النادي" : "Club"}: ${words}` : words;
}

export const contactName = (one: InboxConversation): string =>
  one.name ?? one.phone;

/** Today's are told by the hour, the others by the day. */
export function whenText(at: string, isArabic: boolean, now: Date): string {
  const day = (value: string | Date) => new Date(value).toDateString();
  return day(at) === day(now)
    ? formatTime(at, localeOf(isArabic))
    : formatDate(at, localeOf(isArabic));
}
export const dayText = (at: string, isArabic: boolean): string =>
  formatDate(at, localeOf(isArabic));
export const hourText = (at: string, isArabic: boolean): string =>
  formatTime(at, localeOf(isArabic));

/** What was seen before with what came now, each message once, the oldest first. The newest answer wins. */
export function mergeMessages(
  seen: readonly InboxMessage[],
  found: readonly InboxMessage[],
): InboxMessage[] {
  const all = new Map(seen.map((one) => [one.id, one]));
  for (const one of found) all.set(one.id, one);
  return [...all.values()].sort(
    (a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id),
  );
}

const REFUSALS: readonly (readonly [start: string, arabic: string])[] = [
  ["This contact stopped", "أوقف صاحب الرقم رسائل النادي، فلا يمكن الرد عليه."],
  [
    "This contact never agreed",
    "مضى أكثر من 24 ساعة على آخر رسالة منه ولم يسجّل موافقته على الرسائل.",
  ],
  [
    "The number of this conversation",
    "أُزيل رقم النادي الذي وصلت إليه المحادثة.",
  ],
  ["Conversation not found", "هذه المحادثة لم تعد موجودة."],
  [
    "A conversation can only be given",
    "تُسند المحادثة إلى موظف نشط يرد على رسائل هذا الفرع.",
  ],
  [
    "The conversation follows",
    "تتبع المحادثة فرع العضو أو العميل المحتمل، فلا تُنقل وحدها.",
  ],
  ["Moving a conversation", "لا تملك صلاحية الرد في الفرع الذي اخترته."],
  ["Answering this conversation", "لا تملك صلاحية الرد على هذه المحادثة."],
  ["Branch not found", "الفرع غير موجود أو متوقف."],
];

export function inboxError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}
