import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  ArrowUpRight, Banknote, Building2, ChevronLeft, ChevronRight, ConciergeBell, CreditCard, Gift, LayoutDashboard, LayoutPanelTop, MessageSquareText, Palette,
  IdCard, RefreshCw, ScrollText, Settings2, ShieldCheck, SlidersHorizontal, Tags, UserPlus, Users,
} from 'lucide-react';
import AdministrationPage from '../administration/AdministrationPage';
import AddMemberLayoutPanel from './AddMemberLayoutPanel';
import BrandIdentityPanel from './BrandIdentityPanel';
import InviteFriendSettingsPanel from './InviteFriendSettingsPanel';
import PayrollSettingsPanel from './PayrollSettingsPanel';
import StaffScreensSettingsPanel from './StaffScreensSettingsPanel';
import RegistrationSettingsPanel from './RegistrationSettingsPanel';
import ServicesSettingsPanel from './ServicesSettingsPanel';
import LiveSyncSettings from '../../shared/liveSync/LiveSyncSettings';
import type { ServiceSettings } from '../services/servicesShared';

// Settings, laid out in two levels: a group list (general, staff, subscriptions, communications) and the
// items of the chosen group. An item opens here, or, when it already has its own screen, links to it.
// Each item lists the permission that shows it, so a new setting is one entry in SETTINGS_GROUPS.

export type SettingsLink = 'roles' | 'policies' | 'plans' | 'whatsappSettings' | 'whatsappTemplates';
type SettingsView = 'branding' | 'branches' | 'dashboard' | 'staff' | 'registration' | 'inviteFriend' | 'addMemberLayout' | 'payroll' | 'staffScreens' | 'services' | 'liveSync';
type SettingsItem = { id: string; ar: [string, string]; en: [string, string]; icon: ReactNode; view?: SettingsView; link?: SettingsLink; allowed: boolean };
type SettingsGroup = { id: string; ar: [string, string]; en: [string, string]; icon: ReactNode; items: SettingsItem[] };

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
  // HR-SCREENS-06: which tabs, reports and the trainer workspace show (hr.screens.manage).
  staffScreens: boolean;
  // SRV-01: the services switch and the service form layout (service.settings.manage).
  services: boolean;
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

const icon = (Icon: typeof Users) => <Icon className="h-5 w-5" aria-hidden="true" />;

function settingsGroups(access: SettingsAccess): SettingsGroup[] {
  const groups: SettingsGroup[] = [
    {
      id: 'general', icon: icon(SlidersHorizontal),
      ar: ['عام', 'الهوية والتهيئة'], en: ['General', 'Identity and setup'],
      items: [
        { id: 'branding', view: 'branding', icon: icon(Palette), allowed: true, ar: ['العلامة التجارية والهوية', 'اسم النادي والشعار والألوان والمظهر'], en: ['Brand and identity', 'Club name, logo, colours and look'] },
        { id: 'branches', view: 'branches', icon: icon(Building2), allowed: access.branches, ar: ['الفروع والمواقع', 'العنوان والعملة والمنطقة الزمنية وساعات العمل'], en: ['Branches and locations', 'Address, currency, time zone and opening hours'] },
        // LIVE-SYNC-01: each staff member's own choice on their device, so it is open to everyone.
        { id: 'liveSync', view: 'liveSync', icon: icon(RefreshCw), allowed: true, ar: ['التحديث التلقائي والاتصال', 'تحديث الشاشات وحدها، وانقطاع الاتصال، وحركة الواجهة'], en: ['Auto refresh and connection', 'Screens refresh by themselves, offline behaviour and interface motion'] },
        { id: 'dashboard', view: 'dashboard', icon: icon(LayoutDashboard), allowed: access.dashboard, ar: ['تجربة لوحة التحكم', 'من يمكنه تخصيص لوحة التحكم'], en: ['Dashboard experience', 'Who may customise the dashboard'] },
      ],
    },
    {
      id: 'staff', icon: icon(Users),
      ar: ['الموظفون والصلاحيات', 'الحسابات والأدوار'], en: ['Staff and access', 'Accounts and roles'],
      items: [
        { id: 'staff', view: 'staff', icon: icon(Users), allowed: access.staff, ar: ['الموظفون', 'الحسابات والتعيينات والفروع'], en: ['Staff', 'Accounts, assignments and branches'] },
        { id: 'roles', link: 'roles', icon: icon(ShieldCheck), allowed: access.roles, ar: ['الأدوار والصلاحيات', 'ما يمكن لكل دور فعله'], en: ['Roles and permissions', 'What each role can do'] },
        { id: 'payroll', view: 'payroll', icon: icon(Banknote), allowed: access.payroll, ar: ['الرواتب', 'قيمة يوم الخصم والرواتب النقدية والخصومات التلقائية'], en: ['Payroll', 'Day rate, cash salaries and automatic deductions'] },
        { id: 'staffScreens', view: 'staffScreens', icon: icon(LayoutPanelTop), allowed: access.staffScreens, ar: ['شاشات الموظفين', 'إظهار تبويبات ملف الموظف والتقارير ومساحة المدرب'], en: ['Staff screens', 'Show the employee file tabs, staff reports and trainer workspace'] },
      ],
    },
    {
      id: 'customers', icon: icon(UserPlus),
      ar: ['العملاء والتسجيل', 'إدارة تسجيل العملاء وهوياتهم'], en: ['Customers and registration', 'How members are registered and identified'],
      items: [
        { id: 'registration', view: 'registration', icon: icon(IdCard), allowed: access.registration, ar: ['التسجيل والهوية', 'الصورة والهوية والبيانات الإلزامية وولي الأمر'], en: ['Registration and identity', 'Photo, identity, required details and guardian'] },
        // MEM-ADD-005: same permission as the registration rules (subscription.settings.manage).
        { id: 'addMemberLayout', view: 'addMemberLayout', icon: icon(SlidersHorizontal), allowed: access.registration, ar: ['تخصيص شاشة الإضافة', 'إظهار وإخفاء الحقول والأزرار وما هو إلزامي'], en: ['Customise the add-member screen', 'Show or hide fields and buttons, and what is required'] },
        // REF-001: same permission as the registration rules (subscription.settings.manage).
        { id: 'inviteFriend', view: 'inviteFriend', icon: icon(Gift), allowed: access.registration, ar: ['دعوة صديق', 'التفعيل وصلاحية رمز الصديق ومكافأة الداعي'], en: ['Invite a friend', "On or off, the friend's pass and the inviter's reward"] },
      ],
    },
    {
      id: 'subscriptions', icon: icon(CreditCard),
      ar: ['الاشتراكات', 'السياسات والباقات'], en: ['Subscriptions', 'Policies and packages'],
      items: [
        { id: 'policies', link: 'policies', icon: icon(ScrollText), allowed: access.policies, ar: ['سياسات العضوية', 'التجميد والتمديد والقواعد'], en: ['Membership policies', 'Freezes, extensions and rules'] },
        { id: 'plans', link: 'plans', icon: icon(Tags), allowed: access.plans, ar: ['الباقات', 'الأسعار والمدد'], en: ['Packages', 'Prices and durations'] },
      ],
    },
    {
      id: 'services', icon: icon(ConciergeBell),
      ar: ['الخدمات والحجوزات', 'الخدمات والباقات المشمولة'], en: ['Services and bookings', 'Services and what packages include'],
      items: [
        { id: 'services', view: 'services', icon: icon(ConciergeBell), allowed: access.services, ar: ['تشغيل الخدمات وتخصيصها', 'التشغيل والحقول والأزرار والقواعد'], en: ['Services on and layout', 'On or off, fields, buttons and rules'] },
      ],
    },
    {
      id: 'communications', icon: icon(MessageSquareText),
      ar: ['التواصل والإشعارات', 'واتساب والرسائل الآلية'], en: ['Messages and notices', 'WhatsApp and automatic messages'],
      items: [
        { id: 'whatsappSettings', link: 'whatsappSettings', icon: icon(Settings2), allowed: access.whatsappSettings, ar: ['إعدادات واتساب', 'الأرقام والتوقيت والقواعد'], en: ['WhatsApp settings', 'Numbers, timing and rules'] },
        { id: 'whatsappTemplates', link: 'whatsappTemplates', icon: icon(MessageSquareText), allowed: access.whatsappTemplates, ar: ['قوالب واتساب', 'نصوص الرسائل'], en: ['WhatsApp templates', 'Message texts'] },
      ],
    },
  ];
  return groups.map((group) => ({ ...group, items: group.items.filter((item) => item.allowed) })).filter((group) => group.items.length > 0);
}

function NavButton({ selected, label, hint, iconNode, onClick, external, isArabic }: { selected: boolean; label: string; hint: string; iconNode: ReactNode; onClick: () => void; external?: boolean; isArabic: boolean }) {
  const Arrow = isArabic ? ChevronLeft : ChevronRight;
  return (
    <button
      aria-current={selected ? 'true' : undefined}
      aria-label={label}
      className={`settings-nav-item flex w-full items-center gap-3 rounded-2xl border p-3 text-start transition ${selected ? 'settings-nav-item-active border-slate-300 bg-slate-50 shadow-sm' : 'border-transparent hover:bg-slate-50'}`}
      onClick={onClick}
      type="button"
    >
      <span className="settings-card-icon grid h-10 w-10 shrink-0 place-items-center rounded-xl">{iconNode}</span>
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
  const group = groups.find((item) => item.id === groupId) ?? groups[0];
  const text = (pair: [string, string], en: [string, string]) => (isArabic ? pair : en);

  function showView(next: SettingsView) {
    setView(next);
    sessionStorage.setItem(VIEW_KEY, next);
  }

  function openItem(item: SettingsItem) {
    if (item.link) onNavigate(item.link);
    else if (item.view) showView(item.view);
  }

  function openGroup(next: SettingsGroup) {
    setGroupId(next.id);
    sessionStorage.setItem(GROUP_KEY, next.id);
    const firstView = next.items.find((item) => item.view);
    if (firstView?.view) showView(firstView.view);
  }

  return (
    <div className="space-y-5">
      <header className="flex items-center gap-3 border-b border-slate-200 pb-4">
        <span className="settings-card-icon grid h-12 w-12 place-items-center rounded-2xl"><SlidersHorizontal className="h-6 w-6" aria-hidden="true" /></span>
        <div>
          <h1 className="text-2xl font-black">{isArabic ? 'الإعدادات' : 'Settings'}</h1>
          <p className="mt-1 text-sm text-slate-500">{isArabic ? 'الهوية البصرية والفروع والموظفون والاشتراكات والتواصل.' : 'Visual identity, branches, staff, subscriptions and messages.'}</p>
        </div>
      </header>

      <div className="grid gap-4 xl:grid-cols-[17rem_17rem_minmax(0,1fr)]">
        <nav aria-label={isArabic ? 'مجموعات الإعدادات' : 'Settings groups'} className="space-y-1 self-start rounded-3xl border border-slate-200 bg-white p-2 shadow-sm">
          {groups.map((item) => {
            const [label, hint] = text(item.ar, item.en);
            return <NavButton hint={hint} iconNode={item.icon} isArabic={isArabic} key={item.id} label={label} onClick={() => openGroup(item)} selected={item.id === group?.id} />;
          })}
        </nav>

        {group && (
          <nav aria-label={isArabic ? 'عناصر الإعدادات' : 'Settings items'} className="space-y-1 self-start rounded-3xl border border-slate-200 bg-slate-50/70 p-2">
            {group.items.map((item) => {
              const [label, hint] = text(item.ar, item.en);
              return <NavButton external={Boolean(item.link)} hint={hint} iconNode={item.icon} isArabic={isArabic} key={item.id} label={label} onClick={() => openItem(item)} selected={item.view === view && !item.link} />;
            })}
          </nav>
        )}

        <div className="min-w-0">
          {view === 'branding' && <BrandIdentityPanel isArabic={isArabic} {...branding} />}
          {view === 'branches' && access.branches && <AdministrationPage isArabic={isArabic} view="branches" />}
          {view === 'dashboard' && access.dashboard && <AdministrationPage isArabic={isArabic} view="dashboard" />}
          {view === 'staff' && access.staff && <AdministrationPage isArabic={isArabic} view="staff" />}
          {view === 'registration' && access.registration && <RegistrationSettingsPanel isArabic={isArabic} />}
          {view === 'inviteFriend' && access.registration && <InviteFriendSettingsPanel isArabic={isArabic} />}
          {view === 'addMemberLayout' && access.registration && <AddMemberLayoutPanel isArabic={isArabic} />}
          {view === 'payroll' && access.payroll && <PayrollSettingsPanel isArabic={isArabic} />}
          {view === 'staffScreens' && access.staffScreens && <StaffScreensSettingsPanel isArabic={isArabic} />}
          {view === 'liveSync' && <LiveSyncSettings isArabic={isArabic} />}
          {view === 'services' && access.services && <ServicesSettingsPanel isArabic={isArabic} onSaved={onServicesSaved} />}
        </div>
      </div>
    </div>
  );
}
