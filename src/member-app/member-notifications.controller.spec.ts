import { IS_MEMBER_ROUTE } from '../auth/decorators';
import { MemberNotificationsController } from './member-notifications.controller';

describe('MemberNotificationsController access boundary', () => {
  it('marks the entire notification controller as MEMBER-audience only', () => {
    expect(Reflect.getMetadata(IS_MEMBER_ROUTE, MemberNotificationsController)).toBe(true);
  });
});
