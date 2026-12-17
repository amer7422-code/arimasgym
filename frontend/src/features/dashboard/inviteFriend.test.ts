import { describe, expect, it } from 'vitest';
import { inviteBlocker, inviteMessage, passLastDay, whatsappLink } from './inviteFriend';

describe('REF-001 invite a friend', () => {
  it('greets the friend by first name and names the inviting member and the club', () => {
    expect(inviteMessage('أحمد علي', 'سارة محمد', 'فرع الخرطوم')).toBe(
      'مرحباً أحمد، صديقك سارة محمد يدعوك للانضمام إلى فرع الخرطوم. يسعدنا استقبالك، ردّ على هذه الرسالة لنرتب زيارتك الأولى.',
    );
    expect(inviteMessage('أحمد', 'سارة', '')).toContain('إلى النادي');
  });

  it('puts the one-visit code and its last day in the message when the friend has a pass', () => {
    expect(inviteMessage('أحمد علي', 'سارة', 'النادي', { code: 'INV-ABCD2345', lastDay: '20 ديسمبر' })).toBe(
      'مرحباً أحمد، صديقك سارة يدعوك للانضمام إلى النادي. رمز دعوتك INV-ABCD2345 صالح لزيارة واحدة حتى 20 ديسمبر، أظهره عند الاستقبال.',
    );
    // The pass ends at midnight after its last day.
    expect(passLastDay('2026-12-21T00:00:00.000Z', 'en-GB')).toMatch(/20 December 2026|21 December 2026/);
  });

  it('says why a member cannot invite, or nothing when they can', () => {
    const can = { enabled: true, validDays: 7, rewardDays: 7, subscriptionId: 's1', total: 2, used: 1, remaining: 1 };
    expect(inviteBlocker(can, true)).toBeNull();
    expect(inviteBlocker({ ...can, enabled: false }, true)).toContain('مقفلة');
    expect(inviteBlocker({ ...can, subscriptionId: null }, true)).toContain('اشتراك ساري');
    expect(inviteBlocker({ ...can, total: 0, remaining: 0 }, true)).toContain('لا تمنح دعوات');
    expect(inviteBlocker({ ...can, used: 2, remaining: 0 }, false)).toContain('2 of 2');
  });

  it('builds a wa.me link from an international number, or none', () => {
    expect(whatsappLink('+249912345678', 'أهلاً بك')).toBe(`https://wa.me/249912345678?text=${encodeURIComponent('أهلاً بك')}`);
    expect(whatsappLink('12', 'x')).toBeNull();
  });
});
