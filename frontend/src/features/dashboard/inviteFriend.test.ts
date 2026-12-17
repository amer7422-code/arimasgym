import { describe, expect, it } from 'vitest';
import { inviteMessage, whatsappLink } from './inviteFriend';

describe('REF-001 invite a friend', () => {
  it('greets the friend by first name and names the inviting member and the club', () => {
    expect(inviteMessage('أحمد علي', 'سارة محمد', 'فرع الخرطوم')).toBe(
      'مرحباً أحمد، صديقك سارة محمد يدعوك للانضمام إلى فرع الخرطوم. يسعدنا استقبالك، ردّ على هذه الرسالة لنرتب زيارتك الأولى.',
    );
    expect(inviteMessage('أحمد', 'سارة', '')).toContain('إلى النادي');
  });

  it('builds a wa.me link from an international number, or none', () => {
    expect(whatsappLink('+249912345678', 'أهلاً بك')).toBe(`https://wa.me/249912345678?text=${encodeURIComponent('أهلاً بك')}`);
    expect(whatsappLink('12', 'x')).toBeNull();
  });
});
