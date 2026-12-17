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

import RegistrationSettingsPanel from './RegistrationSettingsPanel';

const stored = {
  subscriptionOptional: true, requireIdentity: false, requireGuardianForMinors: true, ptRequiresGymMembership: false, ptMinAge: 16,
  ptPlanTypeIds: [], sources: ['جوجل'], requirePhoto: false, requireGender: false, requireBirthDate: true, requireEmergencyContact: false,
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

describe('Settings → Customers and registration → Registration and identity', () => {
  it('shows the stored rules and saves only the registration fields', async () => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root?.render(<RegistrationSettingsPanel isArabic />));
    const view = container;

    const photo = view.querySelector('[role="radiogroup"][aria-label="صورة العميل"]') as HTMLElement;
    const birth = view.querySelector('[role="radiogroup"][aria-label="تاريخ الميلاد"]') as HTMLElement;
    expect(birth.querySelector('[aria-checked="true"]')?.textContent).toBe('إلزامي');
    expect(photo.querySelector('[aria-checked="true"]')?.textContent).toBe('اختياري');

    await act(async () => { (Array.from(photo.querySelectorAll('button')).find((b) => b.textContent === 'إلزامي') as HTMLButtonElement).click(); });
    await act(async () => { (Array.from(view.querySelectorAll('button')).find((b) => b.textContent === 'حفظ') as HTMLButtonElement).click(); });

    const put = mocks.apiRequest.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(put?.[1].body).toEqual({
      requirePhoto: true, requireIdentity: false, requireGender: false, requireBirthDate: true, requireEmergencyContact: false, requireGuardianForMinors: true,
      memberPhotoSelfService: false,
    });
    expect(view.textContent).toContain('تم الحفظ.');
  });
});
