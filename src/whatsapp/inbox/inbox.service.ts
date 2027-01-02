import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
  UnprocessableEntityException,
} from "@nestjs/common";
import { Prisma, type WhatsappConversation } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { AuditService } from "../../audit/audit.service";
import { branchStaff } from "../../auth/branch-staff";
import {
  assertBranch,
  hasPermission,
  type StaffContext,
} from "../../auth/staff-scope";
import { PrismaService } from "../../prisma/prisma.service";
import { WhatsappConsentService } from "../consent.service";
import { placement, sendRules } from "../messages.service";
import { placeholdersIn, renderTemplate } from "../placeholders";
import type { InboundText } from "../providers/provider";
import { startOfLocalDay } from "../send-rules";
import type {
  InboxListQueryDto,
  InboxReplyDto,
  InboxThreadQueryDto,
  UpdateConversationDto,
  UpdateInboxSettingsDto,
} from "./inbox.dto";
import type {
  InboxConversation,
  InboxListResponse,
  InboxMessage,
  InboxPerson,
  InboxSettingsResponse,
  InboxThreadResponse,
} from "./inbox.response";
import {
  answerBlock,
  DEFAULT_INBOX,
  firstWords,
  isLate,
  MOST_TEXT,
  shortName,
  type InboxKind,
} from "./inbox.rules";

// WA-010: the WhatsApp inbox. What arrives on the club's numbers is kept here only while the owner has the inbox on, for
// as many days as they chose, and answered through the same send queue as every other message.
//
// Who sees a conversation: whoever holds whatsapp.inbox.read at its branch. The branch is the member's, else the lead's,
// else the one somebody chose, else the one of the club's number. Without any of them everybody who reads the inbox sees
// it, or a first question to a shared number would reach nobody.

type Db = Prisma.TransactionClient;

const PAGE = 30;
const THREAD_PAGE = 50;
const GYM_NAME = "ARIMAS GYM";
const SWEEP_MS = 60 * 60_000;
const MOST_FOUND = 50;

const WITH = {
  account: { select: { id: true, label: true } },
  assignedTo: { select: { id: true, fullName: true, phone: true } },
} as const;
type Row = Prisma.WhatsappConversationGetPayload<{ include: typeof WITH }>;
type UserRow = { id: string; fullName: string | null; phone: string };
const person = (user: UserRow | null | undefined): InboxPerson | null =>
  user ? { id: user.id, name: user.fullName ?? user.phone } : null;

@Injectable()
export class WhatsappInboxService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger("WhatsappInbox");
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly consent: WhatsappConsentService,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => {
      this.cleanUp().catch((error: Error) =>
        this.logger.error(`inbox clean-up failed: ${error.message}`),
      );
    }, SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  // ---------- What arrives ----------

  /** Keeps a message from a contact, or one that was answered from the phone itself. Nothing while the inbox is off. */
  async receive(message: InboundText, now = new Date()): Promise<void> {
    const settings = await this.settings();
    if (!settings.enabled) return;
    const at = message.at ?? now;
    if (at < daysBefore(now, settings.retentionDays)) return;
    const fromUs = message.fromMe ?? false;
    const kind = message.kind ?? "TEXT";
    const text = message.text?.slice(0, MOST_TEXT) ?? null;
    const last = {
      lastMessageAt: at,
      lastKind: kind,
      lastText: firstWords(text),
      lastFromUs: fromUs,
    };
    await this.prisma.$transaction(async (tx) => {
      const key = { accountId: message.accountId, phone: message.fromPhone };
      await tx.whatsappConversation.createMany({
        data: [{ ...key, ...last }],
        skipDuplicates: true,
      });
      // Messages are handled side by side, so each one waits for the one before it in the same conversation.
      await tx.$queryRaw`SELECT "id" FROM "whatsapp_conversations" WHERE "account_id" = ${key.accountId}::uuid AND "phone" = ${key.phone} FOR UPDATE`;
      const before = await tx.whatsappConversation.findUniqueOrThrow({
        where: { accountId_phone: key },
      });
      const { count } = await tx.whatsappInboxMessage.createMany({
        data: [
          {
            conversationId: before.id,
            fromUs,
            kind,
            body: text,
            providerMessageId: message.id ?? randomUUID(),
            at,
          },
        ],
        skipDuplicates: true,
      });
      if (count === 0) return;
      const lastInboundAt = fromUs
        ? before.lastInboundAt
        : latest(before.lastInboundAt, at);
      const answeredAt = fromUs
        ? latest(before.answeredAt, at)
        : before.answeredAt;
      const waitingSince = await this.firstUnanswered(
        tx,
        before.id,
        answeredAt,
      );
      await tx.whatsappConversation.update({
        where: { id: before.id },
        data: {
          ...(at >= before.lastMessageAt ? last : {}),
          lastInboundAt,
          answeredAt,
          waitingSince,
          // Whoever writes again opens a closed conversation.
          status: waitingSince ? "OPEN" : before.status,
          contactName: fromUs
            ? before.contactName
            : (shortName(message.name) ?? before.contactName),
          branchId: await this.branchOf(tx, before),
        },
      });
    });
  }

  private async firstUnanswered(
    db: Db,
    conversationId: string,
    answeredAt: Date | null,
  ): Promise<Date | null> {
    const first = await db.whatsappInboxMessage.findFirst({
      where: {
        conversationId,
        fromUs: false,
        ...(answeredAt ? { at: { gt: answeredAt } } : {}),
      },
      orderBy: { at: "asc" },
      select: { at: true },
    });
    return first?.at ?? null;
  }

  private async branchOf(
    db: Db,
    conversation: Pick<
      WhatsappConversation,
      "accountId" | "phone" | "branchId"
    >,
  ): Promise<string | null> {
    const { phone } = conversation;
    const member = await db.member.findUnique({
      where: { phone },
      select: { homeBranchId: true },
    });
    if (member) return member.homeBranchId;
    const lead = await db.lead.findFirst({
      where: { phone },
      orderBy: { createdAt: "desc" },
      select: { branchId: true },
    });
    if (lead) return lead.branchId;
    if (conversation.branchId) return conversation.branchId;
    const account = await db.whatsappAccount.findUnique({
      where: { id: conversation.accountId },
      select: { branchId: true },
    });
    return account?.branchId ?? null;
  }

  /** Deletes what is older than the club keeps, also after the inbox was switched off. Once an hour. */
  async cleanUp(now = new Date()): Promise<void> {
    const { retentionDays } = await this.settings();
    const before = daysBefore(now, retentionDays);
    await this.prisma.whatsappInboxMessage.deleteMany({
      where: { at: { lt: before } },
    });
    await this.prisma.whatsappConversation.deleteMany({
      where: { lastMessageAt: { lt: before } },
    });
  }

  // ---------- Reading ----------

  async list(
    actor: StaffContext,
    q: InboxListQueryDto,
    now = new Date(),
  ): Promise<InboxListResponse> {
    assertBranch(actor, q.branchId);
    const settings = await this.settings();
    const here: Prisma.WhatsappConversationWhereInput = {
      OR: [{ branchId: q.branchId }, { branchId: null }],
    };
    const views = {
      waiting: { waitingSince: { not: null } },
      mine: { assignedToId: actor.userId, status: "OPEN" },
      open: { status: "OPEN" },
      closed: { status: "CLOSED" },
    } satisfies Record<string, Prisma.WhatsappConversationWhereInput>;
    const view = q.view ?? "waiting";
    const where: Prisma.WhatsappConversationWhereInput = q.search
      ? { AND: [here, await this.found(q.search)] }
      : { AND: [here, views[view]] };
    const page = q.page ?? 1;
    const count = (one: Prisma.WhatsappConversationWhereInput) =>
      this.prisma.whatsappConversation.count({ where: { AND: [here, one] } });
    const [rows, waiting, mine, open] = await Promise.all([
      this.prisma.whatsappConversation.findMany({
        where,
        // Whoever has waited longest comes first.
        orderBy:
          view === "waiting" && !q.search
            ? [{ waitingSince: "asc" }, { id: "asc" }]
            : [{ lastMessageAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * PAGE,
        take: PAGE + 1,
        include: WITH,
      }),
      count(views.waiting),
      count(views.mine),
      count(views.open),
    ]);
    return {
      enabled: settings.enabled,
      counts: { waiting, mine, open },
      items: await this.described(
        rows.slice(0, PAGE),
        settings.replyMinutes,
        now,
      ),
      page,
      hasMore: rows.length > PAGE,
    };
  }

  private async found(
    search: string,
  ): Promise<Prisma.WhatsappConversationWhereInput> {
    const digits = search.replace(/[\s\-().+]/g, "").replace(/^0+/, "");
    const isNumber = /^\d+$/.test(digits);
    const contains = { contains: search, mode: "insensitive" as const };
    const [members, leads] = await Promise.all([
      this.prisma.member.findMany({
        where: {
          phone: { not: null },
          OR: [
            { fullName: contains },
            ...(isNumber && digits.length < 10
              ? [{ memberNo: Number(digits) }]
              : []),
          ],
        },
        select: { phone: true },
        take: MOST_FOUND,
      }),
      this.prisma.lead.findMany({
        where: { fullName: contains },
        select: { phone: true },
        take: MOST_FOUND,
      }),
    ]);
    const phones = [...members, ...leads].flatMap(({ phone }) =>
      phone ? [phone] : [],
    );
    return {
      OR: [
        { contactName: contains },
        { phone: { in: phones } },
        ...(isNumber && digits.length >= 4
          ? [{ phone: { contains: digits } }]
          : []),
      ],
    };
  }

  private async described(
    rows: readonly Row[],
    replyMinutes: number,
    now: Date,
    db: Db = this.prisma,
  ): Promise<InboxConversation[]> {
    const phones = rows.map((row) => row.phone);
    const [members, leads] = await Promise.all([
      db.member.findMany({
        where: { phone: { in: phones } },
        select: { id: true, fullName: true, memberNo: true, phone: true },
      }),
      db.lead.findMany({
        where: { phone: { in: phones } },
        orderBy: { createdAt: "desc" },
        select: { id: true, fullName: true, status: true, phone: true },
      }),
    ]);
    return rows.map((row) => {
      const member = members.find((one) => one.phone === row.phone);
      const lead = member
        ? undefined
        : leads.find((one) => one.phone === row.phone);
      return {
        id: row.id,
        phone: row.phone,
        name: member?.fullName ?? lead?.fullName ?? row.contactName,
        member: member
          ? {
              id: member.id,
              fullName: member.fullName,
              memberNo: member.memberNo,
            }
          : null,
        lead: lead
          ? { id: lead.id, fullName: lead.fullName, status: lead.status }
          : null,
        account: row.account,
        branchId: row.branchId,
        status: row.status as InboxConversation["status"],
        assignedTo: person(row.assignedTo),
        waitingSince: row.waitingSince?.toISOString() ?? null,
        late: isLate(row.waitingSince, replyMinutes, now),
        lastMessage: {
          at: row.lastMessageAt.toISOString(),
          fromUs: row.lastFromUs,
          kind: row.lastKind as InboxKind,
          text: row.lastText,
        },
      };
    });
  }

  async thread(
    actor: StaffContext,
    id: string,
    q: InboxThreadQueryDto = {},
    now = new Date(),
  ): Promise<InboxThreadResponse> {
    const row = await this.visible(actor, id);
    const settings = await this.settings();
    const older = q.before ? { lt: new Date(q.before) } : undefined;
    const page = { take: THREAD_PAGE + 1 };
    const [arrived, queued, [conversation]] = await Promise.all([
      this.prisma.whatsappInboxMessage.findMany({
        where: { conversationId: id, ...(older ? { at: older } : {}) },
        orderBy: [{ at: "desc" }, { id: "desc" }],
        ...page,
      }),
      // What the app sent to this contact from the same number, automatic messages included. A staff member's daily
      // summary of the club is not part of a conversation.
      this.prisma.whatsappMessage.findMany({
        where: {
          accountId: row.accountId,
          toPhone: row.phone,
          source: { not: "SUMMARY" },
          ...(older ? { createdAt: older } : {}),
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...page,
      }),
      this.described([row], settings.replyMinutes, now),
    ]);
    if (!conversation) throw new NotFoundException("Conversation not found");
    const writers = await this.prisma.user.findMany({
      where: {
        id: {
          in: [...new Set(queued.flatMap((one) => one.createdById ?? []))],
        },
      },
      select: { id: true, fullName: true, phone: true },
    });
    const all: InboxMessage[] = [
      ...arrived.map((one): InboxMessage => ({
        id: one.id,
        at: one.at.toISOString(),
        fromUs: one.fromUs,
        kind: one.kind as InboxKind,
        text: one.body,
        sent: null,
      })),
      ...queued.map((one): InboxMessage => ({
        id: one.id,
        at: one.createdAt.toISOString(),
        fromUs: true,
        kind: one.memberCode ? "IMAGE" : "TEXT",
        text: one.body,
        sent: {
          status: one.status,
          reason: one.reason,
          source: one.source,
          by: person(writers.find((user) => user.id === one.createdById)),
        },
      })),
    ].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
    const reply = this.mayReply(actor, row);
    return {
      conversation,
      messages: all.slice(-THREAD_PAGE),
      hasMore: all.length > THREAD_PAGE,
      retentionDays: settings.retentionDays,
      sending: await this.sending(row, now),
      can: {
        reply,
        move: reply && !conversation.member && !conversation.lead,
      },
      staff: reply ? await this.staffFor(this.prisma, actor, row.branchId) : [],
      texts: reply ? await this.texts(actor, conversation) : [],
    };
  }

  private async sending(
    row: Row,
    now: Date,
  ): Promise<InboxThreadResponse["sending"]> {
    const { timezone } = await sendRules(this.prisma);
    const [account, sentToday, consent] = await Promise.all([
      this.prisma.whatsappAccount.findUniqueOrThrow({
        where: { id: row.accountId },
        select: { status: true, archivedAt: true, dailyLimit: true },
      }),
      this.prisma.whatsappMessage.count({
        where: {
          accountId: row.accountId,
          status: "SENT",
          sentAt: { gte: startOfLocalDay(now, timezone) },
        },
      }),
      this.consent.hasConsent(row.phone, "SERVICE"),
    ]);
    return {
      connected: account.status === "CONNECTED" && account.archivedAt === null,
      sentToday,
      dailyLimit: account.dailyLimit,
      block: answerBlock(consent, row.lastInboundAt, now),
    };
  }

  /** Who can be given the conversation. Before its branch is known, people can only take it themselves. */
  private async staffFor(
    db: Db,
    actor: StaffContext,
    branchId: string | null,
  ): Promise<InboxPerson[]> {
    if (!branchId) {
      const me = await db.user.findUnique({
        where: { id: actor.userId },
        select: { id: true, fullName: true, phone: true },
      });
      return [person(me)].filter((one) => one !== null);
    }
    return (await branchStaff(db, branchId))
      .filter(({ context }) =>
        hasPermission(context, "whatsapp.inbox.reply", branchId),
      )
      .map(({ id, name }) => ({ id, name }));
  }

  /** The general templates that ask only for what is known of this contact, filled in, so nobody sends a raw {name}. */
  private async texts(
    actor: StaffContext,
    conversation: InboxConversation,
  ): Promise<InboxThreadResponse["texts"]> {
    const [templates, branch, me] = await Promise.all([
      this.prisma.whatsappTemplate.findMany({
        where: { archivedAt: null, category: "GENERAL" },
        orderBy: { name: "asc" },
        select: { id: true, name: true, body: true },
        take: 50,
      }),
      conversation.branchId
        ? this.prisma.branch.findUnique({
            where: { id: conversation.branchId },
            select: { name: true },
          })
        : null,
      this.prisma.user.findUnique({
        where: { id: actor.userId },
        select: { fullName: true },
      }),
    ]);
    const values: Record<string, string | null | undefined> = {
      name: conversation.name?.split(" ")[0],
      client_name: conversation.name,
      gym_name: GYM_NAME,
      branch_name: branch?.name,
      staff_name: me?.fullName,
    };
    return templates
      .filter((one) => placeholdersIn(one.body).every((key) => values[key]))
      .map((one) => ({
        id: one.id,
        name: one.name,
        text: renderTemplate(one.body, values),
      }));
  }

  // ---------- Writing ----------

  async reply(
    actor: StaffContext,
    id: string,
    dto: InboxReplyDto,
    now = new Date(),
  ): Promise<InboxThreadResponse> {
    const row = await this.visible(actor, id);
    this.assertReply(actor, row);
    const block = answerBlock(
      await this.consent.hasConsent(row.phone, "SERVICE"),
      row.lastInboundAt,
      now,
    );
    if (block)
      throw new UnprocessableEntityException({
        message:
          block === "STOPPED"
            ? "This contact stopped the club's messages"
            : "This contact never agreed to messages and last wrote more than 24 hours ago",
        error: block,
      });
    await this.prisma.$transaction(async (tx) => {
      const account = await tx.whatsappAccount.findUniqueOrThrow({
        where: { id: row.accountId },
      });
      if (account.archivedAt)
        throw new ConflictException({
          message: "The number of this conversation was removed",
          error: "NUMBER_REMOVED",
        });
      const { status, reason } = placement(account);
      const message = await tx.whatsappMessage.create({
        data: {
          accountId: account.id,
          conversationId: id,
          toPhone: row.phone,
          consentKind: "SERVICE",
          source: "REPLY",
          body: dto.text,
          status,
          reason,
          createdById: actor.userId,
        },
        select: { id: true },
      });
      await tx.whatsappConversation.update({
        where: { id },
        data: {
          status: "OPEN",
          answeredAt: now,
          waitingSince: null,
          lastMessageAt: now,
          lastKind: "TEXT",
          lastText: firstWords(dto.text),
          lastFromUs: true,
        },
      });
      await this.record(tx, actor, "WHATSAPP_INBOX_ANSWERED", row, {
        messageId: message.id,
        status,
        characters: [...dto.text].length,
      });
    });
    return this.thread(actor, id, {}, now);
  }

  /** Also reads the branch again, so a contact who became a lead or a member moves to theirs without writing first. */
  async update(
    actor: StaffContext,
    id: string,
    dto: UpdateConversationDto,
    now = new Date(),
  ): Promise<InboxThreadResponse> {
    const row = await this.visible(actor, id);
    this.assertReply(actor, row);
    await this.prisma.$transaction(async (tx) => {
      const data: Prisma.WhatsappConversationUncheckedUpdateInput = {};
      let branchId = row.branchId;
      if (dto.branchId !== undefined && dto.branchId !== row.branchId) {
        await this.checkMove(tx, actor, row, dto.branchId);
        branchId = dto.branchId;
        // Whoever had it may not work at the new branch.
        if (row.assignedToId) data.assignedToId = null;
      } else {
        branchId = await this.branchOf(tx, row);
      }
      if (branchId !== row.branchId) data.branchId = branchId;
      if (dto.assignedToId !== undefined) {
        if (
          dto.assignedToId !== null &&
          !(await this.staffFor(tx, actor, branchId)).some(
            (one) => one.id === dto.assignedToId,
          )
        )
          throw new BadRequestException(
            "A conversation can only be given to active staff who answer messages at this branch",
          );
        data.assignedToId = dto.assignedToId;
      }
      if (dto.status !== undefined && dto.status !== row.status) {
        data.status = dto.status;
        // Closing says that no answer is needed; only what is written after it waits again.
        if (dto.status === "CLOSED") {
          data.waitingSince = null;
          data.answeredAt = now;
        }
      }
      const changed = Object.keys(data);
      if (changed.length === 0) return;
      await tx.whatsappConversation.update({ where: { id }, data });
      await this.record(tx, actor, "WHATSAPP_CONVERSATION_UPDATED", row, {
        changed,
        status: dto.status ?? row.status,
        assignedToId:
          data.assignedToId === undefined
            ? row.assignedToId
            : (data.assignedToId as string | null),
      });
    });
    return this.thread(actor, id, {}, now);
  }

  private async checkMove(
    db: Db,
    actor: StaffContext,
    row: Row,
    branchId: string,
  ): Promise<void> {
    if (!hasPermission(actor, "whatsapp.inbox.reply", branchId))
      throw new ForbiddenException(
        "Moving a conversation to a branch needs whatsapp.inbox.reply there",
      );
    const [member, lead, branch] = await Promise.all([
      db.member.findUnique({
        where: { phone: row.phone },
        select: { id: true },
      }),
      db.lead.findFirst({ where: { phone: row.phone }, select: { id: true } }),
      db.branch.findFirst({
        where: { id: branchId, isActive: true },
        select: { id: true },
      }),
    ]);
    if (member || lead)
      throw new ConflictException(
        "The conversation follows the branch of the member or the lead",
      );
    if (!branch) throw new NotFoundException("Branch not found or inactive");
  }

  // ---------- Settings ----------

  async getSettings(): Promise<InboxSettingsResponse> {
    const [settings, conversations] = await Promise.all([
      this.settings(),
      this.prisma.whatsappConversation.count(),
    ]);
    return { ...settings, conversations };
  }

  async saveSettings(
    actor: StaffContext,
    dto: UpdateInboxSettingsDto,
  ): Promise<InboxSettingsResponse> {
    const before = await this.settings();
    const data = {
      inboxEnabled: dto.enabled,
      inboxRetentionDays: dto.retentionDays,
      inboxReplyMinutes: dto.replyMinutes,
      updatedById: actor.userId,
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.whatsappSettings.upsert({
        where: { id: 1 },
        create: { id: 1, ...data },
        update: data,
      });
      await this.audit.record(
        {
          action: "WHATSAPP_INBOX_SETTINGS_UPDATED",
          entity: "whatsapp_settings",
          entityId: "1",
          actorUserId: actor.userId,
          actorRoles: actor.roles,
          branchId: null,
          data: {
            enabled: dto.enabled,
            retentionDays: dto.retentionDays,
            replyMinutes: dto.replyMinutes,
            previous: before,
          },
        },
        tx,
      );
    });
    return this.getSettings();
  }

  // ---------- Shared ----------

  private async settings(): Promise<{
    enabled: boolean;
    retentionDays: number;
    replyMinutes: number;
  }> {
    const row = await this.prisma.whatsappSettings.findUnique({
      where: { id: 1 },
      select: {
        inboxEnabled: true,
        inboxRetentionDays: true,
        inboxReplyMinutes: true,
      },
    });
    return {
      enabled: row?.inboxEnabled ?? DEFAULT_INBOX.enabled,
      retentionDays: row?.inboxRetentionDays ?? DEFAULT_INBOX.retentionDays,
      replyMinutes: row?.inboxReplyMinutes ?? DEFAULT_INBOX.replyMinutes,
    };
  }

  /** The conversation, or "not found" for whoever may not know that it exists. */
  private async visible(actor: StaffContext, id: string): Promise<Row> {
    const row = await this.prisma.whatsappConversation.findUnique({
      where: { id },
      include: WITH,
    });
    if (
      !row ||
      !hasPermission(actor, "whatsapp.inbox.read", row.branchId ?? undefined)
    )
      throw new NotFoundException("Conversation not found");
    return row;
  }

  private mayReply(actor: StaffContext, row: Pick<Row, "branchId">): boolean {
    return hasPermission(
      actor,
      "whatsapp.inbox.reply",
      row.branchId ?? undefined,
    );
  }

  private assertReply(actor: StaffContext, row: Pick<Row, "branchId">): void {
    if (!this.mayReply(actor, row))
      throw new ForbiddenException(
        "Answering this conversation needs whatsapp.inbox.reply at its branch",
      );
  }

  private async record(
    db: Db,
    actor: StaffContext,
    action: string,
    row: Row,
    data: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.audit.record(
      {
        action,
        entity: "whatsapp_conversation",
        entityId: row.id,
        actorUserId: actor.userId,
        actorRoles: actor.roles,
        branchId: row.branchId,
        data,
      },
      db,
    );
  }
}

const daysBefore = (now: Date, days: number): Date =>
  new Date(now.getTime() - days * 86_400_000);
const latest = (before: Date | null, at: Date): Date =>
  before && before > at ? before : at;
