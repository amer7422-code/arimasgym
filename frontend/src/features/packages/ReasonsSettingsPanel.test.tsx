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

import ReasonsSettingsPanel, { pickReasonSettings } from './ReasonsSettingsPanel';
import type { FinancialReasons } from '../../shared/financialReasons';

// SUB-REASONS-01: the release defaults: no discount reason, an optional reschedule reason, suggested lists.
const defaults: FinancialReasons = {
  discountReasonMode: 'HIDDEN', discountReasons: ['عرض ترويجي'], refundReasons: ['دفع مكرر'], creditNoteReasons: [], saleCancelReasons: [],
  sellerChangeReasons: [], rescheduleReasonMode: 'OPTIONAL', rescheduleReasons: [],
};

let stored: FinancialReasons & { freezeDefaultMaxDays: number };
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
  await act(async () => root?.render(<ReasonsSettingsPanel isArabic />));
  return container;
}

const button = (view: HTMLElement, label: string) => Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes(label)) as HTMLButtonElement;

describe('Subscription settings → Reasons for financial changes', () => {
  it('shows six lists, keeps refunds always required, and saves only its fields', async () => {
    const view = await render();
    expect(view.textContent).toContain('أسباب التغييرات المالية');
    expect(view.querySelectorAll('fieldset')).toHaveLength(6);
    expect((view.querySelector('select[name="discountReasonMode"]') as HTMLSelectElement).value).toBe('HIDDEN');
    expect((view.querySelector('select[name="rescheduleReasonMode"]') as HTMLSelectElement).value).toBe('OPTIONAL');
    expect(view.textContent).toContain('السبب إلزامي دائماً');

    await act(async () => { choose(view.querySelector('select[name="discountReasonMode"]') as HTMLSelectElement, 'REQUIRED'); });
    await act(async () => { setValue(view.querySelector('input[name="new-creditNoteReasons"]') as HTMLInputElement, 'خطأ في الفاتورة'); });
    const addButtons = Array.from(view.querySelectorAll('button')).filter((b) => b.textContent?.includes('إضافة سبب'));
    await act(async () => { addButtons[2]?.click(); });
    await act(async () => { (view.querySelector('button[aria-label="حذف السبب: دفع مكرر"]') as HTMLButtonElement).click(); });
    await act(async () => { button(view, 'حفظ').click(); });

    const put = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/subscription-settings' && init?.method === 'PUT');
    expect(put?.[1].body).toEqual({ ...defaults, discountReasonMode: 'REQUIRED', refundReasons: [], creditNoteReasons: ['خطأ في الفاتورة'] });
    expect(view.textContent).toContain('حُفظت أسباب التغييرات المالية.');
    expect(Object.keys(pickReasonSettings({ ...defaults, freezeDefaultMaxDays: 30 } as FinancialReasons))).toHaveLength(8);
  });
});
