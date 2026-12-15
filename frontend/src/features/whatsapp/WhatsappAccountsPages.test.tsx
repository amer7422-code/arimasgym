// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));

import WhatsappAccountsPage from './WhatsappAccountsPage';

const account = {
  id: '22222222-2222-4222-8222-222222222222',
  label: 'رقم الاستقبال',
  provider: 'WEB_QR',
  phoneNumber: null,
  status: 'NOT_LINKED',
  isAutoSend: false,
  dailyLimit: 30,
  sentToday: 0,
  lastConnectedAt: null,
  lastDisconnectReason: null,
  createdAt: '2026-12-15T12:00:00.000Z',
  updatedAt: '2026-12-15T12:00:00.000Z',
};

function setValue(element: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement;

describe('WhatsApp numbers and consent pages (WA-002)', () => {
  let root: Root;

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById('root')!);
    mocks.apiRequest.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  it('warns about the ban risk and disables linking while the server has it switched off', async () => {
    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (path === '/whatsapp/accounts') {
        return { linkingAvailable: false, linkingUnavailableReason: 'WHATSAPP_WEB_DISABLED', summary: { total: 1, connected: 0, disconnected: 0, notLinked: 1, capacityToday: 0, sentToday: 0, heldMessages: 0 }, items: [account] };
      }
      throw new Error(`Unexpected API request: ${path}`);
    });
    await act(async () => root.render(<WhatsappAccountsPage isArabic />));
    await flush();

    expect(document.querySelector('[data-testid="whatsapp-risk"]')?.textContent).toContain('قد يحظر واتساب الرقم');
    expect(document.body.textContent).toContain('WHATSAPP_WEB_ENABLED');
    expect(document.querySelectorAll('[data-testid="whatsapp-account"]')).toHaveLength(1);
    expect(button('ربط بـ QR').disabled).toBe(true);
  });

  it('shows the QR to scan once linking starts', async () => {
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string; body?: unknown }) => {
      if (path === '/whatsapp/accounts') {
        return { linkingAvailable: true, linkingUnavailableReason: null, summary: { total: 1, connected: 0, disconnected: 0, notLinked: 1, capacityToday: 0, sentToday: 0, heldMessages: 0 }, items: [account] };
      }
      if (path === `/whatsapp/accounts/${account.id}/link` && options?.method === 'POST') {
        return { account: { ...account, status: 'LINKING' }, qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>', pairingCode: null, lastError: null, runningHere: true };
      }
      throw new Error(`Unexpected API request: ${path}`);
    });
    await act(async () => root.render(<WhatsappAccountsPage isArabic />));
    await flush();

    await act(async () => button('ربط بـ QR').click());
    await flush();

    const post = mocks.apiRequest.mock.calls.find(([path, options]) => path.endsWith('/link') && (options as { method?: string } | undefined)?.method === 'POST');
    expect(post?.[1]).toEqual({ method: 'POST', body: { method: 'QR' } });
    const img = document.querySelector('[data-testid="whatsapp-link-panel"] img') as HTMLImageElement;
    expect(img.getAttribute('src')).toContain('data:image/svg+xml');
    expect(document.body.textContent).toContain('الأجهزة المرتبطة');
  });

  it('asks for the number before requesting a pairing code', async () => {
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string; body?: unknown }) => {
      if (path === '/whatsapp/accounts') {
        return { linkingAvailable: true, linkingUnavailableReason: null, summary: { total: 1, connected: 0, disconnected: 0, notLinked: 1, capacityToday: 0, sentToday: 0, heldMessages: 0 }, items: [account] };
      }
      if (path === `/whatsapp/accounts/${account.id}/link` && options?.method === 'POST') {
        return { account: { ...account, status: 'LINKING' }, qrSvg: null, pairingCode: 'ABCD1234', lastError: null, runningHere: true };
      }
      throw new Error(`Unexpected API request: ${path}`);
    });
    await act(async () => root.render(<WhatsappAccountsPage isArabic />));
    await flush();

    await act(async () => button('ربط برمز').click());
    expect(mocks.apiRequest.mock.calls.some(([path]) => String(path).endsWith('/link'))).toBe(false);
    const input = document.querySelector('[data-testid="whatsapp-link-panel"] input') as HTMLInputElement;
    await act(async () => setValue(input, '0912 345 678'));
    await act(async () => button('اطلب رمز الربط').click());
    await flush();

    const post = mocks.apiRequest.mock.calls.find(([path]) => String(path).endsWith('/link'));
    expect(post?.[1]).toEqual({ method: 'POST', body: { method: 'PAIRING_CODE', phoneNumber: '0912 345 678' } });
    expect(document.querySelector('[data-testid="whatsapp-pairing-code"]')?.textContent).toBe('ABCD1234');
  });

  it('assigns a number to a branch and adds a new number with its branch (WA-008)', async () => {
    const north = { id: '33333333-3333-4333-8333-333333333333', name: 'الشمال' };
    let branchId: string | null = null;
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
      if (path === '/whatsapp/accounts' && options?.method === 'POST') return { ...account, id: 'new', ...options.body };
      if (path === '/whatsapp/accounts') {
        return {
          linkingAvailable: true, linkingUnavailableReason: null,
          summary: { total: 1, connected: 0, disconnected: 0, notLinked: 1, capacityToday: 0, sentToday: 0, heldMessages: 0 },
          items: [{ ...account, branchId }],
        };
      }
      if (path === `/whatsapp/accounts/${account.id}` && options?.method === 'PATCH') {
        branchId = (options.body?.branchId as string | null) ?? null;
        return { ...account, branchId };
      }
      throw new Error(`Unexpected API request: ${path}`);
    });
    await act(async () => root.render(<WhatsappAccountsPage branches={[north]} isArabic />));
    await flush();

    const select = document.querySelector('[data-testid="whatsapp-account-branch"]') as HTMLSelectElement;
    expect(select.value).toBe('');
    expect(document.body.textContent).toContain('رقم الفرع يرسل رسائل أعضاء فرعه');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, north.id);
    await act(async () => { select.dispatchEvent(new Event('change', { bubbles: true })); });
    await flush();
    const patch = mocks.apiRequest.mock.calls.find(([, options]) => (options as { method?: string } | undefined)?.method === 'PATCH');
    expect(patch?.[1]).toEqual({ method: 'PATCH', body: { branchId: north.id } });
    expect((document.querySelector('[data-testid="whatsapp-account-branch"]') as HTMLSelectElement).value).toBe(north.id);

    const label = document.querySelector('input[maxlength="60"]') as HTMLInputElement;
    await act(async () => setValue(label, 'رقم الشمال'));
    const newBranch = document.querySelector('[data-testid="whatsapp-new-account-branch"]') as HTMLSelectElement;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(newBranch, north.id);
    await act(async () => { newBranch.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => { document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await flush();
    const post = mocks.apiRequest.mock.calls.find(([path, options]) => path === '/whatsapp/accounts' && (options as { method?: string } | undefined)?.method === 'POST');
    expect(post?.[1]).toEqual({ method: 'POST', body: { label: 'رقم الشمال', dailyLimit: 30, isAutoSend: false, branchId: north.id } });
  });
});
