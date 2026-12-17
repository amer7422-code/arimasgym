// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(message: string, readonly status: number) { super(message); }
  },
  apiRequest: mocks.apiRequest,
}));

import InviteFriendSettingsPanel from './InviteFriendSettingsPanel';

const stored = { subscriptionOptional: true, requirePhoto: false, inviteFriendEnabled: false, inviteValidDays: 7, referralRewardDays: 7 };

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: Record<string, unknown> }) => {
    if (path === '/subscription-settings' && !init) return stored;
    if (path === '/subscription-settings' && init?.method === 'PUT') return { ...stored, ...init.body };
    throw new Error(`unexpected ${path}`);
  });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

function setValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('Settings → Customers and registration → Invite a friend', () => {
  it('starts off, and saves only the invite fields', async () => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root?.render(<InviteFriendSettingsPanel isArabic />));
    const view = container;

    const toggle = view.querySelector('input[name="inviteFriendEnabled"]') as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect((view.querySelector('input[name="inviteValidDays"]') as HTMLInputElement).value).toBe('7');
    expect(view.textContent).toContain('الباقات تبدأ بصفر دعوات');

    await act(async () => { toggle.click(); });
    await act(async () => { setValue(view.querySelector('input[name="referralRewardDays"]') as HTMLInputElement, '10'); });
    await act(async () => { (Array.from(view.querySelectorAll('button')).find((b) => b.textContent === 'حفظ') as HTMLButtonElement).click(); });

    const put = mocks.apiRequest.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(put?.[1].body).toEqual({ inviteFriendEnabled: true, inviteValidDays: 7, referralRewardDays: 10 });
    expect(view.textContent).toContain('تم الحفظ.');
  });

  it('refuses days outside the allowed range before sending', async () => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root?.render(<InviteFriendSettingsPanel isArabic />));
    const view = container;
    await act(async () => { setValue(view.querySelector('input[name="inviteValidDays"]') as HTMLInputElement, '0'); });
    await act(async () => { (Array.from(view.querySelectorAll('button')).find((b) => b.textContent === 'حفظ') as HTMLButtonElement).click(); });
    expect(mocks.apiRequest.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
    expect(view.querySelector('[role="alert"]')?.textContent).toContain('من 1 إلى 90');
  });
});
