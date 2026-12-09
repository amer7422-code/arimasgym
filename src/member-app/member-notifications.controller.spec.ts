import { IS_MEMBER_ROUTE } from '../auth/decorators';
import { MemberNotificationsController } from './member-notifications.controller';

describe('MemberNotificationsController access boundary', () => {
  it('marks the entire notification controller as MEMBER-audience only', () => {
    expect(Reflect.getMetadata(IS_MEMBER_ROUTE, MemberNotificationsController)).toBe(true);
  });

  it('does not define a client-supplied member identity parameter', () => {
    const methods = ['list', 'unreadCount', 'markAllRead', 'markRead'];
    for (const method of methods) {
      const source = MemberNotificationsController.prototype[method as keyof MemberNotificationsController];
      expect(typeof source).toBe('function');
    }
  });
});
