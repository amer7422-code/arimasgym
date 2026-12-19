// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  auth: {
    hasPermission: vi.fn(),
    branches: [] as { id: string; code: string; name: string }[],
    branchId: null as string | null,
  },
}));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));

vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => mocks.auth,
}));

import RolesPage, { type RolePermissions } from './RolesPage';

const BRANCH = '44444444-4444-4444-8444-444444444444';

const data: RolePermissions = {
  branchId: null,
  groups: [
    { key: 'STORE', name: 'المتجر والمخزون', description: 'المنتجات والمخزون ونقطة البيع.' },
    { key: 'REPORTS', name: 'التقارير والسجلات', description: 'التقارير وسجل التدقيق.' },
    { key: 'STAFF_ROLES', name: 'الموظفون والأدوار', description: 'إدارة الموظفين والأدوار.' },
  ],
  catalog: [
    { code: 'pos.sell', level: 'BRANCH', kioskAllowed: false, group: 'STORE', label: 'البيع في نقطة البيع', description: 'إتمام بيع منتجات في نقطة البيع.' },
    { code: 'report.view', level: 'BRANCH', kioskAllowed: false, group: 'REPORTS', label: 'التقارير', description: 'فتح التقارير المالية والتشغيلية للفرع.' },
    { code: 'role.manage', level: 'ORG', kioskAllowed: false, group: 'STAFF_ROLES', label: 'تخصيص الأدوار والصلاحيات', description: 'تشغيل الصلاحيات وإيقافها لكل دور.' },
  ],
  roles: [
    {
      key: 'OWNER', kind: 'SYSTEM', name: 'OWNER', description: null, baseRole: 'OWNER', editable: false, grantedCount: 2, holdersCount: 1,
      permissions: [{ permission: 'pos.sell', granted: true, source: 'OWNER' }, { permission: 'report.view', granted: true, source: 'OWNER' }],
    },
    {
      key: 'RECEPTIONIST', kind: 'SYSTEM', name: 'RECEPTIONIST', description: null, baseRole: 'RECEPTIONIST', editable: true, grantedCount: 1, holdersCount: 3,
      permissions: [{ permission: 'pos.sell', granted: true, source: 'DEFAULT' }, { permission: 'report.view', granted: false, source: 'DEFAULT' }, { permission: 'role.manage', granted: false, source: 'DEFAULT' }],
    },
    {
      key: 'custom-trainer', kind: 'CUSTOM', name: 'مدرب متقدم', description: null, baseRole: 'TRAINER', editable: true, grantedCount: 1, holdersCount: 0,
      permissions: [{ permission: 'pos.sell', granted: false, source: 'NOT_GRANTED' }, { permission: 'report.view', granted: true, source: 'ORGANIZATION' }, { permission: 'role.manage', granted: false, source: 'NOT_GRANTED' }],
    },
  ],
};

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('RolesPage', () => {
  let root: Root;

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById('root')!);
    mocks.apiRequest.mockReset();
    mocks.auth.hasPermission.mockImplementation((p: string) => p === 'role.manage');
    mocks.auth.branches = [{ id: BRANCH, code: 'MAIN', name: 'الفرع الرئيسي' }];
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string; body?: unknown }) => {
      if (path.startsWith('/roles/permissions')) return data;
      if (path === '/roles/RECEPTIONIST/permissions') return data;
      if (path === '/roles' && options?.method === 'POST') return { key: 'created-custom-role' };
      if (path === '/roles/custom-trainer/clone' && options?.method === 'POST') return { key: 'cloned-custom-role' };
      if (path === '/roles/custom-trainer' && options?.method === 'DELETE') return { deleted: true };
      throw new Error(`Unexpected API request: ${path}`);
    });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = '';
  });

  it('shows each permission in its group with its Arabic name and explanation', async () => {
    await act(async () => root.render(<RolesPage isArabic />));
    await flush();
    const text = document.body.textContent ?? '';
    expect(text).toContain('الأدوار والصلاحيات');
    expect(text).toContain('المتجر والمخزون');
    expect(text).toContain('البيع في نقطة البيع');
    expect(text).toContain('فتح التقارير المالية والتشغيلية للفرع.');
    expect(text).toContain('موظف الاستقبال');
    expect(mocks.apiRequest).toHaveBeenCalledWith('/roles/permissions');
  });

  it('sends only the changed permissions with a reason and an idempotency key', async () => {
    await act(async () => root.render(<RolesPage isArabic />));
    await flush();
    const reportBox = document.getElementById('perm-report.view') as HTMLInputElement;
    expect(reportBox.checked).toBe(false);
    await act(async () => reportBox.click());
    const reason = Array.from(document.querySelectorAll('input')).find((i) => i.maxLength === 300) as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(reason, 'الاستقبال يغلق اليوم');
      reason.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const form = reason.closest('form') as HTMLFormElement;
    await act(async () => form.requestSubmit());
    await flush();
    const call = mocks.apiRequest.mock.calls.find(([path]) => path === '/roles/RECEPTIONIST/permissions');
    expect(call).toBeDefined();
    const options = call![1] as { method: string; headers: Record<string, string>; body: { branchId: string | null; changes: unknown[]; reason: string } };
    expect(options.method).toBe('PUT');
    expect(options.headers['Idempotency-Key']).toBeTruthy();
    expect(options.body).toEqual({ branchId: null, changes: [{ permission: 'report.view', granted: true }], reason: 'الاستقبال يغلق اليوم' });
  });

  it('asks for a typed confirmation before granting a high-impact permission, and sends nothing before it', async () => {
    await act(async () => root.render(<RolesPage isArabic />));
    await flush();
    const setValue = async (input: HTMLInputElement, value: string) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    };
    await act(async () => (document.getElementById('perm-role.manage') as HTMLInputElement).click());
    expect(document.body.textContent).toContain('تأكيد صلاحيات عالية الأثر');
    const reason = Array.from(document.querySelectorAll('input')).find((i) => i.maxLength === 300) as HTMLInputElement;
    await setValue(reason, 'مدير يدير الأدوار');
    const form = reason.closest('form') as HTMLFormElement;
    await act(async () => form.requestSubmit());
    await flush();
    const puts = () => mocks.apiRequest.mock.calls.filter(([, options]) => (options as { method?: string } | undefined)?.method === 'PUT');
    expect(puts()).toHaveLength(0);

    const confirm = document.querySelector('input[aria-label="كلمة التأكيد"]') as HTMLInputElement;
    await setValue(confirm, 'خطأ');
    await act(async () => form.requestSubmit());
    await flush();
    expect(puts()).toHaveLength(0);

    await setValue(confirm, 'أوافق');
    await act(async () => form.requestSubmit());
    await flush();
    expect(puts()).toHaveLength(1);
    expect((puts()[0]![1] as { body: { changes: unknown[] } }).body.changes).toEqual([{ permission: 'role.manage', granted: true }]);
  });

  it('limits branch scope to branch permissions and saves the branch-specific change', async () => {
    await act(async () => root.render(<RolesPage isArabic />));
    await flush();

    const scope = document.querySelector('select[aria-label="نطاق التعديل"]') as HTMLSelectElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(scope, BRANCH);
      scope.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await flush();

    const branchPermission = document.getElementById('perm-report.view') as HTMLInputElement;
    const organizationPermission = document.getElementById('perm-role.manage') as HTMLInputElement;
    expect(branchPermission.disabled).toBe(false);
    expect(organizationPermission.disabled).toBe(true);
    await act(async () => branchPermission.click());

    const reason = Array.from(document.querySelectorAll('input')).find((input) => input.maxLength === 300) as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(reason, 'صلاحية خاصة بالفرع');
      reason.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => (reason.closest('form') as HTMLFormElement).requestSubmit());
    await flush();

    const update = mocks.apiRequest.mock.calls.find(([path, options]) =>
      path === '/roles/RECEPTIONIST/permissions' && (options as { method?: string } | undefined)?.method === 'PUT',
    );
    expect(update).toBeDefined();
    expect((update![1] as { body: unknown }).body).toEqual({
      branchId: BRANCH,
      changes: [{ permission: 'report.view', granted: true }],
      reason: 'صلاحية خاصة بالفرع',
    });
  });

  it('keeps the owner role read-only', async () => {
    await act(async () => root.render(<RolesPage isArabic />));
    await flush();
    const ownerButton = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('المالك'))!;
    await act(async () => ownerButton.click());
    expect((document.getElementById('perm-pos.sell') as HTMLInputElement).disabled).toBe(true);
    expect(document.body.textContent).toContain('المالك يملك كل الصلاحيات دائما');
  });

  it('creates a custom role with the selected immutable base role and start-from source', async () => {
    await act(async () => root.render(<RolesPage isArabic />));
    await flush();

    const name = Array.from(document.querySelectorAll('input')).find((input) => input.maxLength === 60) as HTMLInputElement;
    const setValue = async (element: HTMLInputElement | HTMLSelectElement, value: string) => {
      await act(async () => {
        const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
        element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      });
    };
    await setValue(name, 'مدرب أول');
    const selects = Array.from(document.querySelectorAll('select'));
    await setValue(selects[0]!, 'TRAINER');
    await setValue(selects[1]!, 'RECEPTIONIST');
    const form = name.closest('form') as HTMLFormElement;
    await act(async () => form.requestSubmit());
    await flush();

    const create = mocks.apiRequest.mock.calls.find(([path, options]) => path === '/roles' && (options as { method?: string } | undefined)?.method === 'POST');
    expect(create).toBeDefined();
    expect(create![1]).toMatchObject({
      method: 'POST',
      body: { name: 'مدرب أول', baseRole: 'TRAINER', startFrom: 'RECEPTIONIST' },
    });
  });

  it('clones a custom role and sends the requested new name', async () => {
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('نسخة المدرب');
    await act(async () => root.render(<RolesPage isArabic />));
    await flush();

    const custom = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.includes('مدرب متقدم'));
    expect(custom).toBeDefined();
    await act(async () => custom!.click());
    const clone = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'نسخ');
    expect(clone).toBeDefined();
    await act(async () => clone!.click());
    await flush();

    expect(prompt).toHaveBeenCalled();
    expect(mocks.apiRequest).toHaveBeenCalledWith('/roles/custom-trainer/clone', {
      method: 'POST',
      body: { name: 'نسخة المدرب' },
    });
    prompt.mockRestore();
  });

  it('requests deletion only after the owner confirms a custom role', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await act(async () => root.render(<RolesPage isArabic />));
    await flush();

    const custom = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.includes('مدرب متقدم'));
    expect(custom).toBeDefined();
    await act(async () => custom!.click());
    const remove = Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'حذف');
    expect(remove).toBeDefined();
    await act(async () => remove!.click());
    await flush();

    expect(confirm).toHaveBeenCalled();
    expect(mocks.apiRequest).toHaveBeenCalledWith('/roles/custom-trainer', { method: 'DELETE' });
    confirm.mockRestore();
  });

  it('shows nothing to someone without role.manage', async () => {
    mocks.auth.hasPermission.mockReturnValue(false);
    await act(async () => root.render(<RolesPage isArabic />));
    expect(document.body.textContent).toContain('ليس لديك الصلاحية، راجع مدير فرعك.');
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });
});
