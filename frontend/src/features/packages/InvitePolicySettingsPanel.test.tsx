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

import InvitePolicySettingsPanel, { pickInvitePolicy, type InvitePolicySettings } from './InvitePolicySettingsPanel';

// SUB-INVITES-01: the release defaults keep today's invitations.
const defaults: InvitePolicySettings = {
  invitePassEnabled: true, inviteValidDays: 7, inviteValidUnit: 'DAYS', inviteAnyBranch: false,
  guestInviteLimitEnabled: false, guestInviteMax: 2, guestInviteReset: 'CALENDAR_MONTH',
  staffInviteLimitEnabled: false, staffInviteMax: 10, staffInvitePeriod: 'MONTH', staffReinviteBlock: false,
  inviteNationalIdPolicy: 'ALLOW', inviteOverrideRequestsEnabled: false,
};

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: Record<string, unknown> }) => {
    if (path === '/subscription-settings' && !init) return { ...defaults, freezeDefaultMaxDays: 30 };
    if (path === '/subscription-settings' && init?.method === 'PUT') return { ...defaults, ...init.body };
    throw new Error(`unexpected ${path}`);
  });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

function choose(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  setter?.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<InvitePolicySettingsPanel isArabic />));
  return container;
}

const switchFor = (view: HTMLElement, label: string) =>
  Array.from(view.querySelectorAll<HTMLInputElement>('input[role="switch"], button[role="switch"]')).find((el) => (el.closest('.setting-toggle-row')?.textContent ?? '').includes(label)) as HTMLElement;

describe('Subscription settings → Invitation policy', () => {
  it('starts at today\'s values, shows the coming rows, and saves only its fields', async () => {
    const view = await render();
    expect(view.textContent).toContain('سياسة الدعوات');
    expect(view.textContent).toContain('تذكرة الدعوة');
    expect(view.textContent).toContain('حدود دعوات الموظفين');
    // SUB-INVITES-02: the pass, the rating link and the word to the inviter link to their automatic messages.
    expect(view.querySelectorAll('[data-coming="true"]').length).toBe(6);
    expect(Array.from(view.querySelectorAll<HTMLAnchorElement>('[data-automation="true"] a')).map((a) => a.getAttribute('href'))).toEqual(Array(3).fill('#/marketing/whatsapp/automations'));
    expect((view.querySelector('input[name="inviteValidDays"]') as HTMLInputElement).value).toBe('7');
    expect((view.querySelector('select[name="inviteNationalIdPolicy"]') as HTMLSelectElement).value).toBe('ALLOW');

    await act(async () => { choose(view.querySelector('select[name="inviteValidUnit"]') as HTMLSelectElement, 'HOURS'); });
    await act(async () => { choose(view.querySelector('select[name="inviteNationalIdPolicy"]') as HTMLSelectElement, 'WARN'); });
    await act(async () => { switchFor(view, 'تحديد عدد مرات دعوة الضيف').click(); });
    await act(async () => { switchFor(view, 'إرسال طلب تجاوز للمدير').click(); });
    expect(view.querySelector('select[name="guestInviteReset"]')).not.toBeNull();
    await act(async () => { (Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes('حفظ')) as HTMLButtonElement).click(); });

    const put = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/subscription-settings' && init?.method === 'PUT');
    expect(put?.[1].body).toEqual({ ...defaults, inviteValidUnit: 'HOURS', inviteNationalIdPolicy: 'WARN', guestInviteLimitEnabled: true, inviteOverrideRequestsEnabled: true });
    expect(view.textContent).toContain('حُفظت سياسة الدعوات.');
    expect(Object.keys(pickInvitePolicy({ ...defaults, freezeDefaultMaxDays: 30 } as InvitePolicySettings))).toHaveLength(13);
  });
});
