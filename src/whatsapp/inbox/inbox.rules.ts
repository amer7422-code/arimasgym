// WA-010: what the inbox keeps of a message, and when somebody is waiting for an answer. Nothing here reads the database.

export const INBOX_KINDS = [
  "TEXT",
  "IMAGE",
  "VIDEO",
  "AUDIO",
  "DOCUMENT",
  "STICKER",
  "LOCATION",
  "CONTACT",
  "OTHER",
] as const;
export type InboxKind = (typeof INBOX_KINDS)[number];

export const DEFAULT_INBOX = {
  enabled: false,
  retentionDays: 90,
  replyMinutes: 60,
} as const;
/** Without a recorded consent, somebody who wrote can be answered for this long. */
export const ANSWER_HOURS = 24;
export const MOST_TEXT = 4096;
const LAST_TEXT = 200;
const NAME = 80;

type Content = Record<string, unknown>;
const isContent = (value: unknown): value is Content =>
  typeof value === "object" && value !== null;

/** What WhatsApp wraps another message in: disappearing messages, view-once ones, files with a caption. */
const WRAPPERS = [
  "ephemeralMessage",
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "documentWithCaptionMessage",
] as const;
const MEDIA: readonly [key: string, kind: InboxKind][] = [
  ["imageMessage", "IMAGE"],
  ["videoMessage", "VIDEO"],
  ["ptvMessage", "VIDEO"],
  ["audioMessage", "AUDIO"],
  ["documentMessage", "DOCUMENT"],
  ["stickerMessage", "STICKER"],
  ["locationMessage", "LOCATION"],
  ["liveLocationMessage", "LOCATION"],
  ["contactMessage", "CONTACT"],
  ["contactsArrayMessage", "CONTACT"],
];
/** An answer that somebody tapped, or a question they can tap an answer to. */
const OTHERS = [
  "buttonsResponseMessage",
  "listResponseMessage",
  "templateButtonReplyMessage",
  "pollCreationMessage",
  "pollCreationMessageV3",
  "eventMessage",
  "orderMessage",
  "productMessage",
] as const;

const wordsOf = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;

/**
 * The kind of a message and its words, from WhatsApp's own shape. Null for what nobody wrote: a reaction, a deletion, the
 * keys and receipts that the phones exchange. A file is never read, only what was written under it.
 */
export function contentOf(
  message: unknown,
): { kind: InboxKind; text: string | null } | null {
  let content = message;
  for (let depth = 0; depth < 4 && isContent(content); depth += 1) {
    const outer: Content = content;
    const wrapper = WRAPPERS.find((key) => isContent(outer[key]));
    if (!wrapper) break;
    content = (outer[wrapper] as Content).message;
  }
  if (!isContent(content)) return null;
  const plain = content;
  const text =
    wordsOf(plain.conversation) ??
    (isContent(plain.extendedTextMessage)
      ? wordsOf(plain.extendedTextMessage.text)
      : null);
  if (text !== null) return { kind: "TEXT", text };
  for (const [key, kind] of MEDIA) {
    const media = plain[key];
    if (isContent(media)) return { kind, text: wordsOf(media.caption) };
  }
  return OTHERS.some((key) => isContent(plain[key]))
    ? { kind: "OTHER", text: null }
    : null;
}

/** WhatsApp gives seconds, as a number or as a 64-bit object. Null when it is neither. */
export function momentOf(timestamp: unknown): Date | null {
  const seconds = Number(
    isContent(timestamp) && typeof timestamp.toNumber === "function"
      ? (timestamp.toNumber as () => number)()
      : timestamp,
  );
  return Number.isFinite(seconds) && seconds > 0
    ? new Date(seconds * 1000)
    : null;
}

/** The start of a message for the list, on one line. */
export const firstWords = (text: string | null): string | null =>
  text === null
    ? null
    : [...text.replace(/\s+/g, " ").trim()].slice(0, LAST_TEXT).join("");

export const shortName = (name: string | null | undefined): string | null => {
  const words = name?.replace(/\s+/g, " ").trim();
  return words ? [...words].slice(0, NAME).join("") : null;
};

/** Whether somebody has waited longer for an answer than the club wants. */
export const isLate = (
  waitingSince: Date | null,
  replyMinutes: number,
  now: Date,
): boolean =>
  waitingSince !== null &&
  now.getTime() - waitingSince.getTime() >= replyMinutes * 60_000;

/** Why an answer cannot be sent to this contact now; null when it can. */
export function answerBlock(
  consent: { granted: boolean; consentId: string | null },
  lastInboundAt: Date | null,
  now: Date,
): "STOPPED" | "NO_CONSENT" | null {
  if (consent.granted) return null;
  // A recorded refusal: they sent a stop word, or staff wrote down that they want no messages.
  if (consent.consentId) return "STOPPED";
  return lastInboundAt !== null &&
    now.getTime() - lastInboundAt.getTime() < ANSWER_HOURS * 3_600_000
    ? null
    : "NO_CONSENT";
}
