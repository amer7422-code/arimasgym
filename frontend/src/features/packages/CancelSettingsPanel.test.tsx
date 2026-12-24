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

import CancelSettingsPanel, { feeValue, pickCancelSettings, type CancelSettings } from './CancelSettingsPanel';

// SUB-CANCEL-01: the release defaults, which keep cancelling as it was.
const defaults: CancelSettings = {
  cancelCreditMode: 'FULL', cancelFeeType: 'FIXED', cancelFeeValue: '0.00', cancelWindowEnabled: false, cancelWindowDays: 14,
  cancelBlockAfterVisit: false, cancelRefundNow: false, cancelReasonMode: 'REQUIRED', cancelReasons: ['ظروف صحية', 'أخرى'],
  cancelApprovalRequired: false, cancelApprovalFirstStep: false,
};

let stored: CancelSettings & { freezeDefaultMaxDays: number };
let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  stored = { ...defaults, freezeDefaultMaxDays: 30 };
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

function choose(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  setter?.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<CancelSettingsPanel isArabic />));
  return container;
}

const button = (view: HTMLElement, label: string) => Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes(label)) as HTMLButtonElement;

describe('Subscription settings → Refunds and cancellations', () => {
  it('starts with every rule off, and saves only the cancel fields', async () => {
    const view = await render();
    expect(view.textContent).toContain('الاسترداد والإلغاء');
    const switches = () => Array.from(view.querySelectorAll('input[role="switch"]')) as HTMLInputElement[];
    expect(switches().slice(0, 3).map((s) => s.checked)).toEqual([false, false, false]);
    await act(async () => { choose(view.querySelector('select[name="cancelCreditMode"]') as HTMLSelectElement, 'UNUSED'); });
    await act(async () => { choose(view.querySelector('select[name="cancelFeeType"]') as HTMLSelectElement, 'PERCENT'); });
    await act(async () => { setValue(view.querySelector('input[name="cancelFeeValue"]') as HTMLInputElement, '150'); });
    await act(async () => { switches()[0]?.click(); });
    await act(async () => { button(view, 'حفظ').click(); });

    const put = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/subscription-settings' && init?.method === 'PUT');
    // A percent above 100 is sent as 100.
    expect(put?.[1].body).toEqual({ ...defaults, cancelCreditMode: 'UNUSED', cancelFeeType: 'PERCENT', cancelFeeValue: '100.00', cancelWindowEnabled: true });
    expect(put?.[1].body).not.toHaveProperty('freezeDefaultMaxDays');
    expect(view.textContent).toContain('تم الحفظ.');
  });

  // SUB-CANCEL-02: turning approval off also turns the first approval off, and the panel links the approvals center.
  it('turns cancel approval on with an optional first approval, and links the approvals center', async () => {
    stored = { ...stored, cancelApprovalRequired: true, cancelApprovalFirstStep: true };
    const view = await render();
    expect(view.textContent).toContain('الإلغاء يحتاج موافقة');
    expect(view.querySelector('a[href="#/system/approvals"]')?.textContent).toContain('مركز الموافقات');
    const approval = Array.from(view.querySelectorAll('input[role="switch"]')).find((s) => s.closest('label, div')?.textContent?.includes('الإلغاء يحتاج موافقة')) as HTMLInputElement;
    await act(async () => { approval.click(); });
    await act(async () => { button(view, 'حفظ').click(); });
    const put = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/subscription-settings' && init?.method === 'PUT');
    expect(put?.[1].body).toMatchObject({ cancelApprovalRequired: false, cancelApprovalFirstStep: false });
  });

  it('keeps only the cancel fields, and sends fees as the server takes them', () => {
    expect(Object.keys(pickCancelSettings({ ...defaults, freezeDefaultMaxDays: 30 } as CancelSettings))).toHaveLength(11);
    expect(feeValue('12.345', 'FIXED')).toBe('12.35');
    expect(feeValue('-5', 'FIXED')).toBe('0.00');
    expect(feeValue('250', 'PERCENT')).toBe('100.00');
  });
});
