import type {
  LeadStatus,
  WhatsappMessageSource,
  WhatsappMessageStatus,
} from "@prisma/client";
import type { InboxKind } from "./inbox.rules";

// WA-010.

export interface InboxPerson {
  id: string;
  name: string;
}

export interface InboxConversation {
  id: string;
  phone: string;
  /** The member's or the lead's name, else what the contact calls themself on WhatsApp. */
  name: string | null;
  member: { id: string; fullName: string; memberNo: number } | null;
  lead: { id: string; fullName: string; status: LeadStatus } | null;
  /** The club's number they wrote to. */
  account: { id: string; label: string };
  /** Null: nobody knows yet which branch they belong to, so everybody who reads the inbox sees it. */
  branchId: string | null;
  status: "OPEN" | "CLOSED";
  assignedTo: InboxPerson | null;
  /** The first message that nobody answered yet. */
  waitingSince: string | null;
  late: boolean;
  lastMessage: {
    at: string;
    fromUs: boolean;
    kind: InboxKind;
    text: string | null;
  };
}

export interface InboxListResponse {
  /** Off: nothing new is kept. What was kept before stays until its time is over. */
  enabled: boolean;
  counts: { waiting: number; mine: number; open: number };
  items: InboxConversation[];
  page: number;
  hasMore: boolean;
}

export interface InboxMessage {
  id: string;
  at: string;
  fromUs: boolean;
  kind: InboxKind;
  text: string | null;
  /** Of what the app sent: where it stands, what wrote it, and who. Null for what came from a phone. */
  sent: {
    status: WhatsappMessageStatus;
    reason: string | null;
    source: WhatsappMessageSource;
    by: InboxPerson | null;
  } | null;
}

export interface InboxThreadResponse {
  conversation: InboxConversation;
  /** The oldest first. */
  messages: InboxMessage[];
  /** There are older ones. */
  hasMore: boolean;
  /** Messages older than this many days are deleted. */
  retentionDays: number;
  sending: {
    /** Whether the number is linked now; an answer waits until it is. */
    connected: boolean;
    sentToday: number;
    dailyLimit: number;
    /** They stopped the messages, or never agreed and wrote too long ago. */
    block: "STOPPED" | "NO_CONSENT" | null;
  };
  can: { reply: boolean; move: boolean };
  /** Who can be given the conversation. Empty for whoever cannot answer. */
  staff: InboxPerson[];
  /** Ready texts from the templates, with this contact's name already in them. */
  texts: { id: string; name: string; text: string }[];
}

export interface InboxSettingsResponse {
  enabled: boolean;
  retentionDays: number;
  replyMinutes: number;
  conversations: number;
}
