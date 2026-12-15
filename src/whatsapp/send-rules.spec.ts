import { isQuietHour, localHour, randomGapMs, retryDelayMs, startOfLocalDay } from './send-rules';

describe('WhatsApp send rules', () => {
  const tz = 'Africa/Khartoum'; // UTC+2

  it('reads the local hour in the gym time zone', () => {
    expect(localHour(new Date('2026-12-15T21:30:00Z'), tz)).toBe(23);
    expect(localHour(new Date('2026-12-15T22:00:00Z'), tz)).toBe(0);
  });

  it('treats quiet hours that cross midnight', () => {
    const rules = { timezone: tz, quietStartHour: 22, quietEndHour: 8 };
    expect(isQuietHour(new Date('2026-12-15T20:00:00Z'), rules)).toBe(true); // 22:00 local
    expect(isQuietHour(new Date('2026-12-15T05:59:00Z'), rules)).toBe(true); // 07:59 local
    expect(isQuietHour(new Date('2026-12-15T06:00:00Z'), rules)).toBe(false); // 08:00 local
    expect(isQuietHour(new Date('2026-12-15T19:59:00Z'), rules)).toBe(false); // 21:59 local
  });

  it('treats quiet hours inside one day, and none when start equals end', () => {
    expect(isQuietHour(new Date('2026-12-15T11:00:00Z'), { timezone: tz, quietStartHour: 13, quietEndHour: 15 })).toBe(true);
    expect(isQuietHour(new Date('2026-12-15T13:00:00Z'), { timezone: tz, quietStartHour: 13, quietEndHour: 15 })).toBe(false);
    expect(isQuietHour(new Date('2026-12-15T11:00:00Z'), { timezone: tz, quietStartHour: 0, quietEndHour: 0 })).toBe(false);
  });

  it('picks a gap between the minimum and maximum', () => {
    const rules = { minGapSeconds: 20, maxGapSeconds: 60 };
    expect(randomGapMs(rules, () => 0)).toBe(20_000);
    expect(randomGapMs(rules, () => 0.999999)).toBe(60_000);
    expect(randomGapMs({ minGapSeconds: 30, maxGapSeconds: 30 }, () => 0.5)).toBe(30_000);
  });

  it('counts the day from local midnight', () => {
    expect(startOfLocalDay(new Date('2026-12-15T21:30:00Z'), tz).toISOString()).toBe('2026-12-14T22:00:00.000Z');
    expect(startOfLocalDay(new Date('2026-12-15T22:30:00Z'), tz).toISOString()).toBe('2026-12-15T22:00:00.000Z');
  });

  it('retries twice, then gives up', () => {
    expect(retryDelayMs(1)).toBe(60_000);
    expect(retryDelayMs(2)).toBe(300_000);
    expect(retryDelayMs(3)).toBeNull();
  });
});
