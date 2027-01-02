import { useRef, useState, type ComponentProps } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { AppIcon, type AppIconName } from '../../shared/ui/AppIcon';
import { PhoneBackButton, showFromTop } from '../../shared/ui/PhoneBackButton';
import AdministrationPage from '../administration/AdministrationPage';
import AddMemberLayoutPanel from './AddMemberLayoutPanel';
import ScreenLayoutPanel from './ScreenLayoutPanel';
import NotificationSettingsPanel from './NotificationSettingsPanel';
import BrandIdentityPanel from './BrandIdentityPanel';
import InviteFriendSettingsPanel from './InviteFriendSettingsPanel';
import PayrollSettingsPanel from './PayrollSettingsPanel';
import ExpenseSettingsPanel from './ExpenseSettingsPanel';
import AdvanceSettingsPanel from './AdvanceSettingsPanel';
import PayExtraSettingsPanel from './PayExtraSettingsPanel';
import FollowUpSettingsPanel from './FollowUpSettingsPanel';
import AccountingSettingsPanel from './AccountingSettingsPanel';
import FinanceSettingsPanel from './FinanceSettingsPanel';
import InvoiceTemplatePanel from './InvoiceTemplatePanel';
import PaymentMethodsSettingsPanel from './PaymentMethodsSettingsPanel';
import AttendanceSettingsPanel from './AttendanceSettingsPanel';
import MemberEntrySettingsPanel from './MemberEntrySettingsPanel';
import StaffScreensSettingsPanel from './StaffScreensSettingsPanel';
import RegistrationSettingsPanel from './RegistrationSettingsPanel';
import ServicesSettingsPanel from './ServicesSettingsPanel';
import LiveSyncSettings from '../../shared/liveSync/LiveSyncSettings';
import type { ServiceSettings } from '../services/servicesShared';

// Settings, laid out in two levels: a group list (general, staff, subscriptions, communications) and the
// items of the chosen group. An item opens here, or, when it already has its own screen, links to it.
// Each item lists the permission that shows it, so a new setting is one entry in SETTINGS_GROUPS.

export type SettingsLink = 'roles' | 'policies' | 'plans' | 'whatsappSettings' | 'whatsappTemplates' | 'shiftTemplates' | 'staffLeaves' | 'shiftRequests' | 'subscriptionSettings';
type SettingsView = 'branding' | 'branches' | 'dashboard' | 'dashboardLayout' | 'staff' | 'registration' | 'inviteFriend' | 'addMemberLayout' | 'leadsLayout' | 'followUp' | 'followUpLayout' | 'membersLayout' | 'staffLayout' | 'trainersLayout' | 'trainerTargetsLayout' | 'peopleLayout' | 'fitnessLayout' | 'feedbackLayout' | 'tasksLayout' | 'shiftRequestsLayout' | 'reviewsLayout' | 'staffPointsLayout' | 'commissionsLayout' | 'advances' | 'advancesLayout' | 'payExtras' | 'payExtrasLayout' | 'receptionLayout' | 'memberEntry' | 'posLayout' | 'inventoryLayout' | 'invoicesLayout' | 'reportListsLayout' | 'targetsLayout' | 'salesTeamLayout' | 'paymentMethods' | 'offersLayout' | 'guidesLayout' | 'notificationCenter' | 'whatsappInboxLayout' | 'payroll' | 'expenses' | 'accounting' | 'accountingLayout' | 'financeSettings' | 'invoiceTemplate' | 'bankLayout' | 'assetsLayout' | 'budgetsLayout' | 'attendance' | 'staffScreens' | 'services' | 'liveSync';
// UI-ICONS-01: icons are names from the central registry, so a setting shares the icon and colour of its page.
type SettingsItem = { id: string; ar: [string, string]; en: [string, string]; icon: AppIconName; view?: SettingsView; link?: SettingsLink; allowed: boolean };
type SettingsGroup = { id: string; ar: [string, string]; en: [string, string]; icon: AppIconName; items: SettingsItem[] };

export type SettingsAccess = {
  branches: boolean;
  staff: boolean;
  dashboard: boolean;
  roles: boolean;
  policies: boolean;
  plans: boolean;
  whatsappSettings: boolean;
  whatsappTemplates: boolean;
  // MEM-ADD-004: customers and registration (subscription.settings.manage).
  registration: boolean;
  // HR-PAYROLL-05: payroll settings (hr.payroll.manage).
  payroll: boolean;
  // EXP-01: the expenses switch, approval limit and categories (expense.settings.manage).
  expenses?: boolean;
  // ADV-01: salary advances, per branch (advance.settings.manage).
  advances?: boolean;
  // PAY-EXTRAS-01: fixed allowances and overtime, per branch (pay.extras.manage).
  payExtras?: boolean;
  // FOLLOW-UP-01: the days allowed and the share to reach, per branch (followup.settings.manage).
  followUp?: boolean;
  // ACC-02: journals, other income and closing months, per branch (accounting.settings.manage).
  accounting?: boolean;
  // FIN-PAGES-01: the least cost of an asset, when a budget warns and the kinds of assets (finance.settings.manage).
  financeSettings?: boolean;
  // FIN-PAGES-01: the look of the printed invoice, per branch (invoice.template.manage).
  invoiceTemplate?: boolean;
  // SMALL-01: the ways each branch takes money from members (payment.methods.manage).
  paymentMethods?: boolean;
  // SET-ATT-01: grace minutes and the first day of the week, per branch (hr.shifts.manage).
  attendance: boolean;
  // HR-SCREENS-06: which tabs, reports and the trainer workspace show (hr.screens.manage).
  staffScreens: boolean;
  // SRV-01: the services switch and the service form layout (service.settings.manage).
  services: boolean;
  // SET-LAYOUT-04: the reception screen layout (membership.policy.manage).
  receptionLayout: boolean;
  // SET-DEBT-06: what the door does with a member who owes money, per branch (membership.policy.manage).
  memberEntry?: boolean;
  // SET-LAYOUT-04: the point of sale and invoices layouts (role.manage).
  salesLayout: boolean;
  // SET-NOTIFY-05: the notification centre's club-wide switches (role.manage).
  notificationCenter: boolean;
  // The subscription settings page, linked from the notification centre settings.
  subscriptionSettings?: boolean;
};

type Props = {
  isArabic: boolean;
  access: SettingsAccess;
  onNavigate: (section: SettingsLink) => void;
  branding: Omit<ComponentProps<typeof BrandIdentityPanel>, 'isArabic'>;
  onServicesSaved?: (settings: ServiceSettings) => void;
};

const GROUP_KEY = 'arimas.settings-group';
const VIEW_KEY = 'arimas.settings-view';

/** Another page opens Settings on one of its items: the choice is kept for this tab, as if it had been picked here. */
export function rememberSettingsView(groupId: string, view: SettingsView): void {
  sessionStorage.setItem(GROUP_KEY, groupId);
  sessionStorage.setItem(VIEW_KEY, view);
}

function settingsGroups(access: SettingsAccess): SettingsGroup[] {
  const groups: SettingsGroup[] = [
    {
      id: 'general', icon: 'settings',
      ar: ['عام', 'الهوية والتهيئة'], en: ['General', 'Identity and setup'],
      items: [
        { id: 'branding', view: 'branding', icon: 'branding', allowed: true, ar: ['العلامة التجارية والهوية', 'اسم النادي والشعار والألوان والمظهر'], en: ['Brand and identity', 'Club name, logo, colours and look'] },
        { id: 'branches', view: 'branches', icon: 'branches', allowed: access.branches, ar: ['الفروع والمواقع', 'العنوان والعملة والمنطقة الزمنية وساعات العمل'], en: ['Branches and locations', 'Address, currency, time zone and opening hours'] },
        // LIVE-SYNC-01: each staff member's own choice on their device, so it is open to everyone.
        { id: 'liveSync', view: 'liveSync', icon: 'liveSync', allowed: true, ar: ['التحديث التلقائي والاتصال', 'تحديث الشاشات وحدها، وانقطاع الاتصال، وحركة الواجهة'], en: ['Auto refresh and connection', 'Screens refresh by themselves, offline behaviour and interface motion'] },
        { id: 'dashboard', view: 'dashboard', icon: 'dashboardSettings', allowed: access.dashboard, ar: ['تجربة لوحة التحكم', 'من يمكنه تخصيص لوحة التحكم'], en: ['Dashboard experience', 'Who may customise the dashboard'] },
        { id: 'dashboardLayout', view: 'dashboardLayout', icon: 'home', allowed: access.salesLayout, ar: ['تخصيص لوحة التحكم', 'إظهار وإخفاء بطاقة الإيرادات والأزرار الملوّنة والأرقام ولوحة التنبيهات'], en: ['Customise the dashboard', 'Show or hide the revenue card, coloured buttons, numbers and alerts panel'] },
      ],
    },
    {
      id: 'staff', icon: 'staffUsers',
      ar: ['الموظفون والصلاحيات', 'الحسابات والأدوار'], en: ['Staff and access', 'Accounts and roles'],
      items: [
        { id: 'staff', view: 'staff', icon: 'staffUsers', allowed: access.staff, ar: ['الموظفون', 'الحسابات والتعيينات والفروع'], en: ['Staff', 'Accounts, assignments and branches'] },
        { id: 'roles', link: 'roles', icon: 'roles', allowed: access.roles, ar: ['الأدوار والصلاحيات', 'ما يمكن لكل دور فعله'], en: ['Roles and permissions', 'What each role can do'] },
        { id: 'payroll', view: 'payroll', icon: 'payroll', allowed: access.payroll, ar: ['الرواتب', 'قيمة يوم الخصم والرواتب النقدية والخصومات التلقائية'], en: ['Payroll', 'Day rate, cash salaries and automatic deductions'] },
        { id: 'attendance', view: 'attendance', icon: 'staffAttendance', allowed: access.attendance, ar: ['الحضور والورديات', 'مهلة التأخير والخروج المبكر وأول يوم في الأسبوع لكل فرع'], en: ['Attendance and shifts', 'Late and early-leave grace and the first day of the week, per branch'] },
        { id: 'staffScreens', view: 'staffScreens', icon: 'staffScreens', allowed: access.staffScreens, ar: ['شاشات الموظفين', 'إظهار تبويبات ملف الموظف والتقارير ومساحة المدرب'], en: ['Staff screens', 'Show the employee file tabs, staff reports and trainer workspace'] },
        // HR-PEOPLE-09.
        { id: 'peopleLayout', view: 'peopleLayout', icon: 'people', allowed: access.staffScreens, ar: ['تخصيص شؤون الموظفين', 'إظهار وإخفاء التوظيف والمستندات والإنذارات والتدريب والإعلانات، وما يُطلب في نماذجها'], en: ['Customise staff affairs', 'Show or hide hiring, documents, warnings, training and announcements, and what their forms ask for'] },
        // FIT-PLANS-01: role.manage, as for the trainers page.
        { id: 'fitnessLayout', view: 'fitnessLayout', icon: 'fitness', allowed: access.salesLayout, ar: ['تخصيص التمارين والتغذية', 'إظهار وإخفاء الخطط والقوالب والمكتبة والطباعة، وما يُطلب في خطة العضو'], en: ['Customise workouts and nutrition', 'Show or hide plans, templates, the library and printing, and what a plan asks for'] },
        { id: 'feedbackLayout', view: 'feedbackLayout', icon: 'suggestions', allowed: access.salesLayout, ar: ['تخصيص الشكاوى والمقترحات', 'إظهار وإخفاء التسجيل والتقييم والأرقام، وما يُطلب في كل حالة، وظهورها في تطبيق الأعضاء'], en: ['Customise complaints and suggestions', "Show or hide recording, rating and figures, what a case asks for, and the members' app"] },
        // SHIFT-SWAP-01: role.manage, as for team tasks.
        { id: 'shiftRequestsLayout', view: 'shiftRequestsLayout', icon: 'shiftRequests', allowed: access.salesLayout, ar: ['تخصيص طلبات الورديات', 'تشغيل وإيقاف تبديل الورديات وكل نوع من الأذونات، والسبب المطلوب، وأماكن ظهورها'], en: ['Customise shift requests', 'Switch shift swaps and each kind of permit on or off, the reason asked for, and where they show'] },
        // REVIEWS-01.
        // COMM-01: the rates themselves are on the page, for whoever holds commission.manage.
        { id: 'commissionsLayout', view: 'commissionsLayout', icon: 'commissions', allowed: access.salesLayout, ar: ['تخصيص العمولات', 'أجزاء الصفحة وأزرارها. النسب تُكتب من صفحة العمولات'], en: ['Customise commissions', 'The parts and buttons of the page. The rates are written on the commissions page'] },
        // ADV-01: the rules of each branch, and the parts of the page.
        { id: 'advances', view: 'advances', icon: 'advances', allowed: access.advances ?? false, ar: ['السلف', 'التشغيل وأقصى نسبة من الراتب وأيام الطلب وعدد المرات'], en: ['Salary advances', 'On or off, the most of the salary, the days and how many times'] },
        { id: 'advancesLayout', view: 'advancesLayout', icon: 'advances', allowed: access.salesLayout, ar: ['تخصيص صفحة السلف', 'أجزاء الصفحة وأزرارها'], en: ['Customise the advances page', 'The parts and buttons of the page'] },
        // PAY-EXTRAS-01: the same two, for the allowances and the overtime.
        { id: 'payExtras', view: 'payExtras', icon: 'payExtras', allowed: access.payExtras ?? false, ar: ['البدلات والإضافي', 'تشغيل كل منهما، ونسبة ساعة النهار والليل، وأقل مدة تُحسب'], en: ['Allowances and overtime', 'Each on or off, what a day and a night hour add, and the shortest time counted'] },
        // TRN-TARGETS-01: the targets themselves are written on the page, for whoever holds trainer.target.manage.
        { id: 'trainerTargetsLayout', view: 'trainerTargetsLayout', icon: 'trainerTargets', allowed: access.salesLayout, ar: ['تخصيص أهداف المدربين', 'ما يُكتب مع الهدف، وأجزاء الصفحة، وظهور الترتيب للمدربين'], en: ["Customise the trainers' targets", 'What is written with a target, the parts of the page, and whether trainers see where they stand'] },
        { id: 'payExtrasLayout', view: 'payExtrasLayout', icon: 'payExtras', allowed: access.salesLayout, ar: ['تخصيص صفحة البدلات والإضافي', 'أجزاء الصفحة وأزرارها'], en: ['Customise the allowances and overtime page', 'The parts and buttons of the page'] },
        // POINTS-01: what each thing is worth is on the page itself, for whoever holds hr.points.rules.
        { id: 'staffPointsLayout', view: 'staffPointsLayout', icon: 'staffPoints', allowed: access.salesLayout, ar: ['تخصيص النقاط والشارات', 'أجزاء الصفحة، ومنح الشارات، وظهور الترتيب للموظفين'], en: ['Customise points and badges', 'The parts of the page, giving badges, and the ranking for the staff'] },
        { id: 'reviewsLayout', view: 'reviewsLayout', icon: 'reviews', allowed: access.salesLayout, ar: ['تخصيص تقييمات الفريق', 'ما يُكتب في التقييم وما يُلزم قبل مشاركته، وأرقام الشهر التي تظهر بجانبه'], en: ['Customise team reviews', "What a review asks for, what sharing requires, and which of the month's figures stand beside it"] },
        // SMALL-01.
        { id: 'guidesLayout', view: 'guidesLayout', icon: 'guides', allowed: access.salesLayout, ar: ['تخصيص مكتبة الشروحات', 'القسم ورابط الفيديو وتاريخ التعديل'], en: ['Customise the how-to library', 'Section, video link and the day of the last change'] },
        // TASKS-01.
        { id: 'tasksLayout', view: 'tasksLayout', icon: 'tasks', allowed: access.salesLayout, ar: ['تخصيص مهام الفريق', 'إظهار وإخفاء الأرقام ومقارنة الفريق والتكرار والخطوات، وما يُطلب في كل مهمة'], en: ['Customise team tasks', 'Show or hide figures, the team comparison, repeating and steps, and what a task asks for'] },
        { id: 'staffLayout', view: 'staffLayout', icon: 'staffUsers', allowed: access.staffScreens, ar: ['تخصيص شاشة الموظفين', 'إظهار وإخفاء الأزرار ومنها «إضافة إلى الموارد البشرية»، وأجزاء الصف'], en: ['Customise the staff screen', 'Show or hide buttons, including Add to HR, and parts of each row'] },
        // TRN-TEAM-01: role.manage, as for the report lists.
        { id: 'trainersLayout', view: 'trainersLayout', icon: 'trainerWorkspace', allowed: access.salesLayout, ar: ['تخصيص صفحة المدربين', 'إظهار وإخفاء العبء والجدول واليوم والجلسات والغياب وأوقات الازدحام وأجزاء ملف المدرب وأزراره'], en: ['Customise the trainers page', 'Show or hide the load, schedule, today, sessions, missed ones, busy hours and the parts and buttons of a trainer’s file'] },
      ],
    },
    {
      id: 'customers', icon: 'memberCreate',
      ar: ['العملاء والتسجيل', 'إدارة تسجيل العملاء وهوياتهم'], en: ['Customers and registration', 'How members are registered and identified'],
      items: [
        { id: 'registration', view: 'registration', icon: 'registration', allowed: access.registration, ar: ['التسجيل والهوية', 'الصورة والهوية والبيانات الإلزامية وولي الأمر'], en: ['Registration and identity', 'Photo, identity, required details and guardian'] },
        // MEM-ADD-005: same permission as the registration rules (subscription.settings.manage).
        { id: 'addMemberLayout', view: 'addMemberLayout', icon: 'addMemberLayout', allowed: access.registration, ar: ['تخصيص شاشة الإضافة', 'إظهار وإخفاء الحقول والأزرار وما هو إلزامي'], en: ['Customise the add-member screen', 'Show or hide fields and buttons, and what is required'] },
        // UI-KIT-02: same permission as the registration rules (subscription.settings.manage).
        { id: 'leadsLayout', view: 'leadsLayout', icon: 'leads', allowed: access.registration, ar: ['تخصيص شاشة العملاء المحتملين', 'إظهار وإخفاء الحقول والأزرار والأعمدة وما هو إلزامي'], en: ['Customise the leads screen', 'Show or hide fields, buttons and columns, and what is required'] },
        { id: 'membersLayout', view: 'membersLayout', icon: 'members', allowed: access.registration, ar: ['تخصيص شاشة الأعضاء', 'إظهار وإخفاء الأزرار وأعمدة الجدول'], en: ['Customise the members screen', 'Show or hide buttons and table columns'] },
        // FOLLOW-UP-01: the texts and the steps themselves are written on the page.
        { id: 'followUp', view: 'followUp', icon: 'calls', allowed: access.followUp ?? false, ar: ['المكالمات والمتابعة', 'أيام السماح بعد الموعد، ونسبة الالتزام المطلوبة من كل فرع'], en: ['Calls and follow-up', 'The days allowed after a date, and the share asked of each branch'] },
        { id: 'followUpLayout', view: 'followUpLayout', icon: 'calls', allowed: access.salesLayout, ar: ['تخصيص المكالمات والمتابعة', 'ما يُكتب عن كل تواصل وما هو إلزامي، والنتائج، وأزرار الصفحة وأجزاؤها'], en: ['Customise calls and follow-up', 'What is written about a contact and what is required, the results, and the buttons and parts of the page'] },
        // REF-001: same permission as the registration rules (subscription.settings.manage).
        { id: 'inviteFriend', view: 'inviteFriend', icon: 'inviteFriend', allowed: access.registration, ar: ['دعوة صديق', 'التفعيل وصلاحية رمز الصديق ومكافأة الداعي'], en: ['Invite a friend', "On or off, the friend's pass and the inviter's reward"] },
      ],
    },
    {
      id: 'subscriptions', icon: 'subscriptionsGroup',
      ar: ['الاشتراكات', 'السياسات والباقات'], en: ['Subscriptions', 'Policies and packages'],
      items: [
        { id: 'policies', link: 'policies', icon: 'policies', allowed: access.policies, ar: ['سياسات العضوية', 'التجميد والتمديد والقواعد'], en: ['Membership policies', 'Freezes, extensions and rules'] },
        { id: 'plans', link: 'plans', icon: 'plans', allowed: access.plans, ar: ['الباقات', 'الأسعار والمدد'], en: ['Packages', 'Prices and durations'] },
        // SMALL-01.
        { id: 'offersLayout', view: 'offersLayout', icon: 'offers', allowed: access.salesLayout, ar: ['تخصيص العروض والكوبونات', 'أعمدة القائمة وزر التنزيل، وخانة الكوبون عند البيع'], en: ['Customise offers and coupons', 'The columns, the download button, and the coupon box in a sale'] },
      ],
    },
    {
      id: 'receptionSales', icon: 'pos',
      ar: ['الاستقبال والمبيعات', 'شاشات الاستقبال ونقطة البيع والفواتير'], en: ['Reception and sales', 'Reception, point of sale and invoice screens'],
      items: [
        { id: 'receptionLayout', view: 'receptionLayout', icon: 'checkins', allowed: access.receptionLayout, ar: ['تخصيص شاشة الاستقبال', 'إظهار وإخفاء سطور النتيجة وعمود السبب'], en: ['Customise reception', 'Show or hide result lines and the reason column'] },
        { id: 'memberEntry', view: 'memberEntry', icon: 'cash', allowed: access.memberEntry ?? false, ar: ['قاعدة دخول المدينين', 'منع العضو المدين أو السماح له مع تنبيه، ومن أي مبلغ'], en: ['Entry rule for members who owe money', 'Block or allow with a warning, and from what amount'] },
        { id: 'posLayout', view: 'posLayout', icon: 'pos', allowed: access.salesLayout, ar: ['تخصيص نقطة البيع', 'إظهار وإخفاء أزرار السلة وقسمي العميل والخصم'], en: ['Customise point of sale', 'Show or hide cart buttons and the customer and discount sections'] },
        // INV-01: role.manage, as for the point of sale.
        { id: 'inventoryLayout', view: 'inventoryLayout', icon: 'inventory', allowed: access.salesLayout, ar: ['تخصيص صفحة المخزون', 'إظهار وإخفاء المشتريات والموردين والنقل والربح، وما يُطلب عند الشراء'], en: ['Customise the inventory page', 'Show or hide purchases, suppliers, transfers and profit, and what a purchase asks for'] },
        { id: 'invoicesLayout', view: 'invoicesLayout', icon: 'invoices', allowed: access.salesLayout, ar: ['تخصيص شاشة الفواتير', 'إظهار وإخفاء أعمدة الجدول وزر الطباعة'], en: ['Customise invoices', 'Show or hide table columns and the print button'] },
      ],
    },
    {
      id: 'finance', icon: 'cash',
      ar: ['الإدارة المالية', 'طرق الدفع والمصروفات والمحاسبة والبنك والأصول والميزانيات والفاتورة المطبوعة وأهداف المبيعات'], en: ['Finance', 'Payment methods, expenses, accounting, bank, assets, budgets, the printed invoice and sales targets'],
      items: [
        // SMALL-01.
        { id: 'paymentMethods', view: 'paymentMethods', icon: 'paymentMethods', allowed: access.paymentMethods ?? false, ar: ['طرق الدفع', 'النقد والبطاقة والتحويل والمحفظة لكل فرع، ورقم المرجع'], en: ['Payment methods', 'Cash, card, transfer and wallet for each branch, and the reference number'] },
        { id: 'expenses', view: 'expenses', icon: 'expenses', allowed: access.expenses ?? false, ar: ['المصروفات', 'التشغيل وحد الموافقة والحقول الإلزامية والفئات'], en: ['Expenses', 'On or off, approval limit, required fields and categories'] },
        // ACC-02.
        { id: 'accounting', view: 'accounting', icon: 'accounting', allowed: access.accounting ?? false, ar: ['المحاسبة', 'القيود اليدوية والإيرادات الأخرى وإغلاق الأشهر'], en: ['Accounting', 'Manual journals, other income and closing months'] },
        { id: 'accountingLayout', view: 'accountingLayout', icon: 'accounting', allowed: access.salesLayout, ar: ['تخصيص صفحة المحاسبة', 'التبويبات والأزرار، وما يُطلب عند تسجيل الإيراد'], en: ['Customise the accounting page', 'Tabs and buttons, and what recording income asks for'] },
        // FIN-PAGES-01.
        { id: 'financeSettings', view: 'financeSettings', icon: 'assets', allowed: access.financeSettings ?? false, ar: ['الأصول والميزانيات', 'أقل تكلفة للأصل وأنواع الأصول ومدة استخدامها، ومتى تنبّه الميزانية'], en: ['Assets and budgets', 'The least cost of an asset, the kinds and their years of use, and when a budget warns'] },
        { id: 'invoiceTemplate', view: 'invoiceTemplate', icon: 'invoices', allowed: access.invoiceTemplate ?? false, ar: ['الفاتورة المطبوعة', 'الورق واللغة والاسم القانوني والرقم الضريبي، وما يظهر عليها'], en: ['Printed invoice', 'Paper, language, legal name, tax number and what it shows'] },
        { id: 'bankLayout', view: 'bankLayout', icon: 'bank', allowed: access.salesLayout, ar: ['تخصيص مطابقة البنك', 'الأزرار والحقول وبطاقات الأرصدة'], en: ['Customise bank matching', 'Buttons, fields and the balance cards'] },
        { id: 'assetsLayout', view: 'assetsLayout', icon: 'assets', allowed: access.salesLayout, ar: ['تخصيص صفحة الأصول', 'الأعمدة والأزرار، وما يُطلب عند إضافة أصل'], en: ['Customise the assets page', 'Columns and buttons, and what adding an asset asks for'] },
        { id: 'budgetsLayout', view: 'budgetsLayout', icon: 'budgets', allowed: access.salesLayout, ar: ['تخصيص صفحة الميزانيات', 'الأعمدة والأزرار، وظهور الباقي في نموذج المصروف'], en: ['Customise the budgets page', 'Columns and buttons, and what is left shown in the expense form'] },
        // REP-LISTS-01: same permission as the other sales and money screens (role.manage).
        { id: 'reportListsLayout', view: 'reportListsLayout', icon: 'reports', allowed: access.salesLayout, ar: ['تخصيص قوائم التقارير', 'إظهار وإخفاء كل قائمة وزر التنزيل وهاتف العضو'], en: ['Customise the report lists', 'Show or hide each list, the download button and the member phone'] },
        // TARGETS-01.
        { id: 'targetsLayout', view: 'targetsLayout', icon: 'targets', allowed: access.salesLayout, ar: ['تخصيص أهداف المبيعات', 'أجزاء الصفحة، وما يُكتب مع الهدف، ومن يرى هدف الفرع'], en: ['Customise sales targets', 'The parts of the page, what is written with a target, and who sees the branch target'] },
        // SALES-TEAM-01: the bonuses themselves are written with the targets, for whoever holds target.manage.
        { id: 'salesTeamLayout', view: 'salesTeamLayout', icon: 'salesTeam', allowed: access.salesLayout, ar: ['تخصيص فريق المبيعات', 'أجزاء بطاقة الأداء، ونقل العملاء، وظهور الترتيب للبائعين'], en: ['Customise the sales team', 'The parts of the performance card, handing over customers, and the ranking for sellers'] },
      ],
    },
    {
      id: 'services', icon: 'services',
      ar: ['الخدمات والحجوزات', 'الخدمات والباقات المشمولة'], en: ['Services and bookings', 'Services and what packages include'],
      items: [
        { id: 'services', view: 'services', icon: 'services', allowed: access.services, ar: ['تشغيل الخدمات وتخصيصها', 'التشغيل والحقول والأزرار والقواعد'], en: ['Services on and layout', 'On or off, fields, buttons and rules'] },
      ],
    },
    {
      id: 'communications', icon: 'whatsappMessages',
      ar: ['التواصل والإشعارات', 'واتساب والرسائل الآلية'], en: ['Messages and notices', 'WhatsApp and automatic messages'],
      items: [
        { id: 'whatsappSettings', link: 'whatsappSettings', icon: 'whatsappSettings', allowed: access.whatsappSettings, ar: ['إعدادات واتساب', 'الأرقام والتوقيت والقواعد'], en: ['WhatsApp settings', 'Numbers, timing and rules'] },
        // WA-010: the inbox is turned on in the WhatsApp settings.
        { id: 'whatsappInboxLayout', view: 'whatsappInboxLayout', icon: 'whatsappInbox', allowed: access.salesLayout, ar: ['تخصيص صندوق رسائل واتساب', 'الأزرار والأجزاء الظاهرة في المحادثات'], en: ['Customise the WhatsApp inbox', 'The buttons and parts that show in the conversations'] },
        { id: 'notificationCenter', view: 'notificationCenter', icon: 'notifications', allowed: access.notificationCenter, ar: ['مركز التنبيهات', 'إيقاف أنواع التنبيهات للنادي كله ومدد ظهورها'], en: ['Notification centre', 'Turn alert kinds off for the whole club and how long they show'] },
        { id: 'whatsappTemplates', link: 'whatsappTemplates', icon: 'whatsappTemplates', allowed: access.whatsappTemplates, ar: ['قوالب واتساب', 'نصوص الرسائل'], en: ['WhatsApp templates', 'Message texts'] },
      ],
    },
  ];
  return groups.map((group) => ({ ...group, items: group.items.filter((item) => item.allowed) })).filter((group) => group.items.length > 0);
}

function NavButton({ selected, label, hint, iconName, onClick, external, isArabic }: { selected: boolean; label: string; hint: string; iconName: AppIconName; onClick: () => void; external?: boolean; isArabic: boolean }) {
  const Arrow = isArabic ? ChevronLeft : ChevronRight;
  return (
    <button
      aria-current={selected ? 'true' : undefined}
      aria-label={label}
      className={`settings-nav-item flex w-full items-center gap-3 rounded-2xl border p-3 text-start transition ${selected ? 'settings-nav-item-active border-slate-300 bg-slate-50 shadow-sm' : 'border-transparent hover:bg-slate-50'}`}
      onClick={onClick}
      type="button"
    >
      <AppIcon className="settings-card-icon grid h-10 w-10 shrink-0 place-items-center rounded-xl" iconClassName="h-5 w-5" name={iconName} variant="badge" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-extrabold text-slate-900">{label}</span>
        <span className="mt-0.5 block text-xs leading-5 text-slate-500">{hint}</span>
      </span>
      {external ? <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" /> : selected && <Arrow className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />}
    </button>
  );
}

export default function SettingsPage({ isArabic, access, onNavigate, branding, onServicesSaved }: Props) {
  const groups = settingsGroups(access);
  // The open group and item are kept for this browser tab, so a reload returns to the same place.
  const [groupId, setGroupId] = useState(() => sessionStorage.getItem(GROUP_KEY) ?? groups[0]?.id ?? 'general');
  const [view, setView] = useState<SettingsView>(() => {
    const saved = sessionStorage.getItem(VIEW_KEY);
    const allowed = groups.some((item) => item.items.some((entry) => entry.view === saved));
    return allowed ? (saved as SettingsView) : 'branding';
  });
  // SET-PHONE-01: what a narrow screen shows; a page asked for by a link elsewhere opens straight away.
  const [level, setLevel] = useState<'groups' | 'items' | 'page'>(() => (sessionStorage.getItem(VIEW_KEY) ? 'page' : 'groups'));
  const top = useRef<HTMLDivElement>(null);
  const group = groups.find((item) => item.id === groupId) ?? groups[0];
  const text = (pair: [string, string], en: [string, string]) => (isArabic ? pair : en);

  function showView(next: SettingsView) {
    setView(next);
    sessionStorage.setItem(VIEW_KEY, next);
  }

  function goTo(next: 'groups' | 'items' | 'page') {
    setLevel(next);
    if (next !== 'page') sessionStorage.removeItem(VIEW_KEY);
    showFromTop(top.current, 'xl');
  }

  function openItem(item: SettingsItem) {
    if (item.link) onNavigate(item.link);
    else if (item.view) {
      goTo('page');
      showView(item.view);
    }
  }

  function openGroup(next: SettingsGroup) {
    setGroupId(next.id);
    sessionStorage.setItem(GROUP_KEY, next.id);
    const firstView = next.items.find((item) => item.view);
    if (firstView?.view) showView(firstView.view);
    setLevel('items');
    showFromTop(top.current, 'xl');
  }

  return (
    <div className="space-y-5">
      <header className="flex items-center gap-3 border-b border-slate-200 pb-4">
        <AppIcon className="settings-card-icon grid h-12 w-12 place-items-center rounded-2xl" iconClassName="h-6 w-6" name="settings" variant="badge" />
        <div>
          <h1 className="text-2xl font-black">{isArabic ? 'الإعدادات' : 'Settings'}</h1>
          <p className="mt-1 text-sm text-slate-500">{isArabic ? 'الهوية البصرية والفروع والموظفون والاشتراكات والتواصل.' : 'Visual identity, branches, staff, subscriptions and messages.'}</p>
        </div>
      </header>

      <div className="scroll-mt-24 grid gap-4 xl:grid-cols-[17rem_17rem_minmax(0,1fr)]" ref={top}>
        {level !== 'groups' && (
          <div className="xl:hidden">
            {level === 'items'
              ? <PhoneBackButton label={isArabic ? 'كل الإعدادات' : 'All settings'} onClick={() => goTo('groups')} wideFrom="xl" />
              : <PhoneBackButton label={group ? text(group.ar, group.en)[0] : ''} onClick={() => goTo('items')} wideFrom="xl" />}
          </div>
        )}
        <nav aria-label={isArabic ? 'مجموعات الإعدادات' : 'Settings groups'} className={`space-y-1 self-start rounded-3xl border border-slate-200 bg-white p-2 shadow-sm ${level === 'groups' ? '' : 'max-xl:hidden'}`}>
          {groups.map((item) => {
            const [label, hint] = text(item.ar, item.en);
            return <NavButton hint={hint} iconName={item.icon} isArabic={isArabic} key={item.id} label={label} onClick={() => openGroup(item)} selected={item.id === group?.id} />;
          })}
        </nav>

        {group && (
          <nav aria-label={isArabic ? 'عناصر الإعدادات' : 'Settings items'} className={`space-y-1 self-start rounded-3xl border border-slate-200 bg-slate-50/70 p-2 ${level === 'items' ? '' : 'max-xl:hidden'}`}>
            {group.items.map((item) => {
              const [label, hint] = text(item.ar, item.en);
              return <NavButton external={Boolean(item.link)} hint={hint} iconName={item.icon} isArabic={isArabic} key={item.id} label={label} onClick={() => openItem(item)} selected={item.view === view && !item.link} />;
            })}
          </nav>
        )}

        <div className={`min-w-0 ${level === 'page' ? '' : 'max-xl:hidden'}`}>
          {view === 'branding' && <BrandIdentityPanel isArabic={isArabic} {...branding} />}
          {view === 'branches' && access.branches && <AdministrationPage isArabic={isArabic} view="branches" />}
          {view === 'dashboard' && access.dashboard && <AdministrationPage isArabic={isArabic} view="dashboard" />}
          {view === 'staff' && access.staff && <AdministrationPage isArabic={isArabic} view="staff" />}
          {view === 'registration' && access.registration && <RegistrationSettingsPanel isArabic={isArabic} />}
          {view === 'inviteFriend' && access.registration && <InviteFriendSettingsPanel isArabic={isArabic} />}
          {view === 'addMemberLayout' && access.registration && <AddMemberLayoutPanel isArabic={isArabic} />}
          {view === 'dashboardLayout' && access.salesLayout && <ScreenLayoutPanel icon="home" isArabic={isArabic} screen="dashboard" />}
          {view === 'leadsLayout' && access.registration && <ScreenLayoutPanel icon="leads" isArabic={isArabic} screen="leads" />}
          {view === 'membersLayout' && access.registration && <ScreenLayoutPanel icon="members" isArabic={isArabic} screen="members" />}
          {view === 'peopleLayout' && access.staffScreens && <ScreenLayoutPanel icon="people" isArabic={isArabic} screen="people" />}
          {view === 'fitnessLayout' && access.salesLayout && <ScreenLayoutPanel icon="fitness" isArabic={isArabic} screen="fitness" />}
          {view === 'feedbackLayout' && access.salesLayout && <ScreenLayoutPanel icon="suggestions" isArabic={isArabic} screen="feedback" />}
          {view === 'shiftRequestsLayout' && access.salesLayout && <ScreenLayoutPanel icon="shiftRequests" isArabic={isArabic} screen="shiftRequests" />}
          {view === 'advances' && access.advances && <AdvanceSettingsPanel canOpenRoles={access.roles} isArabic={isArabic} onOpen={onNavigate} />}
          {view === 'advancesLayout' && access.salesLayout && <ScreenLayoutPanel icon="advances" isArabic={isArabic} screen="advances" />}
          {view === 'payExtras' && access.payExtras && <PayExtraSettingsPanel canOpenRoles={access.roles} isArabic={isArabic} onOpen={onNavigate} />}
          {view === 'followUp' && access.followUp && <FollowUpSettingsPanel canOpenRoles={access.roles} isArabic={isArabic} onOpen={onNavigate} onOpenLayout={access.salesLayout ? () => showView('followUpLayout') : undefined} />}
          {view === 'followUpLayout' && access.salesLayout && <ScreenLayoutPanel icon="calls" isArabic={isArabic} screen="followUp" />}
          {view === 'trainerTargetsLayout' && access.salesLayout && <ScreenLayoutPanel icon="trainerTargets" isArabic={isArabic} screen="trainerTargets" />}
          {view === 'payExtrasLayout' && access.salesLayout && <ScreenLayoutPanel icon="payExtras" isArabic={isArabic} screen="payExtras" />}
          {view === 'commissionsLayout' && access.salesLayout && <ScreenLayoutPanel icon="commissions" isArabic={isArabic} screen="commissions" />}
          {view === 'reviewsLayout' && access.salesLayout && <ScreenLayoutPanel icon="reviews" isArabic={isArabic} screen="reviews" />}
          {view === 'tasksLayout' && access.salesLayout && <ScreenLayoutPanel icon="tasks" isArabic={isArabic} screen="tasks" />}
          {view === 'staffLayout' && access.staffScreens && <ScreenLayoutPanel icon="staffUsers" isArabic={isArabic} screen="staff" />}
          {view === 'receptionLayout' && access.receptionLayout && <ScreenLayoutPanel icon="checkins" isArabic={isArabic} screen="reception" />}
          {view === 'trainersLayout' && access.salesLayout && <ScreenLayoutPanel icon="trainerWorkspace" isArabic={isArabic} screen="trainers" />}
          {view === 'posLayout' && access.salesLayout && <ScreenLayoutPanel icon="pos" isArabic={isArabic} screen="pos" />}
          {view === 'inventoryLayout' && access.salesLayout && <ScreenLayoutPanel icon="inventory" isArabic={isArabic} screen="inventory" />}
          {view === 'invoicesLayout' && access.salesLayout && <ScreenLayoutPanel icon="invoices" isArabic={isArabic} screen="invoices" />}
          {view === 'reportListsLayout' && access.salesLayout && <ScreenLayoutPanel icon="reports" isArabic={isArabic} screen="reportLists" />}
          {view === 'targetsLayout' && access.salesLayout && <ScreenLayoutPanel icon="targets" isArabic={isArabic} screen="targets" />}
          {view === 'whatsappInboxLayout' && access.salesLayout && <ScreenLayoutPanel icon="whatsappInbox" isArabic={isArabic} screen="whatsappInbox" />}
          {view === 'staffPointsLayout' && access.salesLayout && <ScreenLayoutPanel icon="staffPoints" isArabic={isArabic} screen="staffPoints" />}
          {view === 'salesTeamLayout' && access.salesLayout && <ScreenLayoutPanel icon="salesTeam" isArabic={isArabic} screen="salesTeam" />}
          {view === 'memberEntry' && access.memberEntry && <MemberEntrySettingsPanel canOpenPolicies={access.policies} canOpenRoles={access.roles} isArabic={isArabic} onOpen={onNavigate} />}
          {view === 'notificationCenter' && access.notificationCenter && <NotificationSettingsPanel canOpenRoles={access.roles} canOpenSubscriptionSettings={access.subscriptionSettings ?? false} isArabic={isArabic} onOpen={onNavigate} />}
          {view === 'payroll' && access.payroll && <PayrollSettingsPanel isArabic={isArabic} />}
          {view === 'expenses' && access.expenses && <ExpenseSettingsPanel canOpenRoles={access.roles} isArabic={isArabic} onOpen={onNavigate} />}
          {view === 'paymentMethods' && access.paymentMethods && <PaymentMethodsSettingsPanel isArabic={isArabic} />}
          {view === 'offersLayout' && access.salesLayout && <ScreenLayoutPanel icon="offers" isArabic={isArabic} screen="offers" />}
          {view === 'guidesLayout' && access.salesLayout && <ScreenLayoutPanel icon="guides" isArabic={isArabic} screen="guides" />}
          {view === 'accounting' && access.accounting && <AccountingSettingsPanel canOpenRoles={access.roles} isArabic={isArabic} onOpen={onNavigate} />}
          {view === 'accountingLayout' && access.salesLayout && <ScreenLayoutPanel icon="accounting" isArabic={isArabic} screen="accounting" />}
          {view === 'financeSettings' && access.financeSettings && <FinanceSettingsPanel canOpenRoles={access.roles} isArabic={isArabic} onOpen={onNavigate} />}
          {view === 'invoiceTemplate' && access.invoiceTemplate && <InvoiceTemplatePanel isArabic={isArabic} />}
          {view === 'bankLayout' && access.salesLayout && <ScreenLayoutPanel icon="bank" isArabic={isArabic} screen="bank" />}
          {view === 'assetsLayout' && access.salesLayout && <ScreenLayoutPanel icon="assets" isArabic={isArabic} screen="assets" />}
          {view === 'budgetsLayout' && access.salesLayout && <ScreenLayoutPanel icon="budgets" isArabic={isArabic} screen="budgets" />}
          {view === 'attendance' && access.attendance && <AttendanceSettingsPanel isArabic={isArabic} onOpen={onNavigate} />}
          {view === 'staffScreens' && access.staffScreens && <StaffScreensSettingsPanel isArabic={isArabic} />}
          {view === 'liveSync' && <LiveSyncSettings isArabic={isArabic} />}
          {view === 'services' && access.services && <ServicesSettingsPanel isArabic={isArabic} onSaved={onServicesSaved} />}
        </div>
      </div>
    </div>
  );
}
