import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListNotificationsDto, NotificationPreferenceDto } from './notifications.dto';

describe('notification DTO validation', () => {
  it('parses explicit unreadOnly booleans without treating false as true', async () => {
    const dto = plainToInstance(ListNotificationsDto, { unreadOnly: 'false' });
    expect(dto.unreadOnly).toBe(false);
    expect(await validate(dto)).toHaveLength(0);
  });

  it('rejects malformed unreadOnly values and oversized pages', async () => {
    const dto = plainToInstance(ListNotificationsDto, { unreadOnly: 'sometimes', pageSize: '101' });
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toEqual(expect.arrayContaining(['unreadOnly', 'pageSize']));
  });

  it('accepts only known IN_APP categories and a boolean enabled flag', async () => {
    const valid = plainToInstance(NotificationPreferenceDto, { category: 'MEMBERSHIP', enabled: false });
    expect(await validate(valid)).toHaveLength(0);
    const invalid = plainToInstance(NotificationPreferenceDto, { category: 'PUSH', enabled: 'false' });
    expect((await validate(invalid)).map((error) => error.property)).toEqual(expect.arrayContaining(['category', 'enabled']));
  });
});
