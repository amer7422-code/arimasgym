import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';

// UI-KIT-02: which fields, buttons and table columns each screen shows, and which fields must be filled, as the
// club set them in Settings. The server holds the layouts (GET /screen-layouts) and enforces what is required; this
// module reads them once, shares them between screens and keeps the labels Settings shows for each item.

export type FieldMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
export type ShowMode = 'SHOWN' | 'HIDDEN';

export type ScreenLayout = {
  screen: string;
  fields: Record<string, FieldMode>;
  buttons: Record<string, ShowMode>;
  columns: Record<string, ShowMode>;
  canManage: boolean;
};

type Label = { ar: string; en: string };
export type ScreenCatalogEntry = {
  title: Label;
  description: Label;
  fields: Record<string, Label>;
  buttons: Record<string, Label>;
  columns: Record<string, Label>;
};

// Labels for each registered screen. Keys match the server's registry (src/screen-layouts/screen-layouts.ts).
export const SCREEN_CATALOG: Record<string, ScreenCatalogEntry> = {
  leads: {
    title: { ar: 'تخصيص شاشة العملاء المحتملين', en: 'Customise the leads screen' },
    description: { ar: 'الاسم والهاتف يظهران دائماً وهما إلزاميان.', en: 'Name and phone always show and are always required.' },
    fields: {
      source: { ar: 'حقل المصدر', en: 'Source field' },
      nextFollowUpAt: { ar: 'حقل موعد المتابعة', en: 'Follow-up date field' },
    },
    buttons: {
      followUp: { ar: 'زر تسجيل متابعة', en: 'Record follow-up button' },
      convert: { ar: 'زر التحويل إلى عضو', en: 'Convert to member button' },
      markLost: { ar: 'زر «غير مهتم»', en: 'Mark lost button' },
    },
    columns: {
      source: { ar: 'عمود المصدر', en: 'Source column' },
      followDate: { ar: 'عمود موعد المتابعة', en: 'Follow-up date column' },
    },
  },
  members: {
    title: { ar: 'تخصيص شاشة الأعضاء', en: 'Customise the members screen' },
    description: { ar: 'الاسم ورقم العضو يظهران دائماً. بقية بطاقات ملف العضو تتبع الصلاحيات.', en: 'Name and member number always show. The other profile cards follow permissions.' },
    fields: {},
    buttons: {
      quickAdd: { ar: 'زر الإضافة السريعة', en: 'Quick add button' },
      edit: { ar: 'زر تعديل بيانات العضو', en: 'Edit member button' },
      branchTransfer: { ar: 'زر النقل إلى فرع آخر', en: 'Move to another branch button' },
      statement: { ar: 'زر كشف الحساب', en: 'Account statement button' },
    },
    columns: {
      phone: { ar: 'عمود الهاتف', en: 'Phone column' },
      branch: { ar: 'عمود الفرع', en: 'Branch column' },
    },
  },
  staff: {
    title: { ar: 'تخصيص شاشة الموظفين', en: 'Customise the staff screen' },
    description: { ar: 'الاسم والهاتف والأدوار وزر التعديل تظهر دائماً.', en: 'Name, phone, roles and the edit button always show.' },
    fields: {},
    buttons: {
      addToHr: { ar: 'زر «إضافة إلى الموارد البشرية»', en: 'Add to HR button' },
      resetPassword: { ar: 'زر إعادة تعيين كلمة المرور', en: 'Reset password button' },
      toggleStatus: { ar: 'زر التفعيل والإيقاف', en: 'Activate and deactivate button' },
    },
    columns: {
      staffType: { ar: 'نوع الموظف', en: 'Staff type' },
      jobAndTeams: { ar: 'المسمى الوظيفي والفرق', en: 'Job title and teams' },
      status: { ar: 'الحالة', en: 'Status' },
      joined: { ar: 'تاريخ الإضافة', en: 'Date added' },
    },
  },
};

// Until the layouts load (or if they cannot), every screen shows as it always did.
export function defaultLayout(screen: string): ScreenLayout {
  const entry = SCREEN_CATALOG[screen];
  const all = <T extends string>(labels: Record<string, Label> | undefined, value: T) => Object.fromEntries(Object.keys(labels ?? {}).map((key) => [key, value])) as Record<string, T>;
  return { screen, fields: all<FieldMode>(entry?.fields, 'OPTIONAL'), buttons: all<ShowMode>(entry?.buttons, 'SHOWN'), columns: all<ShowMode>(entry?.columns, 'SHOWN'), canManage: false };
}

let cache: ScreenLayout[] | null = null;
let pending: Promise<ScreenLayout[]> | null = null;
const listeners = new Set<(layouts: ScreenLayout[]) => void>();

function publish(layouts: ScreenLayout[]) {
  cache = layouts;
  listeners.forEach((listener) => listener(layouts));
}

export function loadScreenLayouts(force = false): Promise<ScreenLayout[]> {
  if (cache && !force) return Promise.resolve(cache);
  if (pending && !force) return pending;
  pending = apiRequest<ScreenLayout[]>('/screen-layouts')
    .then((layouts) => { publish(layouts); return layouts; })
    .finally(() => { pending = null; });
  return pending;
}

export async function saveScreenLayout(screen: string, change: Partial<Pick<ScreenLayout, 'fields' | 'buttons' | 'columns'>>): Promise<ScreenLayout> {
  const saved = await apiRequest<ScreenLayout>(`/screen-layouts/${encodeURIComponent(screen)}`, { method: 'PUT', body: change });
  const current = cache ?? [];
  publish(current.some((layout) => layout.screen === screen) ? current.map((layout) => (layout.screen === screen ? saved : layout)) : [...current, saved]);
  return saved;
}

// Test helper: forget what was loaded.
export function resetScreenLayouts() {
  cache = null;
  pending = null;
}

function pickLayout(layouts: ScreenLayout[] | null, screen: string): ScreenLayout {
  return layouts?.find((layout) => layout.screen === screen) ?? defaultLayout(screen);
}

export function useScreenLayout(screen: string): ScreenLayout {
  const [layout, setLayout] = useState<ScreenLayout>(() => pickLayout(cache, screen));
  useEffect(() => {
    let active = true;
    const listener = (layouts: ScreenLayout[]) => { if (active) setLayout(pickLayout(layouts, screen)); };
    listeners.add(listener);
    loadScreenLayouts().then(listener).catch(() => { /* keep the defaults; the screen still works */ });
    return () => { active = false; listeners.delete(listener); };
  }, [screen]);
  return layout;
}

export const isShown = (layout: ScreenLayout, group: 'buttons' | 'columns', key: string) => layout[group][key] !== 'HIDDEN';
export const fieldShown = (layout: ScreenLayout, key: string) => layout.fields[key] !== 'HIDDEN';
export const fieldRequired = (layout: ScreenLayout, key: string) => layout.fields[key] === 'REQUIRED';
