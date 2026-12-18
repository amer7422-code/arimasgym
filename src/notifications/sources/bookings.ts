import { localTimeUtc } from '../../services/booking-time';
import { todayIn } from '../../common/dates';
import { DAY_PATTERN, MS_PATTERN, UUID_PATTERN, type NotificationCard, type NotificationSource } from './types';

// SRV-03: per branch, service bookings that need the desk. Only while services are on.
//  * bookings.waiting_confirmation: member-app bookings waiting for reception (decision 5), keyed by the newest one,
//    so a new one makes the alert unread again.
//  * bookings.not_marked: today's bookings whose time has ended but are not yet marked done or no-show, keyed by
//    the day.
export const bookingsSource: NotificationSource = {
  id: 'bookings',
  receiveKind: 'bookings',
  screen: 'service.booking.read',
  keyPattern: `bookings\\.(waiting_confirmation:${UUID_PATTERN}:${MS_PATTERN}|not_marked:${UUID_PATTERN}:${DAY_PATTERN})`,
  async collect({ prisma, branches, now }) {
    const settings = await prisma.serviceSettings.findUnique({ where: { id: 1 }, select: { enabled: true } });
    if (!settings?.enabled) return [];
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const [pending, newest] = await Promise.all([
        prisma.serviceBooking.count({ where: { branchId: branch.id, status: 'PENDING' } }),
        prisma.serviceBooking.findFirst({ where: { branchId: branch.id, status: 'PENDING' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
      ]);
      if (pending > 0 && newest) {
        items.push({
          key: `bookings.waiting_confirmation:${branch.id}:${newest.createdAt.getTime()}`, kind: 'bookings.waiting_confirmation', category: 'subscriptions',
          branchId: branch.id, branchName: branch.name, at: newest.createdAt.toISOString(), count: pending,
        });
      }
      const today = todayIn(branch.timezone, now);
      const unmarked = await prisma.serviceBooking.count({
        where: { branchId: branch.id, status: 'CONFIRMED', startsAt: { gte: localTimeUtc(today, 0, branch.timezone) }, endsAt: { lte: now } },
      });
      if (unmarked > 0) {
        items.push({
          key: `bookings.not_marked:${branch.id}:${today}`, kind: 'bookings.not_marked', category: 'subscriptions',
          branchId: branch.id, branchName: branch.name, at: now.toISOString(), count: unmarked,
        });
      }
    }
    return items;
  },
};
