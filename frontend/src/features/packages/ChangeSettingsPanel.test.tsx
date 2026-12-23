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

import ChangeSettingsPanel, { pickChangeSettings, visiblePackages, type ChangeSettings } from './ChangeSettingsPanel';
import type { Package } from './packagesApi';

// SUB-CHANGE-01: the release defaults, upgrades and downgrades off.
const defaults: ChangeSettings = {
  changeUpgradeEnabled: false, changeDowngradeEnabled: false, changeCreditMode: 'PAID', changeTransferredCredit: 'TRANSFER_FEE',
  changeStartMode: 'TODAY_FULL', changeFee: '0.00', changeDowngradeExcess: 'FORFEIT', changeMaxCount: 0, changeLockEdit: false,
  changeWindowEnabled: false, changeUpgradeDays: 7, changeDowngradeDays: 7, changeStageTypeIds: [], changeReasonMode: 'OPTIONAL',
  changeReasons: ['رغبة العضو', 'أخرى'], changeCommission: 'ORIGINAL_SELLER', changeHistoryEnabled: false, changeHistoryThreshold: 0,
};

const pkg = (id: string, name: string, durationDays: number, extra: Partial<Package> = {}) => ({
  id, name, durationDays, typeName: 'شهري', archivedAt: null, changeUpgradeDays: null, changeDowngradeDays: null, ...extra,
}) as unknown as Package;

const packages = [pkg('p-1', 'باقة شهر', 30), pkg('p-2', 'باقة ثلاثة أشهر', 90), pkg('p-3', 'باقة قديمة', 30, { archivedAt: '2026-01-01' } as Partial<Package>)];

let stored: ChangeSettings & { freezeDefaultMaxDays: number };
let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  stored = { ...defaults, freezeDefaultMaxDays: 30 };
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: Record<string, unknown> }) => {
    if (path === '/subscription-settings' && !init) return stored;
    if (path === '/subscription-settings' && init?.method === 'PUT') return { ...stored, ...init.body };
    if (path === '/plan-types') return [{ id: 't-1', name: 'شهري', isActive: true }];
    if (path === '/plans?includeInactive=true') return packages;
    if (path === '/subscription-settings/plan-change-days' && init?.method === 'PUT') return { updated: (init.body?.planIds as string[]).length };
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
  await act(async () => root?.render(<ChangeSettingsPanel isArabic />));
  return container;
}

const button = (view: HTMLElement, label: string) => Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes(label)) as HTMLButtonElement;

describe('Subscription settings → Upgrade and change between packages', () => {
  it('starts with upgrades and downgrades off, and saves only the change fields', async () => {
    const view = await render();
    expect(view.textContent).toContain('الترقية والتغيير بين الباقات');
    const switches = () => Array.from(view.querySelectorAll('input[role="switch"]')) as HTMLInputElement[];
    expect(switches()[0]?.checked).toBe(false);
    expect(switches()[1]?.checked).toBe(false);
    await act(async () => { switches()[0]?.click(); });
    await act(async () => { button(view, 'حفظ').click(); });

    const put = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/subscription-settings' && init?.method === 'PUT');
    expect(put?.[1].body).toEqual({ ...defaults, changeUpgradeEnabled: true });
    expect(put?.[1].body).not.toHaveProperty('freezeDefaultMaxDays');
    expect(view.textContent).toContain('تم الحفظ.');
  });

  it('gives the selected packages their own days at once', async () => {
    stored = { ...stored, changeWindowEnabled: true };
    const view = await render();
    expect(view.textContent).toContain('باقة شهر');
    expect(view.textContent).not.toContain('باقة قديمة');
    await act(async () => { setValue(view.querySelector('input[name="changeSearch"]') as HTMLInputElement, 'ثلاثة'); });
    await act(async () => { button(view, 'تحديد الباقات الظاهرة').click(); });
    await act(async () => { setValue(view.querySelector('input[name="ownUpgradeDays"]') as HTMLInputElement, '14'); });
    await act(async () => { button(view, 'تطبيق على المحدد').click(); });

    const put = mocks.apiRequest.mock.calls.find(([path]) => path === '/subscription-settings/plan-change-days');
    expect(put?.[1].body).toEqual({ planIds: ['p-2'], upgradeDays: 14, downgradeDays: 7 });
  });

  it('keeps only the change fields, and filters packages by length and name', () => {
    expect(Object.keys(pickChangeSettings({ ...defaults, freezeDefaultMaxDays: 30 } as ChangeSettings))).toHaveLength(18);
    expect(visiblePackages(packages, '30', '').map((p) => p.id)).toEqual(['p-1']);
    expect(visiblePackages(packages, 'all', 'شهري').map((p) => p.id)).toEqual(['p-1', 'p-2']);
  });
});
