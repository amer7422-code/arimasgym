import type { WhatsappTemplateCategory } from '@prisma/client';

// WA-001: the built-in templates the owner can load in one step. Each becomes an ordinary template that can
// be edited or archived; defaultKey stops a second load from adding copies. None has a provider mapping:
// approved template names are given by the owner after Meta approves them.
export interface DefaultTemplate {
  key: string;
  name: string;
  category: WhatsappTemplateCategory;
  body: string;
}

export const DEFAULT_TEMPLATES: readonly DefaultTemplate[] = [
  // SUB-INVITES-02: for the three invitation automations.
  {
    key: 'invite_pass',
    name: 'تذكرة دعوة الضيف',
    category: 'INVITATION',
    body: 'مرحباً {name}، دعاك {inviter_name} لزيارة {gym_name} - {branch_name}. هذه تذكرتك لزيارة واحدة، صالحة حتى {pass_until}. أظهرها عند الاستقبال. رمزها: {invite_code}',
  },
  {
    key: 'invite_visited',
    name: 'زيارة ضيفك',
    category: 'INVITATION',
    body: 'مرحباً {name}، زارنا ضيفك {friend_name} اليوم في {branch_name}. شكراً لدعوتك من {gym_name}.',
  },
  {
    key: 'invite_rating',
    name: 'تقييم زيارة الضيف',
    category: 'INVITATION',
    body: 'مرحباً {name}، شكراً لزيارتك {gym_name} - {branch_name}. نسعد برأيك في الزيارة، قيّمها من هنا: {guest_rate_link}',
  },
  // SUB-TRANSFER-01: for the two transfer automations (to the giver and to the receiver).
  {
    key: 'subscription_transfer_out',
    name: 'تحويل الاشتراك إلى عضو آخر',
    category: 'GENERAL',
    body: 'مرحباً {name}، تم تحويل ما تبقى من اشتراكك في {package} إلى عضو آخر حسب طلبك. شكراً لك من {gym_name}.',
  },
  {
    key: 'subscription_transfer_in',
    name: 'استلام اشتراك محوَّل',
    category: 'GENERAL',
    body: 'مرحباً {name}، تم تحويل اشتراك {package} إليك، من {start_date} إلى {end_date}. رقم عضويتك: {barcode}. أهلاً بك في {gym_name} - {branch_name}!',
  },
  // SUB-CHANGE-01: for the package-change automation.
  {
    key: 'subscription_changed',
    name: 'تغيير الباقة',
    category: 'GENERAL',
    body: 'مرحباً {name}، تم تغيير اشتراكك إلى باقة {package}، من {start_date} إلى {end_date}. شكراً لك من {gym_name}.',
  },
  // SUB-CANCEL-01: for the cancellation automation.
  {
    key: 'subscription_cancelled',
    name: 'إلغاء الاشتراك',
    category: 'GENERAL',
    body: 'مرحباً {name}، تم إلغاء اشتراكك في باقة {package}. نتمنى رؤيتك قريباً في {gym_name}.',
  },
  // SUB-INST-01: for the two instalment reminders.
  {
    key: 'instalment_due_soon',
    name: 'تذكير بقسط قادم',
    category: 'INSTALMENT',
    body: 'مرحباً {name}، نذكرك بأن قسط اشتراكك في {package} بمبلغ {instalment_amount} يستحق في {instalment_due_date}. شكراً لك من {gym_name}.',
  },
  {
    key: 'instalment_overdue',
    name: 'قسط متأخر',
    category: 'INSTALMENT',
    body: 'مرحباً {name}، قسط اشتراكك في {package} الذي استحق في {instalment_due_date} لم يُسدد بعد، والمتبقي منه {instalment_amount}. يسعدنا مساعدتك في {gym_name} - {branch_name}.',
  },
  {
    key: 'welcome',
    name: 'رسالة ترحيبية',
    category: 'WELCOME',
    body: 'مرحباً {name}، أهلاً بك في {gym_name} - {branch_name}. رقم عضويتك: {barcode}. نتمنى لك تمريناً ممتعاً!',
  },
  {
    key: 'subscription_confirmation',
    name: 'تأكيد الاشتراك',
    category: 'PAYMENT_CONFIRMATION',
    body: 'مرحباً {name}، تم تسجيل اشتراكك في {package} من {start_date} إلى {end_date} ({days} يوماً). شكراً لاختيارك {gym_name}.',
  },
  {
    key: 'renewal_reminder',
    name: 'تذكير التجديد',
    category: 'RENEWAL_REMINDER',
    body: 'مرحباً {name}، اشتراكك في {package} ينتهي في {end_date}. يسعدنا تجديده لك في {branch_name}.',
  },
  {
    key: 'guardian_check_in',
    name: 'إشعار حضور لولي الأمر',
    category: 'ATTENDANCE',
    body: 'مرحباً {parent_name}، سجّل {name} حضوره في {branch_name} الساعة {time} بتاريخ {date}.',
  },
  {
    key: 'guardian_check_out',
    name: 'إشعار انصراف لولي الأمر',
    category: 'ATTENDANCE',
    body: 'مرحباً {parent_name}، سجّل {name} انصرافه من {branch_name} الساعة {time} بتاريخ {date}.',
  },
  {
    key: 'session_recorded',
    name: 'تسجيل جلسة تدريب',
    category: 'TRAINING_SESSIONS',
    body: 'مرحباً {name}، تم تسجيل جلسة مع المدرب {coach_name}. الجلسات المنفذة {sessions_taken} من {total_sessions}، والمتبقي {sessions_remaining}.',
  },
  {
    key: 'sessions_completed',
    name: 'اكتمال الجلسات',
    category: 'TRAINING_SESSIONS',
    body: 'مرحباً {name}، أكملت جميع جلساتك ({total_sessions}) مع المدرب {coach_name}. يسعدنا تجديد باقتك في {branch_name}.',
  },
  {
    key: 'guest_invitation',
    name: 'دعوة زيارة',
    category: 'INVITATION',
    body: 'مرحباً {friend_name}، يدعوك {name} لزيارة {gym_name} - {branch_name}. ننتظرك!',
  },
  {
    key: 'daily_summary',
    name: 'الملخص اليومي للمدربين',
    category: 'DAILY_SUMMARY',
    body: 'ملخص {period} ({date}) - {gym_name}\nإجمالي الجلسات: {total_sessions}\nمكتملة: {completed_sessions} | معلقة: {pending_sessions} | ملغاة: {cancelled_sessions}\nعدد المدربين: {coaches_count}\n{coach_breakdown}',
  },
];
