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

import TransferSettingsPanel, { feeText } from './TransferSettingsPanel';

// SUB-TRANSFER-01: the release defaults, transfers off and no fee.
const stored = {
  subscriptionOptional: true, freezeDefaultMaxDays: 30,
  transferEnabled: false, transferOtherBranch: false, transferMinRemainingDays: 0, transferBlockDebt: true, transferNoRetransfer: false,
  transferQueueAfterActive: false, transferReasonMode: 'OPTIONAL', transferReasons: ['سفر', 'هدية'], transferMoveTrainerSessions: true,
  transferMoveGuestPasses: true, transferMoveFreeze: true, transferMoveServices: true, transferKeepTrainer: false, transferFeeType: 'FIXED',
  transferFeeValue: '0.00', transferFeeLocked: false, transferFeePayer: 'RECEIVER', transferFeeCredit: 'ORIGINAL_SELLER',
  transferFeeInSalesTotal: false, transferFeeBySeller: false, transferApprovalRequired: false, transferApprovalFirstStep: false,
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

function choose(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  setter?.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<TransferSettingsPanel isArabic />));
  return container;
}

const saveButton = (view: HTMLElement) => Array.from(view.querySelectorAll('button')).find((b) => b.textContent === 'حفظ') as HTMLButtonElement;

describe('Subscription settings → Transfers between members', () => {
  it('starts with transfers off, no fee, and the receiver paying any fee', async () => {
    const view = await render();
    const switches = Array.from(view.querySelectorAll('input[role="switch"]')) as HTMLInputElement[];
    // On, lock, sales total, per seller, approval, other branch, minimum days, debt, no re-transfer, queue, reason, 4 moves, keep trainer.
    expect(switches.map((s) => s.checked)).toEqual([false, false, false, false, false, false, false, true, false, false, true, true, true, true, true, false]);
    expect((view.querySelector('input[name="transferFeeValue"]') as HTMLInputElement).value).toBe('0.00');
    expect((view.querySelector('select[name="transferFeePayer"]') as HTMLSelectElement).value).toBe('RECEIVER');
    expect((view.querySelector('select[name="transferFeeCredit"]') as HTMLSelectElement).value).toBe('ORIGINAL_SELLER');
    expect(view.querySelector('input[name="transferMinRemainingDays"]')).toBeNull();
    expect(view.textContent).toContain('هدية');
    expect(view.querySelector('a[href="#/marketing/whatsapp/automations"]')).not.toBeNull();
    expect(view.querySelector('a[href="#/system/roles"]')).not.toBeNull();
  });

  it('saves only the transfer fields, with the fee and the rules the owner set', async () => {
    const view = await render();
    const switches = () => Array.from(view.querySelectorAll('input[role="switch"]')) as HTMLInputElement[];
    await act(async () => { switches()[0]?.click(); });
    await act(async () => { choose(view.querySelector('select[name="transferFeeType"]') as HTMLSelectElement, 'PERCENT'); });
    await act(async () => { setValue(view.querySelector('input[name="transferFeeValue"]') as HTMLInputElement, '150'); });
    await act(async () => { choose(view.querySelector('select[name="transferFeePayer"]') as HTMLSelectElement, 'GIVER'); });
    await act(async () => { choose(view.querySelector('select[name="transferFeeCredit"]') as HTMLSelectElement, 'TRANSFER_STAFF'); });
    await act(async () => { switches()[1]?.click(); });
    await act(async () => { switches()[3]?.click(); });
    await act(async () => { switches()[6]?.click(); });
    await act(async () => { setValue(view.querySelector('input[name="transferMinRemainingDays"]') as HTMLInputElement, '10'); });
    await act(async () => { switches()[8]?.click(); });
    const required = Array.from(view.querySelectorAll('input[type="radio"]')).find((r) => (r as HTMLInputElement).value === 'required') as HTMLInputElement;
    await act(async () => { required.click(); });
    await act(async () => { switches()[13]?.click(); });
    await act(async () => { saveButton(view).click(); });

    const put = mocks.apiRequest.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(put?.[1].body).toEqual({
      transferEnabled: true, transferOtherBranch: false, transferMinRemainingDays: 10, transferBlockDebt: true, transferNoRetransfer: true,
      transferQueueAfterActive: false, transferReasonMode: 'REQUIRED', transferReasons: ['سفر', 'هدية'], transferMoveTrainerSessions: true,
      transferMoveGuestPasses: true, transferMoveFreeze: false, transferMoveServices: true, transferKeepTrainer: false, transferFeeType: 'PERCENT',
      transferFeeValue: '100.00', transferFeeLocked: true, transferFeePayer: 'GIVER', transferFeeCredit: 'TRANSFER_STAFF',
      transferFeeInSalesTotal: false, transferFeeBySeller: true, transferApprovalRequired: false, transferApprovalFirstStep: false,
    });
    expect(view.textContent).toContain('تم الحفظ.');
  });

  // SUB-TRANSFER-02: the first approval is offered only once approval is on, and goes off with it.
  it('turns approval on with a first step, and turning approval off clears the first step', async () => {
    const view = await render();
    const switches = () => Array.from(view.querySelectorAll('input[role="switch"]')) as HTMLInputElement[];
    expect(view.textContent).not.toContain('موافقة أولى قبل النهائية');
    await act(async () => { switches()[4]?.click(); });
    expect(view.textContent).toContain('موافقة أولى قبل النهائية');
    await act(async () => { switches()[5]?.click(); });
    await act(async () => { saveButton(view).click(); });
    let put = mocks.apiRequest.mock.calls.filter(([, init]) => init?.method === 'PUT').slice(-1)[0];
    expect(put?.[1].body).toMatchObject({ transferApprovalRequired: true, transferApprovalFirstStep: true });

    await act(async () => { switches()[4]?.click(); });
    await act(async () => { saveButton(view).click(); });
    put = mocks.apiRequest.mock.calls.filter(([, init]) => init?.method === 'PUT').slice(-1)[0];
    expect(put?.[1].body).toMatchObject({ transferApprovalRequired: false, transferApprovalFirstStep: false });
  });

  it('writes the fee as the server takes it', () => {
    expect(feeText('', false)).toBe('0.00');
    expect(feeText('-5', false)).toBe('0.00');
    expect(feeText('2500.5', false)).toBe('2500.50');
    expect(feeText('120', true)).toBe('100.00');
  });
});
