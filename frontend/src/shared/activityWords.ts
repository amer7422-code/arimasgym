import type { AppIconName } from "./ui/AppIcon";

// APPLE-06: what happened, in words. The server records each step under a code (MEMBER_UPDATED); Apple's guidance on
// writing asks for plain words instead. The code stays beside the words in the audit log, for support. A test reads the
// server's files and fails when a step has no words here, so a new feature cannot show a bare code.

type Words = [ar: string, en: string];

export const ACTIVITY_WORDS: Record<string, Words> = {
  // Members
  MEMBER_CREATED: ["إنشاء ملف عضو", "Member file created"],
  MEMBER_ENROLLED: ["تسجيل عضو جديد", "New member enrolled"],
  MEMBER_UPDATED: ["تعديل بيانات عضو", "Member details changed"],
  MEMBER_POINTS_REDEEMED: ["استبدال نقاط بأيام مجانية", "Points swapped for free days"],
  MEMBER_POINTS_ADJUSTED: ["تعديل نقاط العضو يدوياً", "Member points changed by hand"],
  MEMBER_POINTS_REVERSED: ["سحب نقاط عند إلغاء اشتراك", "Points taken back on cancel"],
  MEMBER_POINTS_RETURNED: ["إعادة نقاط خصم عند إلغاء اشتراك", "Discount points given back on cancel"],
  MEMBER_POINTS_INVITE_EARNED: ["نقاط دعوة صديق", "Points for inviting a friend"],
  POINT_RATE_CREATED: ["إضافة سعر لخصم النقاط", "Points discount rate added"],
  POINT_RATE_UPDATED: ["تعديل سعر خصم النقاط", "Points discount rate changed"],
  POINT_RATE_DELETED: ["حذف سعر خصم النقاط", "Points discount rate deleted"],
  MEMBER_TRANSFERRED: ["نقل عضو إلى فرع آخر", "Member moved to another branch"],
  MEMBERS_IMPORTED: ["استيراد أعضاء من ملف", "Members imported from a file"],
  MEMBER_PHOTO_UPDATED: ["تغيير صورة عضو", "Member photo changed"],
  MEMBER_PHOTO_REMOVED: ["إزالة صورة عضو", "Member photo removed"],
  MEMBER_HEALTH_PROFILE_UPDATED: [
    "تعديل الملف الصحي لعضو",
    "Member health file changed",
  ],
  MEMBER_LOGIN_SUCCEEDED: ["دخول عضو إلى التطبيق", "Member signed in"],
  MEMBER_LOGOUT: ["خروج عضو من التطبيق", "Member signed out"],
  MEMBER_FOLLOW_UP_CREATED: ["إضافة متابعة لعضو", "Member follow-up added"],
  MEMBER_FOLLOW_UP_UPDATED: ["تعديل متابعة عضو", "Member follow-up changed"],
  MEMBER_FOLLOW_UP_DONE: ["إتمام متابعة عضو", "Member follow-up done"],
  MEMBER_FOLLOW_UP_CANCELLED: [
    "إلغاء متابعة عضو",
    "Member follow-up cancelled",
  ],
  MEMBER_ENTRY_SETTINGS_UPDATED: [
    "تعديل قاعدة دخول المدينين",
    "Entry rule for debtors changed",
  ],
  // Subscriptions
  SUBSCRIPTION_SOLD: ["بيع اشتراك", "Subscription sold"],
  SUBSCRIPTION_EDITED: ["تعديل اشتراك", "Subscription edited"],
  SUBSCRIPTION_CHANGED: ["تغيير باقة اشتراك", "Subscription package changed"],
  SUBSCRIPTION_UPGRADED: ["ترقية اشتراك", "Subscription upgraded"],
  SUBSCRIPTION_DOWNGRADED: ["تخفيض اشتراك", "Subscription downgraded"],
  SUBSCRIPTION_FROZEN: ["تجميد اشتراك", "Subscription frozen"],
  SUBSCRIPTION_UNFROZEN: ["إنهاء تجميد اشتراك", "Subscription unfrozen"],
  SUBSCRIPTION_SUSPENDED: ["إيقاف اشتراك مؤقتاً", "Subscription suspended"],
  SUBSCRIPTION_RESUMED: ["استئناف اشتراك", "Subscription resumed"],
  SUBSCRIPTION_SELLER_CHANGED: [
    "تغيير بائع اشتراك",
    "Subscription seller changed",
  ],
  SUBSCRIPTION_INSTALMENTS_RESCHEDULED: [
    "إعادة جدولة أقساط",
    "Instalments rescheduled",
  ],
  SUBSCRIPTION_SETTINGS_UPDATED: [
    "تعديل إعدادات الاشتراكات",
    "Subscription settings changed",
  ],
  SUBSCRIPTION_CANCELLED: ["إلغاء اشتراك", "Subscription cancelled"],
  SUBSCRIPTION_TRAINER_SESSION_COMPLETED: [
    "اكتمال جلسة مدرب",
    "Trainer session completed",
  ],
  SUBSCRIPTION_TRAINER_SESSION_REVERSED: [
    "إلغاء جلسة مدرب مسجّلة",
    "Trainer session taken back",
  ],
  SUBSCRIPTION_CANCEL_REQUESTED: ["طلب إلغاء اشتراك", "Cancel requested"],
  SUBSCRIPTION_FIRST_VISIT_STARTED: [
    "بدء اشتراك بأول حضور",
    "Subscription started on the first attendance",
  ],
  SUBSCRIPTION_AUTO_STARTED: [
    "بدء اشتراك لم يحضر صاحبه",
    "Subscription started without attendance",
  ],
  SUBSCRIPTION_CANCEL_FIRST_APPROVED: [
    "موافقة أولى على إلغاء اشتراك",
    "Cancel approved, first step",
  ],
  SUBSCRIPTION_CANCEL_REJECTED: [
    "رفض طلب إلغاء اشتراك",
    "Cancel request rejected",
  ],
  SUBSCRIPTION_CANCEL_REQUEST_WITHDRAWN: [
    "سحب طلب إلغاء اشتراك",
    "Cancel request withdrawn",
  ],
  SUBSCRIPTION_TRANSFERRED: [
    "تحويل اشتراك بين عضوين",
    "Subscription transferred",
  ],
  SUBSCRIPTION_TRANSFERRED_OUT: [
    "تحويل اشتراك إلى عضو آخر",
    "Subscription given to another member",
  ],
  SUBSCRIPTION_TRANSFERRED_IN: [
    "استلام اشتراك من عضو آخر",
    "Subscription received from another member",
  ],
  SUBSCRIPTION_TRANSFER_REQUESTED: ["طلب تحويل اشتراك", "Transfer requested"],
  SUBSCRIPTION_TRANSFER_FIRST_APPROVED: [
    "موافقة أولى على تحويل اشتراك",
    "Transfer approved, first step",
  ],
  SUBSCRIPTION_TRANSFER_REJECTED: [
    "رفض طلب تحويل اشتراك",
    "Transfer request rejected",
  ],
  SUBSCRIPTION_TRANSFER_REQUEST_CANCELLED: [
    "سحب طلب تحويل اشتراك",
    "Transfer request withdrawn",
  ],
  REFERRAL_REWARD_GRANTED: ["منح مكافأة دعوة صديق", "Invite reward given"],
  REFERRAL_REWARD_SKIPPED: [
    "عدم منح مكافأة دعوة صديق",
    "Invite reward not given",
  ],
  // Leads
  LEAD_CREATED: ["إضافة عميل محتمل", "Lead added"],
  LEAD_UPDATED: ["تعديل عميل محتمل", "Lead changed"],
  LEAD_FOLLOW_UP_RECORDED: [
    "تسجيل متابعة عميل محتمل",
    "Lead follow-up recorded",
  ],
  LEAD_CONVERTED: ["تحويل عميل محتمل إلى عضو", "Lead became a member"],
  LEAD_VISIT_RATED: ["تقييم الضيف لزيارته", "Guest rated the visit"],
  INVITE_OVERRIDE_REQUESTED: ["طلب تجاوز حد الدعوات", "Invitation limit override requested"],
  INVITE_OVERRIDE_APPROVED: ["موافقة على تجاوز حد الدعوات", "Invitation limit override approved"],
  INVITE_OVERRIDE_REJECTED: ["رفض تجاوز حد الدعوات", "Invitation limit override rejected"],
  INVITE_OVERRIDE_WITHDRAWN: ["سحب طلب تجاوز حد الدعوات", "Invitation limit override withdrawn"],
  // Packages
  PLAN_CREATED: ["إضافة باقة", "Package added"],
  PLAN_UPDATED: ["تعديل باقة", "Package changed"],
  PLAN_ARCHIVED: ["أرشفة باقة", "Package archived"],
  PLAN_UNARCHIVED: ["استعادة باقة من الأرشيف", "Package restored"],
  PLAN_BRANCH_PRICE_SET: [
    "تحديد سعر باقة لفرع",
    "Package price set for a branch",
  ],
  PLAN_BRANCH_PRICE_REMOVED: [
    "إزالة سعر باقة لفرع",
    "Package price removed for a branch",
  ],
  PLAN_CHANGE_DAYS_SET: ["تحديد أيام تغيير باقة", "Package change days set"],
  PLAN_SERVICES_SET: ["تحديد خدمات باقة", "Package services set"],
  PLAN_TYPE_CREATED: ["إضافة نوع باقة", "Package type added"],
  PLAN_TYPE_UPDATED: ["تعديل نوع باقة", "Package type changed"],
  MEMBERSHIP_POLICY_CREATED: ["إضافة سياسة عضوية", "Membership policy added"],
  MEMBERSHIP_POLICY_VERSION_CREATED: [
    "نسخة جديدة من سياسة عضوية",
    "New version of a membership policy",
  ],
  MEMBERSHIP_POLICY_CAPABILITY_SETTING_CREATED: [
    "إضافة إعداد لسياسة عضوية",
    "Membership policy setting added",
  ],
  MEMBERSHIP_POLICY_CAPABILITY_SETTING_UPDATED: [
    "تعديل إعداد سياسة عضوية",
    "Membership policy setting changed",
  ],
  // Money
  PAYMENT_COLLECTED: ["تحصيل دفعة", "Payment collected"],
  PAYMENT_REFUNDED: ["استرداد دفعة", "Payment refunded"],
  PAYMENT_ALLOCATED: ["توزيع دفعة على فاتورة", "Payment applied to an invoice"],
  PAYMENT_ALLOCATION_RELEASED: [
    "فك توزيع دفعة",
    "Payment released from an invoice",
  ],
  PAYMENT_ALLOCATION_REVERSED: [
    "عكس توزيع دفعة",
    "Payment application reversed",
  ],
  INVOICE_ISSUED: ["إصدار فاتورة", "Invoice issued"],
  CREDIT_NOTE_ISSUED: ["إصدار إشعار دائن", "Credit note issued"],
  CASH_SESSION_OPENED: ["فتح وردية نقدية", "Cash session opened"],
  CASH_SESSION_CLOSED: ["إغلاق وردية نقدية", "Cash session closed"],
  FINANCIAL_PERIOD_CREATED: ["إنشاء فترة مالية", "Financial period created"],
  FINANCIAL_PERIOD_SUBMITTED_FOR_REVIEW: [
    "إرسال فترة مالية للمراجعة",
    "Financial period sent for review",
  ],
  FINANCIAL_PERIOD_CLOSED: ["إقفال فترة مالية", "Financial period closed"],
  FINANCIAL_PERIOD_REOPENED: [
    "إعادة فتح فترة مالية",
    "Financial period reopened",
  ],
  // Store
  POS_SALE_COMPLETED: ["إتمام بيع", "Sale completed"],
  POS_SALE_CANCELLED: ["إلغاء بيع", "Sale cancelled"],
  POS_SALE_ATTEMPT_RESOLVED: ["تسوية محاولة بيع", "Sale attempt settled"],
  POS_SALE_ATTEMPT_VOIDED: ["إبطال محاولة بيع", "Sale attempt voided"],
  POS_HELD_ORDER_DISCARDED: ["حذف طلب معلّق", "Held order removed"],
  PRODUCT_CREATED: ["إضافة منتج", "Product added"],
  PRODUCT_UPDATED: ["تعديل منتج", "Product changed"],
  PRODUCT_ARCHIVED: ["أرشفة منتج", "Product archived"],
  PRODUCT_RESTORED: ["استعادة منتج", "Product restored"],
  PRODUCT_IMAGE_ADDED: ["إضافة صورة لمنتج", "Product picture added"],
  PRODUCT_IMAGE_REMOVED: ["إزالة صورة منتج", "Product picture removed"],
  PRODUCT_IMAGES_REORDERED: ["ترتيب صور منتج", "Product pictures reordered"],
  PRODUCT_BARCODE_ASSIGNED: ["إضافة باركود لمنتج", "Product barcode added"],
  PRODUCT_BARCODE_REUSED: [
    "إعادة استخدام باركود",
    "Product barcode used again",
  ],
  PRODUCT_BARCODE_RETIRED: ["إيقاف باركود", "Product barcode retired"],
  PRODUCT_CATEGORY_CREATED: ["إضافة تصنيف منتجات", "Product category added"],
  PRODUCT_CATEGORY_UPDATED: ["تعديل تصنيف منتجات", "Product category changed"],
  PRODUCT_CATEGORY_ARCHIVED: [
    "أرشفة تصنيف منتجات",
    "Product category archived",
  ],
  CATALOG_UNIT_CREATED: ["إضافة وحدة قياس", "Unit of measure added"],
  CATALOG_UNIT_UPDATED: ["تعديل وحدة قياس", "Unit of measure changed"],
  STOCK_OPENED: ["تسجيل رصيد أول المدة", "Opening stock recorded"],
  STOCK_ADJUSTED: ["تعديل كمية المخزون", "Stock adjusted"],
  STOCK_THRESHOLD_SET: ["تحديد حد نقص المخزون", "Low-stock limit set"],
  // Services
  SERVICE_CREATED: ["إضافة خدمة", "Service added"],
  SERVICE_UPDATED: ["تعديل خدمة", "Service changed"],
  SERVICE_CATEGORY_CREATED: ["إضافة تصنيف خدمات", "Service category added"],
  SERVICE_CATEGORY_UPDATED: ["تعديل تصنيف خدمات", "Service category changed"],
  SERVICE_BRANCH_PRICE_SET: [
    "تحديد سعر خدمة لفرع",
    "Service price set for a branch",
  ],
  SERVICE_BRANCH_PRICE_REMOVED: [
    "إزالة سعر خدمة لفرع",
    "Service price removed for a branch",
  ],
  SERVICE_SPECIALISTS_SET: ["تحديد أخصائيي خدمة", "Service specialists set"],
  SERVICE_SETTINGS_UPDATED: [
    "تعديل إعدادات الخدمات",
    "Service settings changed",
  ],
  SERVICE_SOLD: ["بيع خدمة", "Service sold"],
  SERVICE_USED: ["استخدام خدمة", "Service used"],
  SERVICE_USE_REVERSED: ["إلغاء استخدام خدمة", "Service use reversed"],
  SERVICE_BOOKING_CREATED: ["إضافة حجز", "Booking added"],
  SERVICE_BOOKING_CONFIRMED: ["تأكيد حجز", "Booking confirmed"],
  SERVICE_BOOKING_COMPLETED: ["إتمام حجز", "Booking completed"],
  SERVICE_BOOKING_CANCELLED: ["إلغاء حجز", "Booking cancelled"],
  SERVICE_BOOKING_NO_SHOW: ["تسجيل عدم حضور حجز", "Booking marked as no-show"],
  // Staff
  STAFF_CREATED: ["إضافة موظف", "Staff member added"],
  STAFF_UPDATED: ["تعديل بيانات موظف", "Staff details changed"],
  STAFF_ENABLED: ["تفعيل حساب موظف", "Staff account turned on"],
  STAFF_DISABLED: ["تعطيل حساب موظف", "Staff account turned off"],
  STAFF_ASSIGNMENTS_CHANGED: [
    "تغيير أدوار موظف وفروعه",
    "Staff roles and branches changed",
  ],
  STAFF_PASSWORD_RESET: ["إعادة تعيين كلمة مرور موظف", "Staff password reset"],
  STAFF_PHOTO_UPDATED: ["تغيير صورة موظف", "Staff photo changed"],
  STAFF_PHOTO_REMOVED: ["إزالة صورة موظف", "Staff photo removed"],
  STAFF_NOTIFICATIONS_UPDATED: ["تعديل تنبيهات موظف", "Staff alerts changed"],
  STAFF_LOGIN_SUCCEEDED: ["دخول موظف إلى النظام", "Staff signed in"],
  STAFF_LOGIN_FAILED: ["محاولة دخول فاشلة", "Failed sign-in"],
  STAFF_LOGOUT: ["خروج موظف من النظام", "Staff signed out"],
  PASSWORD_CHANGED: ["تغيير كلمة المرور", "Password changed"],
  REFRESH_SESSION_REVOKED: ["إنهاء جلسة دخول", "Session ended"],
  REFRESH_TOKEN_REUSED: [
    "محاولة استخدام جلسة منتهية",
    "Ended session used again",
  ],
  OWNER_CREATED: ["إنشاء حساب المالك", "Owner account created"],
  CUSTOM_ROLE_CREATED: ["إضافة دور", "Role added"],
  CUSTOM_ROLE_CLONED: ["نسخ دور", "Role copied"],
  CUSTOM_ROLE_UPDATED: ["تعديل دور", "Role changed"],
  CUSTOM_ROLE_DELETED: ["حذف دور", "Role deleted"],
  ROLE_PERMISSIONS_CHANGED: ["تغيير صلاحيات دور", "Role permissions changed"],
  ROLE_PERMISSIONS_RESET: [
    "إعادة صلاحيات دور إلى الأصل",
    "Role permissions reset",
  ],
  // Work: files, contracts, attendance, leave, shifts, teams, payroll
  HR_EMPLOYEE_CREATED: ["إنشاء ملف موظف", "Employee file created"],
  HR_EMPLOYEE_UPDATED: ["تعديل ملف موظف", "Employee file changed"],
  HR_EMPLOYMENT_PERIOD_CREATED: ["بدء فترة توظيف", "Employment started"],
  HR_EMPLOYMENT_PERIOD_CLOSED: ["انتهاء فترة توظيف", "Employment ended"],
  HR_EMPLOYMENT_PLACEMENT_CREATED: ["إضافة مكان عمل", "Workplace added"],
  HR_EMPLOYMENT_PLACEMENT_CLOSED: ["انتهاء مكان عمل", "Workplace ended"],
  HR_EMPLOYMENT_TRANSFERRED: [
    "نقل موظف إلى فرع آخر",
    "Employee moved to another branch",
  ],
  HR_CONTRACT_CREATED: ["إنشاء عقد عمل", "Work contract created"],
  HR_CONTRACT_TERMINATED: ["إنهاء عقد عمل", "Work contract ended"],
  HR_CONTRACT_VERSION_CREATED: [
    "نسخة جديدة من عقد عمل",
    "New version of a work contract",
  ],
  HR_CONTRACT_VERSION_DRAFT_UPDATED: [
    "تعديل مسودة عقد عمل",
    "Work contract draft changed",
  ],
  HR_CONTRACT_VERSION_SUBMITTED: [
    "إرسال عقد عمل للاعتماد",
    "Work contract sent for approval",
  ],
  HR_CONTRACT_VERSION_APPROVED: ["اعتماد عقد عمل", "Work contract approved"],
  HR_ATTENDANCE_RECORDED: ["تسجيل حضور موظف", "Staff attendance recorded"],
  HR_ATTENDANCE_CORRECTION_REQUESTED: [
    "طلب تصحيح حضور",
    "Attendance correction requested",
  ],
  HR_ATTENDANCE_CORRECTION_APPROVED: [
    "قبول تصحيح حضور",
    "Attendance correction approved",
  ],
  HR_ATTENDANCE_CORRECTION_REJECTED: [
    "رفض تصحيح حضور",
    "Attendance correction rejected",
  ],
  HR_ATTENDANCE_SETTINGS_UPDATED: [
    "تعديل إعدادات الحضور",
    "Attendance settings changed",
  ],
  HR_LEAVE_REQUESTED: ["طلب إجازة", "Leave requested"],
  HR_LEAVE_APPROVED: ["قبول إجازة", "Leave approved"],
  HR_LEAVE_REJECTED: ["رفض إجازة", "Leave rejected"],
  HR_LEAVE_CANCELLED: ["إلغاء إجازة", "Leave cancelled"],
  HR_LEAVE_ALLOWANCE_SET: ["تحديد رصيد إجازات", "Leave allowance set"],
  HR_LEAVE_TYPE_CREATED: ["إضافة نوع إجازة", "Leave type added"],
  HR_LEAVE_TYPE_UPDATED: ["تعديل نوع إجازة", "Leave type changed"],
  HR_SHIFTS_ASSIGNED: ["توزيع ورديات", "Shifts assigned"],
  HR_SHIFTS_CLEARED: ["مسح ورديات", "Shifts cleared"],
  HR_SHIFT_ROTATION_GENERATED: ["إنشاء تدوير ورديات", "Shift rotation created"],
  HR_SHIFT_TEMPLATE_CREATED: ["إضافة قالب وردية", "Shift template added"],
  HR_SHIFT_TEMPLATE_UPDATED: ["تعديل قالب وردية", "Shift template changed"],
  HR_SHIFT_TEMPLATE_DELETED: ["حذف قالب وردية", "Shift template deleted"],
  HR_TEAM_CREATED: ["إضافة فريق", "Team added"],
  HR_TEAM_UPDATED: ["تعديل فريق", "Team changed"],
  HR_TEAM_MEMBERS_CHANGED: ["تغيير أعضاء فريق", "Team members changed"],
  HR_PAYROLL_CALCULATED: ["حساب الرواتب", "Payroll calculated"],
  HR_PAYROLL_RECALCULATED: ["إعادة حساب الرواتب", "Payroll calculated again"],
  HR_PAYROLL_REVIEWED: ["مراجعة الرواتب", "Payroll reviewed"],
  HR_PAYROLL_RETURNED: ["إعادة الرواتب للتعديل", "Payroll sent back"],
  HR_PAYROLL_APPROVED: ["اعتماد الرواتب", "Payroll approved"],
  HR_PAYROLL_PAID: ["صرف راتب", "Salary paid"],
  HR_PAYROLL_CLOSED: ["إقفال شهر الرواتب", "Payroll month closed"],
  HR_PAYROLL_LINE_ADDED: ["إضافة بند إلى راتب", "Payslip line added"],
  HR_PAYROLL_LINE_REMOVED: ["إزالة بند من راتب", "Payslip line removed"],
  HR_PAYROLL_DEDUCTION_WAIVED: [
    "التنازل عن خصم من راتب",
    "Payslip deduction waived",
  ],
  HR_PAYROLL_SETTINGS_UPDATED: [
    "تعديل إعدادات الرواتب",
    "Payroll settings changed",
  ],
  HR_STAFF_SCREENS_SETTINGS_UPDATED: [
    "تعديل شاشات الموظفين",
    "Staff screens changed",
  ],
  // WhatsApp
  WHATSAPP_ACCOUNT_CREATED: ["إضافة رقم واتساب", "WhatsApp number added"],
  WHATSAPP_ACCOUNT_UPDATED: ["تعديل رقم واتساب", "WhatsApp number changed"],
  WHATSAPP_ACCOUNT_ARCHIVED: ["أرشفة رقم واتساب", "WhatsApp number archived"],
  WHATSAPP_ACCOUNT_LINK_STARTED: [
    "بدء ربط رقم واتساب",
    "WhatsApp linking started",
  ],
  WHATSAPP_ACCOUNT_UNLINKED: ["فك ربط رقم واتساب", "WhatsApp number unlinked"],
  WHATSAPP_ACCOUNT_LOGGED_OUT: [
    "انقطاع ربط رقم واتساب",
    "WhatsApp number signed out",
  ],
  WHATSAPP_MESSAGE_QUEUED: [
    "إضافة رسالة إلى قائمة الإرسال",
    "Message put in the queue",
  ],
  WHATSAPP_MESSAGE_CANCELLED: ["إلغاء رسالة", "Message cancelled"],
  WHATSAPP_MESSAGES_RELEASED: [
    "استئناف رسائل متوقفة",
    "Held messages released",
  ],
  WHATSAPP_TEST_MESSAGE_SENT: ["إرسال رسالة تجربة", "Test message sent"],
  WHATSAPP_CONSENT_CHANGED: [
    "تغيير موافقة استقبال الرسائل",
    "Message consent changed",
  ],
  WHATSAPP_SETTINGS_UPDATED: [
    "تعديل إعدادات واتساب",
    "WhatsApp settings changed",
  ],
  WHATSAPP_AUTOMATION_UPDATED: [
    "تعديل رسالة تلقائية",
    "Automatic message changed",
  ],
  WHATSAPP_DAILY_SUMMARY_UPDATED: [
    "تعديل ملخص النادي اليومي",
    "Daily club summary changed",
  ],
  WHATSAPP_TEMPLATE_CREATED: ["إضافة قالب رسالة", "Message template added"],
  WHATSAPP_TEMPLATE_UPDATED: ["تعديل قالب رسالة", "Message template changed"],
  WHATSAPP_TEMPLATE_ARCHIVED: ["أرشفة قالب رسالة", "Message template archived"],
  WHATSAPP_TEMPLATE_RESTORED: [
    "استعادة قالب رسالة",
    "Message template restored",
  ],
  WHATSAPP_TEMPLATE_DEFAULTS_LOADED: [
    "تحميل القوالب الجاهزة",
    "Ready templates loaded",
  ],
  // The club and the system
  BRANCH_CREATED: ["إضافة فرع", "Branch added"],
  BRANCH_UPDATED: ["تعديل فرع", "Branch changed"],
  BRANCH_HOURS_UPDATED: ["تعديل مواعيد فرع", "Branch hours changed"],
  BRANCH_CLOSURE_CREATED: ["إضافة يوم إغلاق لفرع", "Branch closing day added"],
  BRANCH_CLOSURE_DELETED: ["حذف يوم إغلاق لفرع", "Branch closing day deleted"],
  CLUB_BRANDING_UPDATED: ["تعديل هوية النادي", "Club identity changed"],
  COUNTER_CUSTOMIZATION_UPDATED: [
    "تخصيص شاشات الاستقبال والمبيعات",
    "Front desk screens customized",
  ],
  SCREEN_LAYOUT_UPDATED: ["تخصيص شاشة", "Screen customized"],
  DASHBOARD_CUSTOMIZATION_ACCESS_UPDATED: [
    "تغيير من يخصص لوحة التحكم",
    "Who may customize the dashboard changed",
  ],
  DASHBOARD_CUSTOMIZATION_ACCESS_RESET: [
    "إعادة تخصيص لوحة التحكم إلى الأصل",
    "Dashboard customizing reset",
  ],
  NOTIFICATION_SETTINGS_UPDATED: [
    "تعديل مركز التنبيهات",
    "Alert settings changed",
  ],
  OUTBOX_DEAD_LETTER_REPLAYED: [
    "إعادة تشغيل حدث متعثر",
    "Stuck event run again",
  ],
  OUTBOX_CONSUMER_DEAD_LETTER_REPLAYED: [
    "إعادة تسليم حدث متعثر",
    "Stuck event delivered again",
  ],
};

/** What happened, in the reader's language. A step the app does not know yet keeps its code. */
export function activityText(action: string, isArabic: boolean): string {
  const words = ACTIVITY_WORDS[action];
  return words ? words[isArabic ? 0 : 1] : action;
}

// The first match wins, so a longer beginning stands before a shorter one. Each names the section whose drawing and
// colour the step carries, the same as in the menu.
const SECTIONS: [start: string, section: AppIconName][] = [
  ["MEMBER_FOLLOW_UP", "followUps"],
  ["MEMBERSHIP_POLICY", "policies"],
  ["MEMBERS_IMPORTED", "import"],
  ["MEMBER_CREATED", "memberCreate"],
  ["MEMBER_ENROLLED", "memberCreate"],
  ["MEMBER_POINTS", "pointsSettings"],
  ["POINT_RATE", "pointsSettings"],
  ["MEMBER", "members"],
  ["SUBSCRIPTION_FROZEN", "frozenSubscriptions"],
  ["SUBSCRIPTION_UNFROZEN", "frozenSubscriptions"],
  ["SUBSCRIPTION_CANCEL", "cancelSettings"],
  ["SUBSCRIPTION_TRANSFER", "transferSettings"],
  ["SUBSCRIPTION_UPGRADED", "changeSettings"],
  ["SUBSCRIPTION_INSTALMENTS", "instalmentSettings"],
  ["SUBSCRIPTION_SETTINGS", "subscriptionSettings"],
  ["SUBSCRIPTION", "subscriptions"],
  ["REFERRAL", "inviteFriend"],
  ["LEAD", "leads"],
  ["INVITE_OVERRIDE", "leads"],
  ["PLAN", "plans"],
  ["INVOICE", "invoices"],
  ["CREDIT_NOTE", "invoices"],
  ["PAYMENT", "cash"],
  ["CASH", "cash"],
  ["FINANCIAL", "reports"],
  ["POS", "pos"],
  ["PRODUCT_CATEGORY", "categories"],
  ["PRODUCT", "products"],
  ["CATALOG", "products"],
  ["STOCK", "products"],
  ["SERVICE_BOOKING", "serviceBookings"],
  ["SERVICE", "services"],
  ["HR_ATTENDANCE", "staffAttendance"],
  ["HR_LEAVE", "staffLeaves"],
  ["HR_SHIFT_TEMPLATE", "shiftTemplates"],
  ["HR_SHIFT_ROTATION", "shiftRotation"],
  ["HR_SHIFT", "shiftPlanner"],
  ["HR_PAYROLL", "payroll"],
  ["HR_STAFF_SCREENS", "staffScreens"],
  ["HR", "staffUsers"],
  ["CUSTOM_ROLE", "roles"],
  ["ROLE", "roles"],
  ["STAFF_CREATED", "staffCreate"],
  ["STAFF", "staffUsers"],
  ["OWNER", "staffUsers"],
  ["PASSWORD", "roles"],
  ["REFRESH", "roles"],
  ["WHATSAPP_TEMPLATE", "whatsappTemplates"],
  ["WHATSAPP_CONSENT", "whatsappConsents"],
  ["WHATSAPP_ACCOUNT", "whatsappAccounts"],
  ["WHATSAPP_MESSAGE", "whatsappMessages"],
  ["WHATSAPP", "whatsappSettings"],
  ["BRANCH", "branches"],
  ["CLUB_BRANDING", "branding"],
  ["DASHBOARD", "dashboardSettings"],
  ["SCREEN_LAYOUT", "dashboardSettings"],
  ["COUNTER", "dashboardSettings"],
  ["NOTIFICATION", "notifications"],
  ["OUTBOX", "liveSync"],
];

export function activitySection(action: string): AppIconName {
  return SECTIONS.find(([start]) => action.startsWith(start))?.[1] ?? "audit";
}

/** The kinds of record that people look for most, for the audit log's filter. */
export const RECORD_KINDS: Record<string, Words> = {
  member: ["عضو", "Member"],
  subscription: ["اشتراك", "Subscription"],
  payment: ["دفعة", "Payment"],
  invoice: ["فاتورة", "Invoice"],
  credit_note: ["إشعار دائن", "Credit note"],
  cash_session: ["وردية نقدية", "Cash session"],
  lead: ["عميل محتمل", "Lead"],
  plan: ["باقة", "Package"],
  user: ["حساب موظف", "Staff account"],
  role: ["دور", "Role"],
  branch: ["فرع", "Branch"],
  pos_sale: ["بيع", "Sale"],
  product: ["منتج", "Product"],
  service: ["خدمة", "Service"],
  service_booking: ["حجز", "Booking"],
  employee_profile: ["ملف موظف", "Employee file"],
  leave_request: ["إجازة", "Leave"],
  payroll_period: ["شهر رواتب", "Payroll month"],
  whatsapp_message: ["رسالة واتساب", "WhatsApp message"],
};

export function recordKindText(entity: string, isArabic: boolean): string {
  const words = RECORD_KINDS[entity];
  return words ? words[isArabic ? 0 : 1] : entity;
}
