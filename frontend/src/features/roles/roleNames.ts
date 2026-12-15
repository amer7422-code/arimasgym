// Display names of the system roles, shared by the roles screen and the staff screen.
export const SYSTEM_ROLE_NAMES: Record<string, [ar: string, en: string]> = {
  OWNER: ['المالك', 'Owner'],
  BRANCH_MANAGER: ['مدير الفرع', 'Branch manager'],
  RECEPTIONIST: ['موظف الاستقبال', 'Receptionist'],
  ACCOUNTANT: ['المحاسب', 'Accountant'],
  TRAINER: ['المدرب', 'Trainer'],
  KIOSK: ['جهاز الكشك', 'Kiosk'],
};

export function systemRoleName(role: string, isArabic: boolean): string {
  return SYSTEM_ROLE_NAMES[role]?.[isArabic ? 0 : 1] ?? role;
}

// A custom role as the staff screen needs it (from GET /roles).
export type CustomRoleOption = { key: string; name: string; baseRole: string };

// The value of a role picker: a system role name, or `custom:<id>` for a custom role.
export function roleChoice(item: { role: string; customRoleId?: string | null }): string {
  return item.customRoleId ? `custom:${item.customRoleId}` : item.role;
}

export function fromRoleChoice(choice: string, customRoles: readonly CustomRoleOption[]): { role: string; customRoleId: string | null } {
  if (!choice.startsWith('custom:')) return { role: choice, customRoleId: null };
  const id = choice.slice('custom:'.length);
  const custom = customRoles.find((r) => r.key === id);
  return { role: custom?.baseRole ?? 'RECEPTIONIST', customRoleId: id };
}
