// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  auth: {
    hasPermission: vi.fn(),
    branches: [{ id: '44444444-4444-4444-8444-444444444444', code: 'MAIN', name: 'الفرع الرئيسي' }],
    branchId: '44444444-4444-4444-8444-444444444444',
    isOwner: true,
    user: { id: 'owner-user' },
  },
}));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => mocks.auth }));
vi.mock('../../shared/liveSync/useAutoRefresh', () => ({ useAutoRefresh: () => undefined }));
vi.mock('../members/MemberPhotoPicker', () => ({ default: () => null }));
vi.mock('../administration/StaffNotificationExceptions', () => ({ default: () => null }));
vi.mock('./StaffAvatar', () => ({ default: () => null }));
vi.mock('./StaffTeamsPanel', () => ({ default: () => null }));

import StaffDirectoryPage from './StaffDirectoryPage';
import { resetScreenLayouts } from '../../shared/screenLayout/screenLayouts';

const BRANCH = '44444444-4444-4444-8444-444444444444';
const STAFF_ID = '55555555-5555-4555-8555-555555555555';
const CUSTOM_ROLE_ID = '66666666-6666-4666-8666-666666666666';

type TestStaffRow = {
  id: string; fullName: string; phone: string; email: string | null; status: string; createdAt: string; gender: 'MALE' | 'FEMALE' | null;
  classifications: string[]; defaultHomePage: string | null; hasPhoto: boolean; teams: { id: string; name: string; branchId: string; isLead: boolean }[]; employee: null;
  staffAssignments: { role: string; branchId: string | null; branch: { code: string; name: string } | null; customRoleId: string | null; customRole: { name: string } | null }[];
};

const staffRow: TestStaffRow = {
  id: STAFF_ID,
  fullName: 'مدرب الاختبار',
  phone: '+249900000222',
  email: null,
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00.000Z',
  gender: null,
  classifications: ['TRAINER'],
  defaultHomePage: 'home',
  hasPhoto: false,
  teams: [],
  employee: null,
  staffAssignments: [{
    role: 'TRAINER',
    branchId: BRANCH,
    branch: { code: 'MAIN', name: 'الفرع الرئيسي' },
    customRoleId: null,
    customRole: null,
  }],
};

const customRole = {
  key: CUSTOM_ROLE_ID,
  kind: 'CUSTOM',
  name: 'مدرب متقدم',
  baseRole: 'TRAINER',
};

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('StaffDirectoryPage custom role assignment', () => {
  let root: Root;

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById('root')!);
    staffRow.staffAssignments = [{
      role: 'TRAINER',
      branchId: BRANCH,
      branch: { code: 'MAIN', name: 'الفرع الرئيسي' },
      customRoleId: null,
      customRole: null,
    }];
    mocks.apiRequest.mockReset();
    mocks.auth.hasPermission.mockImplementation((permission: string) =>
      ['staff.read', 'staff.manage', 'staff.update', 'role.manage'].includes(permission),
    );
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string; body?: { assignments?: { role: string; branchId: string | null; customRoleId: string | null }[] } }) => {
      if (path === '/staff') return [staffRow];
      if (path === '/roles') return [customRole];
      if (path === `/staff/${STAFF_ID}/assignments` && options?.method === 'PUT') {
        const assignment = options.body?.assignments?.[0];
        if (assignment) {
          staffRow.staffAssignments = [{
            role: assignment.role,
            branchId: assignment.branchId,
            branch: assignment.branchId === BRANCH ? { code: 'MAIN', name: 'الفرع الرئيسي' } : null,
            customRoleId: assignment.customRoleId,
            customRole: assignment.customRoleId === CUSTOM_ROLE_ID ? { name: 'مدرب متقدم' } : null,
          }];
        }
        return staffRow;
      }
      throw new Error(`Unexpected API request: ${path}`);
    });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = '';
  });

  it('saves a selected custom role assignment and shows it after reloading staff', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await act(async () => root.render(<StaffDirectoryPage isArabic />));
    await flush();

    const edit = document.querySelector('button[aria-label="تعديل: مدرب الاختبار"]') as HTMLButtonElement;
    expect(edit).toBeTruthy();
    await act(async () => edit.click());

    const roleSelect = document.querySelector('select[aria-label="دور الموظف"]') as HTMLSelectElement;
    expect(roleSelect).toBeTruthy();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(roleSelect, `custom:${CUSTOM_ROLE_ID}`);
      roleSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });

    const save = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'حفظ الأدوار');
    expect(save).toBeTruthy();
    await act(async () => (save as HTMLButtonElement).click());
    await flush();

    expect(confirm).toHaveBeenCalled();
    expect(mocks.apiRequest).toHaveBeenCalledWith(`/staff/${STAFF_ID}/assignments`, {
      method: 'PUT',
      body: { assignments: [{ role: 'TRAINER', branchId: BRANCH, customRoleId: CUSTOM_ROLE_ID }] },
    });
    expect(document.body.textContent).toContain('مدرب متقدم (المدرب)');
    expect(mocks.apiRequest.mock.calls.filter(([path]) => path === '/staff').length).toBeGreaterThanOrEqual(2);
    confirm.mockRestore();
  });
});

// SET-LAYOUT-02: the club hides parts of this screen from Settings; permissions still decide the rest.
describe('StaffDirectoryPage screen layout', () => {
  let root: Root;
  const layout = {
    screen: 'staff',
    fields: {},
    buttons: { addToHr: 'HIDDEN', resetPassword: 'SHOWN', toggleStatus: 'SHOWN' },
    columns: { staffType: 'SHOWN', jobAndTeams: 'SHOWN', status: 'HIDDEN', joined: 'SHOWN' },
    canManage: true,
  };

  beforeEach(() => {
    resetScreenLayouts();
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById('root')!);
    mocks.apiRequest.mockReset();
    mocks.auth.hasPermission.mockImplementation((permission: string) =>
      ['staff.read', 'staff.manage', 'staff.update', 'hr.employee.manage'].includes(permission),
    );
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = '';
    resetScreenLayouts();
  });

  async function open(screens: unknown[]) {
    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (path === '/staff') return [staffRow];
      if (path === '/roles') return [];
      if (path === '/screen-layouts') return screens;
      throw new Error(`Unexpected API request: ${path}`);
    });
    await act(async () => root.render(<StaffDirectoryPage isArabic />));
    await flush();
    await act(async () => (document.querySelector('button[aria-label="تعديل: مدرب الاختبار"]') as HTMLButtonElement).click());
  }

  it('shows the Add to HR form and the status by default', async () => {
    await open([]);
    expect(document.querySelector('form[aria-label="إضافة إلى الموارد البشرية"]')).toBeTruthy();
    expect(document.querySelector('article')?.textContent).toContain('نشط');
  });

  it('hides the Add to HR form and the status when the club turns them off', async () => {
    await open([layout]);
    expect(document.querySelector('form[aria-label="إضافة إلى الموارد البشرية"]')).toBeNull();
    expect(document.querySelector('article')?.textContent).not.toContain('نشط');
  });
});
