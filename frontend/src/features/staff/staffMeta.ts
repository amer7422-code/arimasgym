// HR-STAFF-02: shared by the add-staff screen and the staff list.

export type Classification = 'TRAINER' | 'SALES' | 'ADMIN' | 'TEAM_LEAD' | 'OTHER';
export const CLASSIFICATIONS: Classification[] = ['TRAINER', 'SALES', 'ADMIN', 'TEAM_LEAD', 'OTHER'];

type Text = [ar: string, en: string];

export const CLASSIFICATION_TEXT: Record<Classification, { name: Text; hint: Text }> = {
  TRAINER: {
    name: ['المدرب', 'Trainer'],
    hint: ['يظهر ضمن قوائم المدربين عند تعيين مدرب للعميل.', 'Appears in the trainer lists when a trainer is assigned to a member.'],
  },
  SALES: {
    name: ['المبيعات', 'Sales'],
    hint: ['يظهر أولاً في قوائم موظفي المبيعات عند تحديد مسؤول المبيعات للعميل.', 'Appears first in the sales lists when the member\'s salesperson is chosen.'],
  },
  ADMIN: {
    name: ['إداري', 'Admin'],
    hint: ['يظهر ضمن المديرين عند تصفية قائمة الموظفين.', 'Appears among managers when the staff list is filtered.'],
  },
  TEAM_LEAD: {
    name: ['قائد الفريق', 'Team lead'],
    hint: ['يظهر ضمن قادة الفرق، ويمكن تعيينه قائداً لفريقه.', 'Appears among team leads and can lead their team.'],
  },
  OTHER: {
    name: ['أخرى', 'Other'],
    hint: ['لوظائف مثل الاستقبال أو النظافة. اكتب المسمى الوظيفي في الموارد البشرية.', 'For jobs such as reception or cleaning. Write the job title in the HR part.'],
  },
};

export function classificationName(value: Classification, isArabic: boolean): string {
  return CLASSIFICATION_TEXT[value].name[isArabic ? 0 : 1];
}

// The classifications a role suggests when it is picked. They stay editable.
export function classificationsForRole(role: string): Classification[] {
  if (role === 'TRAINER') return ['TRAINER'];
  if (role === 'OWNER' || role === 'BRANCH_MANAGER' || role === 'ACCOUNTANT') return ['ADMIN'];
  if (role === 'RECEPTIONIST') return ['OTHER'];
  return [];
}

// The screens that can open after sign-in, with the permissions each needs. Kept in step with the server's list
// (src/org/staff-home-pages.ts) and with App.tsx, which opens the page only when the person may open it.
export type HomePage = {
  key: string;
  name: Text;
  allowed: (has: (permission: string) => boolean) => boolean;
};

export const HOME_PAGES: HomePage[] = [
  { key: 'home', name: ['لوحة التحكم', 'Dashboard'], allowed: () => true },
  { key: 'reception', name: ['الاستقبال', 'Reception'], allowed: (has) => has('checkin.record') },
  { key: 'members', name: ['الأعضاء', 'Members'], allowed: (has) => has('member.read') },
  { key: 'memberCreate', name: ['إضافة عضو', 'Add member'], allowed: (has) => has('member.write') },
  { key: 'subscriptions', name: ['سجل الاشتراكات', 'Subscription register'], allowed: (has) => has('member.read') },
  { key: 'followUps', name: ['متابعات الأعضاء', 'Member follow-ups'], allowed: (has) => has('member.followup.manage') },
  { key: 'expiring', name: ['اشتراكات تنتهي قريباً', 'Expiring subscriptions'], allowed: (has) => has('subscription.expiring.manage') },
  { key: 'leads', name: ['العملاء المحتملون', 'Leads'], allowed: (has) => has('lead.manage') },
  { key: 'cash', name: ['الصندوق والمدفوعات', 'Cash & payments'], allowed: (has) => has('cash.session') || has('payment.collect') },
  { key: 'invoices', name: ['الفواتير', 'Invoices'], allowed: (has) => has('invoice.read') },
  { key: 'pos', name: ['نقطة البيع', 'Point of sale'], allowed: (has) => has('pos.sell') && has('product.read') },
  { key: 'reports', name: ['التقارير', 'Reports'], allowed: (has) => has('report.view') },
  { key: 'staffUsers', name: ['الموظفون', 'Staff'], allowed: (has) => has('staff.read') },
  { key: 'tasks', name: ['مهام الفريق', 'Team tasks'], allowed: (has) => has('task.create') || has('task.read') || has('task.manage') },
  { key: 'shiftRequests', name: ['طلبات الورديات', 'Shift requests'], allowed: (has) => has('hr.requests.create') || has('hr.swaps.approve') || has('hr.permits.approve') },
  { key: 'targets', name: ['أهداف المبيعات', 'Sales targets'], allowed: (has) => has('target.own') || has('target.read') || has('target.manage') },
  { key: 'salesTeam', name: ['فريق المبيعات', 'Sales team'], allowed: (has) => has('target.own') || has('sales.team.read') || has('sales.team.handover') },
  { key: 'reviews', name: ['تقييمات الفريق', 'Team reviews'], allowed: (has) => has('hr.reviews.own') || has('hr.reviews.read') || has('hr.reviews.write') },
  // POINTS-01.
  { key: 'staffPoints', name: ['النقاط والشارات', 'Points and badges'], allowed: (has) => has('hr.points.own') || has('hr.points.read') },
  // WA-010.
  { key: 'whatsappInbox', name: ['صندوق رسائل واتساب', 'WhatsApp inbox'], allowed: (has) => has('whatsapp.inbox.read') },
  { key: 'accounting', name: ['المحاسبة', 'Accounting'], allowed: (has) => has('accounting.read') },
  // FIN-PAGES-01.
  { key: 'bank', name: ['مطابقة البنك', 'Bank matching'], allowed: (has) => has('bank.read') },
  { key: 'assets', name: ['الأصول والإهلاك', 'Assets and depreciation'], allowed: (has) => has('asset.read') },
  { key: 'budgets', name: ['الميزانيات', 'Budgets'], allowed: (has) => has('budget.read') },
  // SMALL-01.
  { key: 'offers', name: ['العروض والكوبونات', 'Offers and coupons'], allowed: (has) => has('coupon.manage') },
  // COMM-01.
  { key: 'commissions', name: ['العمولات', 'Commissions'], allowed: (has) => has('commission.own') || has('commission.read') || has('commission.manage') },
  // ADV-01.
  { key: 'advances', name: ['السلف', 'Salary advances'], allowed: (has) => has('advance.own') || has('advance.read') },
  // FOLLOW-UP-01.
  { key: 'calls', name: ['المكالمات والمتابعة', 'Calls and follow-up'], allowed: (has) => has('lead.manage') || has('member.followup.manage') || has('followup.report.view') },
  // PAY-EXTRAS-01 and TRN-TARGETS-01.
  { key: 'trainerTargets', name: ['أهداف المدربين', "Trainers' targets"], allowed: (has) => has('trainer.target.own') || has('trainer.target.read') || has('trainer.target.manage') },
  { key: 'payExtras', name: ['البدلات والإضافي', 'Allowances and overtime'], allowed: (has) => has('overtime.own') || has('overtime.approve') || has('allowance.record') || has('allowance.approve') },
];

export function homePageName(key: string | null, isArabic: boolean): string {
  const page = HOME_PAGES.find((p) => p.key === key) ?? HOME_PAGES[0]!;
  return page.name[isArabic ? 0 : 1];
}

// The pages a set of permissions opens, for the access preview.
export function pagesFor(permissions: readonly string[]): HomePage[] {
  const set = new Set(permissions);
  return HOME_PAGES.filter((p) => p.allowed((permission) => set.has(permission)));
}

export const GENDER_TEXT: Record<'MALE' | 'FEMALE', Text> = { MALE: ['ذكر', 'Male'], FEMALE: ['أنثى', 'Female'] };

export function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// A password the screen can suggest: 16 characters with letters and digits, from the browser's secure random source.
export function generatePassword(length = 16): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  let result = '';
  for (const value of bytes) result += alphabet[value % alphabet.length];
  // Make sure there is at least one digit and one letter.
  if (!/\d/.test(result)) result = '7' + result.slice(1);
  if (!/[A-Za-z]/.test(result)) result = 'K' + result.slice(1);
  return result;
}
