// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const BRANCH = '44444444-4444-4444-8444-444444444444';
const CUSTOM = '66666666-6666-4666-8666-666666666666';

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  auth: {
    hasPermission: vi.fn(),
    isOwner: true,
    branches: [] as { id: string; code: string; name: string }[],
    branchId: null as string | null,
    user: { id: 'owner-id' },
  },
}));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));

vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => mocks.auth,
}));

import AdministrationPage from './AdministrationPage';

const trainer = {
  id: '77777777-7777-4777-8777-777777777777',
  fullName: 'Senior Trainer',
  phone: '+249900000204',
  email: null,
  status: 'ACTIVE',
  lastLoginAt: null,
  staffAssignments: [{ role: 'TRAINER', branchId: BRANCH, branch: { code: 'MAIN', name: 'Main' }, customRoleId: CUSTOM, customRole: { name: 'Head coach' } }],
};

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('AdministrationPage custom roles (SEC-RBAC-01)', () => {
  let root: Root;

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById('root')!);
    mocks.apiRequest.mockReset();
    mocks.auth.hasPermission.mockReturnValue(true);
    mocks.auth.user = { id: 'owner-id' };
    mocks.auth.branches = [{ id: BRANCH, code: 'MAIN', name: 'Main' }];
    mocks.auth.branchId = BRANCH;
    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (path === '/branches?includeInactive=true') return [{ ...mocks.auth.branches[0], timezone: 'Africa/Khartoum', currency: 'SDG', address: null, phone: null, isActive: true }];
      if (path === '/staff') return [trainer];
      if (path === '/staff/me') return trainer;
      if (path === '/dashboard-customization/settings') return { roles: [], staffOverrides: [] };
      if (path === '/roles') return [{ key: 'TRAINER', kind: 'SYSTEM', name: 'TRAINER', baseRole: 'TRAINER' }, { key: CUSTOM, kind: 'CUSTOM', name: 'Head coach', baseRole: 'TRAINER' }];
      if (path === `/staff/${trainer.id}/assignments`) return trainer;
      if (path === `/staff/${trainer.id}/notification-preferences`) return { items: [{ kind: 'subscriptions', mode: 'ROLE', hasScreen: false, fromRole: false, receives: false }] };
      throw new Error(`Unexpected API request: ${path}`);
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('shows the custom role name and keeps it when assignments are saved', async () => {
    await act(async () => root.render(<AdministrationPage isArabic={false} />));
    await flush();
    expect(document.body.textContent).toContain('Head coach (custom, based on Trainer) (MAIN)');

    const name = Array.from(document.querySelectorAll('h3')).find((h) => h.textContent === 'Senior Trainer')!;
    const edit = name.parentElement!.nextElementSibling!.querySelector('button')!;
    await act(async () => edit.click());
    const roleSelect = document.querySelector('select[aria-label="Staff role"]') as HTMLSelectElement;
    expect(roleSelect.value).toBe(`custom:${CUSTOM}`);
    expect(Array.from(roleSelect.options).map((o) => o.textContent)).toContain('Head coach (custom, based on Trainer)');
    await flush();
    // NOTIF-RBAC-01: the alert exceptions sit on the same edit panel.
    expect(document.body.textContent).toContain('Alerts for this employee');
    expect(document.querySelector('select[aria-label="Receive Subscriptions and renewals"]')).not.toBeNull();

    const add = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Add assignment'))!;
    const save = add.nextElementSibling as HTMLButtonElement;
    await act(async () => save.click());
    await flush();

    const call = mocks.apiRequest.mock.calls.find(([path]) => path === `/staff/${trainer.id}/assignments`);
    expect(call).toBeDefined();
    expect((call![1] as { body: unknown }).body).toEqual({ assignments: [{ role: 'TRAINER', branchId: BRANCH, customRoleId: CUSTOM }] });
  });

  it('uses /staff/me when editing the authenticated account profile', async () => {
    mocks.auth.user = { id: trainer.id };
    await act(async () => root.render(<AdministrationPage isArabic={false} />));
    await flush();
    const heading = Array.from(document.querySelectorAll('h3')).find((item) => item.textContent === 'Senior Trainer')!;
    await act(async () => heading.parentElement!.nextElementSibling!.querySelector('button')!.click());
    const profileForm = Array.from(document.querySelectorAll('form')).find((form) =>
      form.querySelector('input[name="fullName"]') && form.querySelector('input[name="phone"]') && form.querySelector('input[name="email"]'),
    )!;
    await act(async () => profileForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    await flush();
    expect(mocks.apiRequest).toHaveBeenCalledWith('/staff/me', expect.objectContaining({ method: 'PATCH' }));
    expect(mocks.apiRequest).not.toHaveBeenCalledWith(`/staff/${trainer.id}`, expect.objectContaining({ method: 'PATCH' }));
    // Nobody sets alert exceptions on their own account.
    expect(document.body.textContent).not.toContain('Alerts for this employee');
  });

  it('does not ask for custom roles without role.manage', async () => {
    mocks.auth.hasPermission.mockImplementation((p: string) => p !== 'role.manage');
    await act(async () => root.render(<AdministrationPage isArabic={false} />));
    await flush();
    expect(mocks.apiRequest).not.toHaveBeenCalledWith('/roles');
    // The held custom role is still shown in the picker, not replaced by the first system role.
    const name = Array.from(document.querySelectorAll('h3')).find((h) => h.textContent === 'Senior Trainer')!;
    await act(async () => name.parentElement!.nextElementSibling!.querySelector('button')!.click());
    const roleSelect = document.querySelector('select[aria-label="Staff role"]') as HTMLSelectElement;
    expect(roleSelect.value).toBe(`custom:${CUSTOM}`);
    expect(roleSelect.selectedOptions[0]?.textContent).toBe('Head coach (custom, based on Trainer)');
  });
});
