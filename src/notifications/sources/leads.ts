import { addDays, localMidnightUtc, todayIn } from '../../common/dates';
import { DAY_PATTERN, UUID_PATTERN, type NotificationCard, type NotificationSource } from './types';

// One card per branch and day, like the owner's "overdue follow-ups" example: the count, and how old the oldest is.
export const leadFollowUpsSource: NotificationSource = {
  id: 'leads.follow_up_due',
  receiveKind: 'leads',
  screen: 'lead.manage',
  keyPattern: `leads\\.follow_up_due:${UUID_PATTERN}:${DAY_PATTERN}`,
  async collect({ prisma, now, readerId, branches }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const where = { branchId: branch.id, status: { in: ['NEW', 'CONTACTED', 'TRIAL'] as ('NEW' | 'CONTACTED' | 'TRIAL')[] }, nextFollowUpAt: { lt: localMidnightUtc(addDays(today, 1), branch.timezone) } };
      const [count, mine, oldest] = await Promise.all([
        prisma.lead.count({ where }),
        prisma.lead.count({ where: { ...where, assignedToId: readerId } }),
        prisma.lead.findFirst({ where, orderBy: { nextFollowUpAt: 'asc' }, select: { nextFollowUpAt: true } }),
      ]);
      if (count > 0 && oldest?.nextFollowUpAt) {
        items.push({
          key: `leads.follow_up_due:${branch.id}:${today}`, kind: 'leads.follow_up_due', category: 'messages',
          branchId: branch.id, branchName: branch.name, at: oldest.nextFollowUpAt.toISOString(), count, ...(mine > 0 ? { mineCount: mine } : {}),
        });
      }
    }
    return items;
  },
};

// NOTIF-HUB-01: member follow-ups (MEM-ADD-002) that are open and due today or overdue, one card per branch and day.
export const memberFollowUpsSource: NotificationSource = {
  id: 'members.follow_up_due',
  receiveKind: 'followups',
  screen: 'member.followup.manage',
  keyPattern: `members\\.follow_up_due:${UUID_PATTERN}:${DAY_PATTERN}`,
  async collect({ prisma, now, branches }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const where = { branchId: branch.id, status: 'OPEN' as const, dueAt: { lt: localMidnightUtc(addDays(today, 1), branch.timezone) } };
      const [count, oldest] = await Promise.all([
        prisma.memberFollowUp.count({ where }),
        prisma.memberFollowUp.findFirst({ where, orderBy: { dueAt: 'asc' }, select: { dueAt: true } }),
      ]);
      if (count > 0 && oldest) {
        items.push({
          key: `members.follow_up_due:${branch.id}:${today}`, kind: 'members.follow_up_due', category: 'messages',
          branchId: branch.id, branchName: branch.name, at: oldest.dueAt.toISOString(), count,
        });
      }
    }
    return items;
  },
};
