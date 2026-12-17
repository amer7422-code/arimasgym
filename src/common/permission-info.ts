import type { Permission } from './permissions';

// SEC-RBAC-01: how the roles screen shows each permission. Every permission sits in one group and has a
// short label and a plain explanation in Arabic. The Record type makes a new permission without an entry
// fail to compile, so a future function cannot be added without becoming customizable and explained.

export type PermissionGroup = 'ORGANIZATION' | 'STAFF_ROLES' | 'MEMBERS' | 'SUBSCRIPTIONS' | 'FINANCE' | 'ATTENDANCE' | 'STORE' | 'MARKETING' | 'REPORTS' | 'HR';

export const PERMISSION_GROUPS: readonly { key: PermissionGroup; name: string; description: string }[] = [
  { key: 'ORGANIZATION', name: 'المؤسسة والفروع', description: 'إعدادات الفروع وما يخص المؤسسة كلها.' },
  { key: 'STAFF_ROLES', name: 'الموظفون والأدوار', description: 'إدارة حسابات الموظفين وتعيين الأدوار وتخصيص الصلاحيات.' },
  { key: 'MEMBERS', name: 'الأعضاء والعملاء المحتملون', description: 'ملفات الأعضاء وبياناتهم ومتابعة العملاء المحتملين.' },
  { key: 'SUBSCRIPTIONS', name: 'الباقات والاشتراكات', description: 'الباقات وسياسات العضوية وبيع الاشتراكات وتجميدها وإلغاؤها.' },
  { key: 'FINANCE', name: 'المالية', description: 'التحصيل والاسترداد والفواتير والخزينة.' },
  { key: 'ATTENDANCE', name: 'الحضور', description: 'تسجيل دخول الأعضاء إلى الفرع.' },
  { key: 'STORE', name: 'المتجر والمخزون', description: 'المنتجات والأصناف والمخزون ونقطة البيع.' },
  { key: 'MARKETING', name: 'التسويق وواتساب', description: 'قوالب رسائل واتساب وإعدادات الربط مع المزوّد الرسمي.' },
  { key: 'REPORTS', name: 'التقارير والسجلات', description: 'التقارير وسجل التدقيق واستيراد البيانات.' },
  { key: 'HR', name: 'الموارد البشرية', description: 'ملفات الموظفين وفترات التوظيف والعقود وبيانات التعويضات التعاقدية.' },
];

export interface PermissionInfo {
  group: PermissionGroup;
  label: string;
  description: string;
}

export const PERMISSION_INFO: Record<Permission, PermissionInfo> = {
  'branch.manage': { group: 'ORGANIZATION', label: 'إدارة الفروع', description: 'إنشاء الفروع وتعديلها وضبط ساعات العمل والإغلاقات، وإعادة تشغيل الأحداث المتعثرة.' },
  'settings.view': { group: 'ORGANIZATION', label: 'فتح الإعدادات', description: 'فتح شاشة الإعدادات من القائمة الجانبية. ما بداخلها من فروع وموظفين وواتساب يبقى بصلاحياته الخاصة.' },
  'branding.manage': { group: 'ORGANIZATION', label: 'العلامة التجارية والهوية', description: 'تغيير اسم النادي وشعاره وألوانه ونمط ألوان الواجهة الذي يراه جميع الموظفين.' },
  'unit.manage': { group: 'ORGANIZATION', label: 'وحدات القياس', description: 'إضافة وحدات القياس المستخدمة في المنتجات لكل الفروع.' },
  'staff.manage': { group: 'STAFF_ROLES', label: 'إدارة الموظفين', description: 'إضافة موظفين في الفرع وتعديل بياناتهم وكلمات مرورهم وتفعيلهم أو إيقافهم.' },
  'staff.assign.manager': { group: 'STAFF_ROLES', label: 'تعيين مديري الفروع', description: 'منح دور مدير الفرع لموظف أو إدارة من يحمله.' },
  'staff.assign.accountant': { group: 'STAFF_ROLES', label: 'تعيين المحاسبين', description: 'منح دور المحاسب لموظف أو إدارة من يحمله.' },
  'staff.self.update': { group: 'STAFF_ROLES', label: 'تعديل بياناتي بنفسي', description: 'يسمح بتعديل اسم الحساب ورقم الهاتف والبريد للحساب الحالي فقط عبر PATCH /staff/me؛ ولا يمنح إدارة حسابات الموظفين أو تكليفاتهم.' },
  'role.manage': { group: 'STAFF_ROLES', label: 'تخصيص الأدوار والصلاحيات', description: 'تشغيل الصلاحيات وإيقافها لكل دور وإنشاء أدوار مخصصة. من يملكها يتحكم فعليا في النظام.' },
  'member.read': { group: 'MEMBERS', label: 'عرض الأعضاء', description: 'البحث عن الأعضاء وفتح ملفاتهم دون البيانات المالية.' },
  'member.finance.read': { group: 'MEMBERS', label: 'عرض البيانات المالية للأعضاء', description: 'رؤية أرصدة الأعضاء وكشوف حساباتهم واشتراكاتهم.' },
  'member.write': { group: 'MEMBERS', label: 'إضافة الأعضاء وتعديلهم', description: 'تسجيل أعضاء جدد وتعديل بياناتهم ونقلهم بين الفروع.' },
  'lead.manage': { group: 'MEMBERS', label: 'العملاء المحتملون', description: 'تسجيل العملاء المحتملين ومتابعتهم وتحويلهم إلى أعضاء.' },
  'plan.manage': { group: 'SUBSCRIPTIONS', label: 'إدارة الباقات', description: 'إنشاء باقات الفرع وتعديلها وأرشفتها. الباقات العامة لكل الفروع للمالك فقط.' },
  'membership.policy.manage': { group: 'SUBSCRIPTIONS', label: 'سياسات العضوية', description: 'ضبط قواعد التجميد والإلغاء وغيرها للفرع أو للمؤسسة.' },
  'subscription.sell': { group: 'SUBSCRIPTIONS', label: 'بيع الاشتراكات', description: 'بيع اشتراك جديد أو تجديده لعضو.' },
  'subscription.freeze': { group: 'SUBSCRIPTIONS', label: 'تجميد الاشتراكات', description: 'تجميد اشتراك عضو وإعادة تشغيله.' },
  'subscription.cancel': { group: 'SUBSCRIPTIONS', label: 'إلغاء الاشتراكات', description: 'إلغاء اشتراك عضو.' },
  'discount.apply': { group: 'SUBSCRIPTIONS', label: 'خصم على الاشتراك', description: 'منح خصم عند بيع اشتراك، في حدود الحد الأقصى للخصم في الباقة إن وُجد.' },
  'discount.unlimited': { group: 'SUBSCRIPTIONS', label: 'خصم غير محدود (تجاوز حد الباقة)', description: 'منح خصم أكبر من الحد الأقصى المحدد في الباقة. صلاحية حساسة تُسجَّل في سجل التدقيق.' },
  'member.identity.override': { group: 'MEMBERS', label: 'تجاوز متطلبات الهوية والسن', description: 'حفظ عضو دون وثيقة هوية، أو بيع التدريب الشخصي دون اشتراك جيم أو دون تاريخ ميلاد، مع كتابة السبب. تبقى شروط السن الخاصة بالباقة سارية.' },
  'member.contact.read': { group: 'MEMBERS', label: 'عرض بيانات ولي الأمر وجهة الطوارئ', description: 'رؤية اسم ولي الأمر وهاتفه وصلته، واسم جهة الطوارئ وهاتفها في ملف العضو.' },
  'member.identity.read': { group: 'MEMBERS', label: 'عرض رقم الهوية', description: 'رؤية رقم وثيقة الهوية في ملف العضو. من لا يملكها يرى أن الوثيقة مسجلة دون رقمها.' },
  'subscription.settings.manage': { group: 'SUBSCRIPTIONS', label: 'إعدادات الاشتراكات', description: 'ضبط السلوك الافتراضي عند إضافة عضو واشتراك لكل الفروع: هل الاشتراك اختياري، وشروط الهوية وولي الأمر والتدريب الشخصي، ومصادر الاشتراك.' },
  'member.followup.manage': { group: 'MEMBERS', label: 'متابعات الأعضاء', description: 'تحديد موعد المتابعة القادمة للعضو (اتصال أو واتساب أو زيارة)، وإنجازها أو إلغاؤها، وعرض قائمة المتابعات المستحقة في الفرع.' },
  'member.health.read': { group: 'MEMBERS', label: 'عرض الملف الرياضي والصحي', description: 'عرض الأهداف ومستوى اللياقة والإصابات والأمراض والأدوية والحساسية وإذن الطبيب. بيانات صحية حساسة.' },
  'member.health.write': { group: 'MEMBERS', label: 'تعديل الملف الرياضي والصحي', description: 'إدخال الملف الرياضي والصحي للعضو أو تعديله، عند التسجيل أو من ملف العضو. يُسجَّل في سجل التدقيق أي الحقول تغيّرت دون قيمها.' },
  'subscription.edit': { group: 'SUBSCRIPTIONS', label: 'تعديل الاشتراك', description: 'تعديل المدرب ومصدر الاشتراك والتفضيلات، ونقل تاريخ البداية قبل أول حضور مع كتابة السبب. لا يغيّر السعر.' },
  'subscription.seller.update': { group: 'SUBSCRIPTIONS', label: 'تحديث البائع', description: 'تغيير الموظف المسجل كبائع للاشتراك مع كتابة السبب.' },
  'subscription.activation': { group: 'SUBSCRIPTIONS', label: 'تفعيل / تعطيل الاشتراك', description: 'إيقاف الاشتراك مؤقتاً (لا دخول ولا أيام إضافية) ثم إعادة تفعيله، مع كتابة السبب.' },
  'subscription.freeze.backdate': { group: 'SUBSCRIPTIONS', label: 'تجميد الاشتراكات بأثر رجعي', description: 'بدء التجميد من تاريخ سابق ضمن الحد في إعدادات الاشتراكات، بشرط عدم وجود حضور بعد ذلك التاريخ.' },
  'subscription.expiring.manage': { group: 'SUBSCRIPTIONS', label: 'إدارة الاشتراكات المنتهية', description: 'عرض الاشتراكات القريبة من الانتهاء والمنتهية ومتابعة تجديدها.' },
  'payment.collect': { group: 'FINANCE', label: 'تحصيل المدفوعات', description: 'استلام دفعات الأعضاء وتسجيلها.' },
  'payment.refund': { group: 'FINANCE', label: 'استرداد المدفوعات', description: 'إرجاع مبلغ مدفوع إلى العضو.' },
  'payment.allocate': { group: 'FINANCE', label: 'توزيع المدفوعات', description: 'ربط الدفعات بالفواتير أو التراجع عن هذا الربط.' },
  'invoice.read': { group: 'FINANCE', label: 'عرض الفواتير', description: 'فتح الفواتير والبحث فيها.' },
  'invoice.issue': { group: 'FINANCE', label: 'إصدار الفواتير', description: 'إصدار فاتورة جديدة.' },
  'credit_note.issue': { group: 'FINANCE', label: 'إشعارات دائنة', description: 'إصدار إشعار دائن لتصحيح فاتورة.' },
  'cash.session': { group: 'FINANCE', label: 'الخزينة', description: 'فتح وردية الخزينة وإغلاقها.' },
  'checkin.record': { group: 'ATTENDANCE', label: 'تسجيل الحضور', description: 'تسجيل دخول العضو إلى الفرع. وهي الصلاحية الوحيدة المسموحة لجهاز الكشك.' },
  'product.read': { group: 'STORE', label: 'عرض المنتجات', description: 'رؤية المنتجات والأصناف والأسعار.' },
  'product.create': { group: 'STORE', label: 'إضافة المنتجات', description: 'إضافة منتج جديد.' },
  'product.update': { group: 'STORE', label: 'تعديل المنتجات', description: 'تعديل المنتج وصوره وأكواده.' },
  'product.delete': { group: 'STORE', label: 'أرشفة المنتجات', description: 'أرشفة منتج أو استعادته.' },
  'category.manage': { group: 'STORE', label: 'أصناف المنتجات', description: 'إنشاء أصناف المنتجات وتعديلها.' },
  'stock.read': { group: 'STORE', label: 'عرض المخزون', description: 'رؤية الكميات وحركات المخزون.' },
  'stock.adjust': { group: 'STORE', label: 'تعديل المخزون', description: 'إدخال رصيد افتتاحي أو تسوية أو حد إعادة الطلب.' },
  'pos.sell': { group: 'STORE', label: 'البيع في نقطة البيع', description: 'إتمام بيع منتجات في نقطة البيع.' },
  'pos.discount': { group: 'STORE', label: 'خصم في نقطة البيع', description: 'منح خصم على بيع في نقطة البيع.' },
  'pos.cancel': { group: 'STORE', label: 'إلغاء بيع', description: 'إلغاء عملية بيع في نقطة البيع.' },
  'order.read': { group: 'STORE', label: 'عرض المبيعات', description: 'رؤية عمليات البيع السابقة.' },
  'report.view': { group: 'REPORTS', label: 'التقارير', description: 'فتح التقارير المالية والتشغيلية للفرع.' },
  'audit.read': { group: 'REPORTS', label: 'سجل التدقيق', description: 'رؤية من غيّر ماذا ومتى.' },
  'import.run': { group: 'REPORTS', label: 'استيراد البيانات', description: 'استيراد الأعضاء من ملف.' },
  'whatsapp.template.manage': { group: 'MARKETING', label: 'قوالب واتساب', description: 'إنشاء قوالب رسائل واتساب وتعديلها وأرشفتها لكل الفروع. لا ترسل أي رسالة بنفسها.' },
  'whatsapp.settings.manage': { group: 'MARKETING', label: 'إعدادات واتساب', description: 'ضبط بيانات الربط مع واجهة واتساب الرسمية ورمز الدولة الافتراضي لكل الفروع.' },
  'whatsapp.account.manage': { group: 'MARKETING', label: 'حسابات واتساب', description: 'إضافة أرقام واتساب وربطها بمسح QR أو برمز ربط، وفك ربطها، وإرسال رسالة تجريبية لرقم موافق.' },
  'whatsapp.consent.manage': { group: 'MARKETING', label: 'موافقات واتساب', description: 'تسجيل موافقة العضو أو سحبها على الرسائل الخدمية والتسويقية عبر واتساب.' },
  'whatsapp.message.manage': { group: 'MARKETING', label: 'رسائل واتساب', description: 'إرسال رسالة واتساب لرقم موافق عبر طابور الإرسال، ورؤية سجل الرسائل، وإعادة إرسال المعلقة أو إلغاؤها.' },
  'hr.employee.read': { group: 'HR', label: 'عرض ملفات الموظفين', description: 'عرض ملفات الموظفين وسجلهم الوظيفي داخل الفروع المسموح بها فقط.' },
  'hr.employee.manage': { group: 'HR', label: 'إدارة ملفات الموظفين', description: 'إنشاء ملفات الموظفين وتعديل بياناتها الأساسية وربطها بحساب دخول موظف ضمن نطاق الفرع.' },
  'hr.employment.manage': { group: 'HR', label: 'إدارة فترات العمل والتكليفات', description: 'إنشاء فترات العمل والتكليفات الفرعية وإغلاقها مع حفظ التاريخ ومنع تجاوز نطاق الفروع.' },
  'hr.contracts.read': { group: 'HR', label: 'عرض عقود الموظفين', description: 'عرض بيانات العقود وإصداراتها وسجلها التاريخي دون بيانات التعويضات إلا بصلاحية منفصلة.' },
  'hr.contracts.create': { group: 'HR', label: 'إنشاء عقود الموظفين', description: 'إنشاء عقد موظف ومسودته التعاقدية الأولى.' },
  'hr.contracts.update': { group: 'HR', label: 'تعديل مسودات العقود', description: 'إنشاء إصدار تعاقدي جديد وتعديل المسودات غير المعتمدة فقط.' },
  'hr.contracts.submit': { group: 'HR', label: 'إرسال العقود للمراجعة', description: 'قفل مسودة العقد وإرسالها إلى مسار الاعتماد.' },
  'hr.contracts.approve': { group: 'HR', label: 'اعتماد العقود', description: 'اعتماد إصدار تعاقدي قيد المراجعة وتفعيل العقد وفق شروطه.' },
  'hr.contracts.terminate': { group: 'HR', label: 'إنهاء العقود', description: 'إنهاء العقد مع حفظ السبب والسجل التاريخي.' },
  'hr.compensation.read': { group: 'HR', label: 'عرض بيانات التعويضات', description: 'رؤية مبالغ الأجر والعملة ودورية الدفع المسجلة في الإصدار التعاقدي.' },
  'hr.compensation.manage': { group: 'HR', label: 'إدارة بيانات التعويضات', description: 'إضافة أو تعديل بيانات التعويضات في مسودات العقود فقط، دون احتساب الرواتب أو صرفها.' },
};
