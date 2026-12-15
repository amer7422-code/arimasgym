// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));

import WhatsappMessagesPage from './WhatsappMessagesPage';

const counts = { QUEUED: 0, HELD: 1, SENDING: 0, SENT: 0, FAILED: 0, CANCELLED: 0 };

const held = {
  id: '33333333-3333-4333-8333-333333333333',
  accountId: null,
  accountLabel: null,
  toPhone: '+249912345678',
  consentKind: 'SERVICE',
  source: 'MANUAL',
  templateId: null,
  body: 'اشتراكك ينتهي غداً',
  status: 'HELD',
  reason: 'NO_AUTO_SEND_ACCOUNT',
  attempts: 0,
  notBefore: '2026-12-15T12:00:00.000Z',
  sentAt: null,
  createdAt: '2026-12-15T12:00:00.000Z',
};

const template = {
  id: '44444444-4444-4444-8444-444444444444',
  name: 'تذكير التجديد',
  category: 'RENEWAL_REMINDER',
  body: 'مرحباً {member_name}',
};

function setValue(element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement;

describe('WhatsApp send queue page (WA-003)', () => {
  let root: Root;

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById('root')!);
    mocks.apiRequest.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  it('lists held messages with the reason and releases them', async () => {
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === '/whatsapp/messages') return { counts, items: [held] };
      if (path === '/whatsapp/templates') return { items: [], total: 0 };
      if (path === '/whatsapp/messages/release' && options?.method === 'POST') return { queued: 0, stillHeld: 1 };
      throw new Error(`Unexpected API request: ${path}`);
    });
    await act(async () => root.render(<WhatsappMessagesPage isArabic />));
    await flush();

    expect(document.querySelectorAll('[data-testid="whatsapp-message"]')).toHaveLength(1);
    expect(document.body.textContent).toContain('لا يوجد رقم للإرسال التلقائي');

    await act(async () => button('إعادة إرسال المعلقة').click());
    await flush();

    expect(document.querySelector('[data-testid="whatsapp-notice"]')?.textContent).toContain('بقيت 1 معلقة');
  });

  it('fills the text from a template and queues the message', async () => {
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
      if (path === '/whatsapp/messages' && options?.method === 'POST') {
        return { ...held, status: 'QUEUED', reason: null, body: options.body?.text, templateId: template.id };
      }
      if (path === '/whatsapp/messages') return { counts: { ...counts, HELD: 0 }, items: [] };
      if (path === '/whatsapp/templates') return { items: [template], total: 1 };
      throw new Error(`Unexpected API request: ${path}`);
    });
    await act(async () => root.render(<WhatsappMessagesPage isArabic />));
    await flush();

    const compose = document.querySelector('[data-testid="whatsapp-compose"]')!;
    const phone = compose.querySelector('input') as HTMLInputElement;
    const [, templateSelect] = [...compose.querySelectorAll('select')] as HTMLSelectElement[];
    await act(async () => setValue(phone, '0912345678'));
    await act(async () => setValue(templateSelect!, template.id));
    const textarea = compose.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea.value).toBe('مرحباً {member_name}');
    expect(document.body.textContent).toContain('استبدل المتغيرات');

    await act(async () => setValue(textarea, 'مرحباً أحمد'));
    await act(async () => { (compose as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await flush();

    const post = mocks.apiRequest.mock.calls.find(([path, options]) => path === '/whatsapp/messages' && (options as { method?: string } | undefined)?.method === 'POST');
    expect(post?.[1]).toEqual({ method: 'POST', body: { to: '0912345678', kind: 'SERVICE', text: 'مرحباً أحمد', templateId: template.id } });
    expect(document.querySelector('[data-testid="whatsapp-notice"]')?.textContent).toContain('أُضيفت الرسالة إلى الطابور');
  });
});
