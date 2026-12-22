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

import FreezeSettingsPanel from './FreezeSettingsPanel';

// SUB-FREEZE-01: the release defaults, every rule off.
const stored = {
  subscriptionOptional: true, inviteFriendEnabled: false,
  freezeBackdateMaxDays: 7, freezeDefaultMaxDays: 30, freezeMinDaysEnabled: false, freezeMinDays: 7, freezeMaxCount: 0,
  freezeBlockLastDays: 0, freezeReasonMode: 'OPTIONAL', freezeReasons: ['سفر', 'مرض'], freezeBackdateReasonRequired: false,
  freezeExhaustedAlert: false,
};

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

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<FreezeSettingsPanel isArabic />));
  return container;
}

describe('Subscription settings → Freezing', () => {
  it('starts with every rule off, and shows a rule value only once its switch is on', async () => {
    const view = await render();
    const switches = Array.from(view.querySelectorAll('input[role="switch"]')) as HTMLInputElement[];
    // Minimum, count, last days, reason, backdate reason, alert.
    expect(switches.map((s) => s.checked)).toEqual([false, false, false, true, false, false]);
    expect(view.querySelector('input[name="freezeMinDays"]')).toBeNull();
    expect(view.querySelector('input[name="freezeMaxCount"]')).toBeNull();
    expect((view.querySelector('input[name="freezeDefaultMaxDays"]') as HTMLInputElement).value).toBe('30');
    expect(view.textContent).toContain('سفر');
    expect(view.querySelector('a[href="#/system/roles"]')).not.toBeNull();
  });

  it('saves only the freeze fields, with the rules the owner turned on', async () => {
    const view = await render();
    const switches = () => Array.from(view.querySelectorAll('input[role="switch"]')) as HTMLInputElement[];
    await act(async () => { switches()[0]?.click(); });
    await act(async () => { setValue(view.querySelector('input[name="freezeMinDays"]') as HTMLInputElement, '2'); });
    await act(async () => { switches()[1]?.click(); });
    await act(async () => { switches()[2]?.click(); });
    // Reason: required instead of optional.
    const required = Array.from(view.querySelectorAll('input[type="radio"]')).find((r) => (r as HTMLInputElement).value === 'required') as HTMLInputElement;
    await act(async () => { required.click(); });
    await act(async () => { switches()[5]?.click(); });
    await act(async () => { (Array.from(view.querySelectorAll('button')).find((b) => b.textContent === 'حفظ') as HTMLButtonElement).click(); });

    const put = mocks.apiRequest.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(put?.[1].body).toEqual({
      freezeBackdateMaxDays: 7, freezeDefaultMaxDays: 30, freezeMinDaysEnabled: true, freezeMinDays: 2, freezeMaxCount: 1,
      freezeBlockLastDays: 3, freezeReasonMode: 'REQUIRED', freezeReasons: ['سفر', 'مرض'], freezeBackdateReasonRequired: false,
      freezeExhaustedAlert: true,
    });
    expect(view.textContent).toContain('تم الحفظ.');
  });

  it('hides the reason field when its switch is turned off', async () => {
    const view = await render();
    const reasonSwitch = (Array.from(view.querySelectorAll('input[role="switch"]')) as HTMLInputElement[])[3] as HTMLInputElement;
    await act(async () => { reasonSwitch.click(); });
    await act(async () => { (Array.from(view.querySelectorAll('button')).find((b) => b.textContent === 'حفظ') as HTMLButtonElement).click(); });
    const put = mocks.apiRequest.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(put?.[1].body.freezeReasonMode).toBe('HIDDEN');
  });
});
