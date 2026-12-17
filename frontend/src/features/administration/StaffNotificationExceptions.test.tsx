// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));

import StaffNotificationExceptions, { type NotificationPreference } from './StaffNotificationExceptions';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const USER = '77777777-7777-4777-8777-777777777777';
let root: Root | undefined;
let container: HTMLDivElement | undefined;
let items: NotificationPreference[];

beforeEach(() => {
  items = [
    { kind: 'subscriptions', mode: 'ROLE', hasScreen: true, fromRole: true, receives: true },
    { kind: 'leads', mode: 'ROLE', hasScreen: true, fromRole: true, receives: true },
    { kind: 'cash', mode: 'ROLE', hasScreen: true, fromRole: false, receives: false },
    { kind: 'whatsapp', mode: 'ROLE', hasScreen: false, fromRole: false, receives: false },
  ];
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: { preferences: { kind: string; mode: string }[] } }) => {
    if (path !== `/staff/${USER}/notification-preferences`) throw new Error(`unexpected ${path}`);
    if (init?.method === 'PUT') {
      for (const change of init.body?.preferences ?? []) {
        items = items.map((i) => i.kind !== change.kind ? i : { ...i, mode: change.mode as NotificationPreference['mode'], receives: i.hasScreen && (change.mode === 'ON' || (change.mode === 'ROLE' && i.fromRole)) });
      }
    }
    return { items };
  });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

async function mount() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<StaffNotificationExceptions isArabic userId={USER} />));
  return container;
}

const selectFor = (view: HTMLElement, label: string) => view.querySelector(`select[aria-label="استقبال ${label}"]`) as HTMLSelectElement;

async function choose(select: HTMLSelectElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
    setter?.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

describe('alert exceptions on the staff edit page', () => {
  it('lists each alert kind with what the role gives and what the employee receives now', async () => {
    const view = await mount();
    expect(view.textContent).toContain('الإشعارات والتنبيهات لهذا الموظف');
    expect(selectFor(view, 'الاشتراكات والتجديد').value).toBe('ROLE');
    expect(selectFor(view, 'الخزينة').options[0]?.textContent).toBe('حسب الدور (لا يستلمها)');
    expect(selectFor(view, 'الاشتراكات والتجديد').options[0]?.textContent).toBe('حسب الدور (يستلمها)');
    expect(view.textContent).toContain('لا يملك صلاحية الشاشة التي يفتحها هذا التنبيه');
  });

  it('saves one kind at a time and shows the result from the server', async () => {
    const view = await mount();
    await choose(selectFor(view, 'الخزينة'), 'ON');
    expect(mocks.apiRequest).toHaveBeenCalledWith(`/staff/${USER}/notification-preferences`, { method: 'PUT', body: { preferences: [{ kind: 'cash', mode: 'ON' }] } });
    expect(selectFor(view, 'الخزينة').value).toBe('ON');
    await choose(selectFor(view, 'العملاء المحتملون ومتابعة المبيعات'), 'OFF');
    expect(selectFor(view, 'العملاء المحتملون ومتابعة المبيعات').value).toBe('OFF');
    expect(items.find((i) => i.kind === 'leads')?.receives).toBe(false);
  });

  it('says so when the server refuses', async () => {
    mocks.apiRequest.mockRejectedValueOnce(new Error('ممنوع'));
    const view = await mount();
    expect(view.querySelector('[role="alert"]')?.textContent).toBe('ممنوع');
  });
});
