// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));

import WhatsappSettingsPage from './WhatsappSettingsPage';
import WhatsappTemplatesPage from './WhatsappTemplatesPage';

const placeholders = [
  { key: 'name', labelAr: 'الاسم', labelEn: 'Name', sample: 'أحمد', categories: ['WELCOME', 'GENERAL', 'RENEWAL_REMINDER'] },
  { key: 'gym_name', labelAr: 'النادي', labelEn: 'Gym', sample: 'ARIMAS GYM', categories: ['WELCOME', 'GENERAL', 'RENEWAL_REMINDER'] },
  { key: 'end_date', labelAr: 'النهاية', labelEn: 'End date', sample: '2027-01-14', categories: ['GENERAL', 'RENEWAL_REMINDER'] },
];

const template = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'رسالة ترحيبية',
  category: 'WELCOME',
  body: 'مرحباً {name} في {gym_name}',
  defaultKey: 'welcome',
  providerTemplateName: null,
  language: 'ar',
  mediaType: 'NONE',
  headerVariables: [],
  bodyVariables: [],
  characterCount: 24,
  archivedAt: null,
  createdAt: '2026-12-15T12:00:00.000Z',
  updatedAt: '2026-12-15T12:00:00.000Z',
};

function setValue(element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

describe('WhatsApp pages (WA-001)', () => {
  let root: Root;

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById('root')!);
    mocks.apiRequest.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  it('lists templates and previews a new one with sample values, warning on a provider mismatch', async () => {
    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (path.startsWith('/whatsapp/templates/placeholders')) return placeholders;
      if (path.startsWith('/whatsapp/templates')) return { items: [template], total: 1 };
      throw new Error(`Unexpected API request: ${path}`);
    });
    await act(async () => root.render(<WhatsappTemplatesPage isArabic />));
    await flush();

    expect(document.body.textContent).toContain('رسالة ترحيبية');
    expect(document.body.textContent).toContain('افتراضي');

    const newButton = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('قالب جديد'))!;
    await act(async () => newButton.click());

    const select = document.querySelector('select') as HTMLSelectElement;
    await act(async () => setValue(select, 'RENEWAL_REMINDER'));
    const body = document.querySelector('textarea') as HTMLTextAreaElement;
    await act(async () => setValue(body, 'مرحباً {name}، ينتهي اشتراكك {end_date}'));

    expect(document.querySelector('[data-testid="whatsapp-preview"]')?.textContent).toBe('مرحباً أحمد، ينتهي اشتراكك 2027-01-14');

    const providerName = document.querySelector('input[placeholder="membership_welcome"]') as HTMLInputElement;
    await act(async () => setValue(providerName, 'membership_renewal'));
    const bodyVars = document.querySelector('input[placeholder="name, package, end_date"]') as HTMLInputElement;
    await act(async () => setValue(bodyVars, 'name'));
    expect(document.body.textContent).toContain('لا تطابق المتغيرات المكتوبة في الرسالة');
    const save = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('حفظ القالب')) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
  });

  it('shows the token status without any field for it, and saves only identifiers', async () => {
    const settings = {
      provider: 'META_CLOUD_API', defaultCountryCode: '249', phoneNumberId: null, businessAccountId: null, displayPhoneNumber: null,
      timezone: 'Africa/Khartoum', quietStartHour: 22, quietEndHour: 8, minGapSeconds: 20, maxGapSeconds: 60,
      accessTokenConfigured: false, status: 'NOT_CONFIGURED', sendingAvailable: false, updatedAt: null,
    };
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
      if (path === '/whatsapp/settings' && options?.method === 'PUT') return { ...settings, ...options.body, updatedAt: '2026-12-15T12:00:00.000Z' };
      if (path === '/whatsapp/settings') return settings;
      throw new Error(`Unexpected API request: ${path}`);
    });
    await act(async () => root.render(<WhatsappSettingsPage isArabic />));
    await flush();

    expect(document.querySelector('[data-testid="whatsapp-status"]')?.textContent).toContain('غير مكتمل');
    expect(document.body.textContent).toContain('WHATSAPP_CLOUD_ACCESS_TOKEN');
    expect(document.querySelector('input[type="password"]')).toBeNull();

    const inputs = [...document.querySelectorAll('input')] as HTMLInputElement[];
    await act(async () => setValue(inputs[0]!, '106540352242922'));
    const form = document.querySelector('form')!;
    await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await flush();

    const put = mocks.apiRequest.mock.calls.find(([, options]) => (options as { method?: string } | undefined)?.method === 'PUT');
    expect(put?.[1]).toEqual({
      method: 'PUT',
      body: {
        defaultCountryCode: '249', phoneNumberId: '106540352242922', businessAccountId: null, displayPhoneNumber: null,
        timezone: 'Africa/Khartoum', quietStartHour: 22, quietEndHour: 8, minGapSeconds: 20, maxGapSeconds: 60,
        expiryReminderDays: 3, winBackDays: 7, inactiveDays: 14, automationHour: 10,
      },
    });
    expect(document.body.textContent).toContain('تم حفظ الإعدادات.');
  });
});
