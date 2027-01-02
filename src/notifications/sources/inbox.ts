import { DEFAULT_INBOX } from "../../whatsapp/inbox/inbox.rules";
import {
  MS_PATTERN,
  UUID_PATTERN,
  type NotificationCard,
  type NotificationSource,
} from "./types";

/**
 * WA-010: WhatsApp messages that nobody answered within the time the club wants. One card for each branch, and one for the
 * contacts whose branch nobody knows yet. Keyed by the latest of them, so another one raises the card again.
 */
export const inboxWaitingSource: NotificationSource = {
  id: "inbox.waiting",
  receiveKind: "inbox",
  screen: "whatsapp.inbox.read",
  keyPattern: `inbox\\.waiting:(?:${UUID_PATTERN}|none):${MS_PATTERN}`,
  async collect({ prisma, branches, now, readerId }) {
    if (branches.length === 0) return [];
    const settings = await prisma.whatsappSettings.findUnique({
      where: { id: 1 },
      select: { inboxReplyMinutes: true },
    });
    const minutes = settings?.inboxReplyMinutes ?? DEFAULT_INBOX.replyMinutes;
    const late = { lte: new Date(now.getTime() - minutes * 60_000) };
    const items: NotificationCard[] = [];
    for (const branch of [...branches, null]) {
      const where = { branchId: branch?.id ?? null, waitingSince: late };
      const [waiting, mine] = await Promise.all([
        prisma.whatsappConversation.aggregate({
          where,
          _count: { _all: true },
          _max: { waitingSince: true },
        }),
        prisma.whatsappConversation.count({
          where: { ...where, assignedToId: readerId },
        }),
      ]);
      const latest = waiting._max.waitingSince;
      if (!latest) continue;
      items.push({
        key: `inbox.waiting:${branch?.id ?? "none"}:${latest.getTime()}`,
        kind: "inbox.waiting",
        category: "messages",
        branchId: branch?.id ?? null,
        branchName: branch?.name ?? null,
        at: latest.toISOString(),
        count: waiting._count._all,
        ...(mine > 0 ? { mineCount: mine } : {}),
      });
    }
    return items;
  },
};
