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

import PlanPolicySettingsPanel, { pickPlanPolicySettings, type PlanPolicySettings } from './PlanPolicySettingsPanel';

// SUB-PLANS-01: the release defaults, which keep today's behaviour.
const defaults: PlanPolicySettings = { planTypesFirst: true, overlapByType: false, visitDaysEnabled: true, assignPlanTemplates: false, memberAppFitnessPlans: false };

let stored: PlanPolicySettings & { freezeDefaultMaxDays: number };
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

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<PlanPolicySettingsPanel isArabic />));
  return container;
}

const button = (view: HTMLElement, label: string) => Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes(label)) as HTMLButtonElement;

describe('Subscription settings → Package policy', () => {
  it('keeps the types first and no overlap, gives templates only once switched on, and saves only its own fields', async () => {
    const view = await render();
    expect(view.textContent).toContain('سياسة الباقات');
    const switches = () => Array.from(view.querySelectorAll('input[role="switch"]')) as HTMLInputElement[];
    expect(switches().map((s) => s.checked)).toEqual([true, false, false, true, false]);
    expect(view.textContent).not.toContain('لم تُبنَ بعد');

    await act(async () => { switches()[0]?.click(); });
    await act(async () => { switches()[1]?.click(); });
    await act(async () => { switches()[2]?.click(); });
    await act(async () => { button(view, 'حفظ').click(); });

    const put = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/subscription-settings' && init?.method === 'PUT');
    expect(put?.[1].body).toEqual({ planTypesFirst: false, overlapByType: true, visitDaysEnabled: true, assignPlanTemplates: true, memberAppFitnessPlans: false });
    expect(view.textContent).toContain('حُفظت سياسة الباقات.');
    expect(Object.keys(pickPlanPolicySettings({ ...defaults, freezeDefaultMaxDays: 30 } as PlanPolicySettings))).toHaveLength(5);
  });
});
