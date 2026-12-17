// REF-001: invite a friend. The friend is saved as a lead linked to the inviting member; staff then send the
// invitation from their own WhatsApp (a wa.me link), so nothing goes out automatically.

export const INVITE_SOURCE = 'دعوة صديق';

export function inviteMessage(friendName: string, memberName: string, clubName: string): string {
  const friend = friendName.trim().split(/\s+/)[0] ?? '';
  const club = clubName.trim() || 'النادي';
  return `مرحباً ${friend}، صديقك ${memberName.trim()} يدعوك للانضمام إلى ${club}. يسعدنا استقبالك، ردّ على هذه الرسالة لنرتب زيارتك الأولى.`;
}

// wa.me needs the number in international form with digits only.
export function whatsappLink(phone: string, message: string): string | null {
  const digits = phone.replace(/[^\d+]/g, '');
  if (!/^\+?\d{8,15}$/.test(digits)) return null;
  return `https://wa.me/${digits.replace(/^\+/, '')}?text=${encodeURIComponent(message)}`;
}
