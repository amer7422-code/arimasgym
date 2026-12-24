// REF-001: invite a friend. The friend is saved as a lead linked to the inviting member and gets a one-visit pass
// (an INV- code, shown as a QR code and a barcode). Staff send the invitation from their own WhatsApp (a wa.me
// link), so nothing goes out automatically.

export const INVITE_SOURCE = 'دعوة صديق';

export type InvitePass = { code: string; lastDay: string };

export function inviteMessage(friendName: string, memberName: string, clubName: string, pass?: InvitePass): string {
  const friend = friendName.trim().split(/\s+/)[0] ?? '';
  const club = clubName.trim() || 'النادي';
  const invite = `مرحباً ${friend}، صديقك ${memberName.trim()} يدعوك للانضمام إلى ${club}.`;
  if (!pass) return `${invite} يسعدنا استقبالك، ردّ على هذه الرسالة لنرتب زيارتك الأولى.`;
  return `${invite} رمز دعوتك ${pass.code} صالح لزيارة واحدة حتى ${pass.lastDay}، أظهره عند الاستقبال.`;
}

// The pass ends at midnight after its last day, so the last day is the moment just before the end.
export function passLastDay(expiresAt: string, locale: string): string {
  const last = new Date(new Date(expiresAt).getTime() - 1);
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(last);
}

// wa.me needs the number in international form with digits only.
export function whatsappLink(phone: string, message: string): string | null {
  const digits = phone.replace(/[^\d+]/g, '');
  if (!/^\+?\d{8,15}$/.test(digits)) return null;
  return `https://wa.me/${digits.replace(/^\+/, '')}?text=${encodeURIComponent(message)}`;
}

export type InviteAllowance = { enabled: boolean; validDays: number; rewardDays: number; subscriptionId: string | null; total: number; used: number; remaining: number; passEnabled?: boolean; validUnit?: 'DAYS' | 'HOURS' };

// Why a member cannot invite right now, or null when they can.
export function inviteBlocker(allowance: InviteAllowance, isArabic: boolean): string | null {
  const p = (a: string, e: string) => (isArabic ? a : e);
  if (!allowance.enabled) return p('دعوة صديق مقفلة. يفعّلها المالك من الإعدادات ← العملاء والتسجيل ← دعوة صديق.', 'Invite a friend is off. The owner turns it on in Settings → Customers & registration → Invite a friend.');
  if (!allowance.subscriptionId) return p('ليس لهذا العضو اشتراك ساري اليوم، والدعوات تأتي من الاشتراك.', 'This member has no subscription running today, and invitations come with a subscription.');
  if (allowance.total === 0) return p('باقة هذا العضو لا تمنح دعوات. يُحدَّد العدد في الباقة.', "This member's package grants no invitations. The number is set on the package.");
  if (allowance.remaining === 0) return p(`استخدم العضو كل دعواته في هذا الاشتراك (${allowance.used} من ${allowance.total}).`, `The member has used all invitations of this subscription (${allowance.used} of ${allowance.total}).`);
  return null;
}
