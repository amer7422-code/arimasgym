// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn(), useAutoRefresh: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));
vi.mock('../../shared/liveSync/useAutoRefresh', () => ({ useAutoRefresh: mocks.useAutoRefresh }));

import FinancialPeriodsPage from './FinancialPeriodsPage';

const period = {
  id: 'period-1',
  branchId: 'branch-1',
  name: 'ديسمبر 2026',
  startsOn: '2026-12-01T00:00:00.000Z',
  endsOn: '2026-12-31T00:00:00.000Z',
  status: 'OPEN' as const,
  closeReason: null,
  isAutomated: false,
  createdAt: '2026-12-01T00:00:00.000Z',
  closedAt: null,
  reopenedAt: null,
};

function setValue(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

describe('FinancialPeriodsPage (ACC-01D)', () => {
  let root: Root;
  let currentSettings: { branchId: string; mode: 'MANUAL' | 'AUTO_DAILY' | 'DISABLED'; autoDailyEffectiveFrom: string | null; updatedAt: string | null };

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById('root')!);
    currentSettings = { branchId: 'branch-1', mode: 'MANUAL', autoDailyEffectiveFrom: null, updatedAt: null };
    mocks.apiRequest.mockReset();
    mocks.useAutoRefresh.mockReset();
    mocks.apiRequest.mockImplementation((path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
      if (path === '/finance/periods?branchId=branch-1') return Promise.resolve([period]);
      if (path === '/finance/periods/calendar-history/branch-1') return Promise.resolve([{ id: 'calendar-1', effectiveFrom: '2026-12-01', effectiveTo: null, timezone: 'Africa/Cairo', source: 'AUTO_DAILY_ACTIVATION', reason: 'Initial verified calendar', evidenceReference: null, recordedAt: '2026-12-01T10:00:00.000Z', weeklyHours: [{ weekday: 0 }], closures: [] }]);
      if (path === '/finance/periods/calendar-history/branch-1/reconciliation/preview') return Promise.resolve({ startsOn: '2026-11-01', endsOn: '2026-11-30', effectiveToExclusive: '2026-12-01', affectedMonths: ['2026-11'], overlappingRevisionCount: 0, canConfirm: true, overlappingRevisions: [] });
      if (path === '/finance/periods/calendar-history/branch-1/reconciliation/confirm') return Promise.resolve({ id: 'calendar-2' });
      if (path === '/finance/periods/settings/branch-1' && options?.method === 'PUT') {
        currentSettings = { ...currentSettings, mode: options.body?.mode as 'MANUAL' | 'AUTO_DAILY' | 'DISABLED', autoDailyEffectiveFrom: typeof options.body?.effectiveFrom === 'string' ? options.body.effectiveFrom : currentSettings.autoDailyEffectiveFrom };
        return Promise.resolve(currentSettings);
      }
      if (path === '/finance/periods/settings/branch-1') return Promise.resolve(currentSettings);
      if (path.startsWith('/finance/periods/month-end/branch-1/completeness?')) return Promise.resolve({ branchId: 'branch-1', year: 2026, month: 12, eligible: false, alreadyFinalized: false, expectedOperatingDateCount: 22, missingExpectedDates: ['2026-12-02'], nonClosedPeriodIds: ['period-1'], pendingJournalDrafts: 1, reasons: ['MISSING_OR_AMBIGUOUS_AUTOMATED_DAILY_PERIOD', 'NON_CLOSED_FINANCIAL_PERIOD'] });
      return Promise.reject(new Error(`unexpected request: ${path}`));
    });
  });

  afterEach(() => {
    act(() => root.unmount());
  });


  it('shows actionable month-end blockers from the completeness inspection API', async () => {
    act(() => root.render(<FinancialPeriodsPage
      isArabic
      branchId="branch-1"
      branchName="فرع القاهرة"
      currency="EGP"
      canManageSettings
      canCreate
      canReview
      canClose
      canReopen
    />));
    await flush();
    const inspect = [...document.querySelectorAll('button')].find(button => button.textContent?.includes('فحص الشهر')) as HTMLButtonElement;
    await act(async () => { inspect.click(); });
    await flush();
    expect(document.body.textContent).toContain('لا يمكن الإقفال بعد.');
    expect(document.body.textContent).toContain('يوجد يوم تقويمي دون فترة يومية آلية مغلقة واحدة بالضبط.');
    expect(document.body.textContent).toContain('توجد فترات مالية مفتوحة أو قيد المراجعة.');
  });


  it('previews and explicitly confirms evidence-backed historical calendar reconciliation', async () => {
    act(() => root.render(<FinancialPeriodsPage
      isArabic={false}
      branchId="branch-1"
      branchName="Cairo"
      currency="EGP"
      canManageSettings
      canCreate
      canReview
      canClose
      canReopen
    />));
    await flush();
    const evidence = document.querySelector('[data-testid="reconciliation-evidence"]') as HTMLInputElement;
    const timezone = document.querySelector('[data-testid="reconciliation-timezone"]') as HTMLInputElement;
    const reason = document.querySelector('[data-testid="reconciliation-reason"]') as HTMLTextAreaElement;
    const hours = document.querySelector('[data-testid="reconciliation-weekly-hours"]') as HTMLTextAreaElement;
    const closures = document.querySelector('[data-testid="reconciliation-closures"]') as HTMLTextAreaElement;
    act(() => {
      setValue(evidence, 'archive:2026-11:signed');
      setValue(timezone, 'Africa/Cairo');
      for (const [element, value] of [[reason, 'Signed historical operating schedule'], [hours, '[]'], [closures, '[]']] as const) {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(element, value);
        element.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    const preview = [...document.querySelectorAll('button')].find(button => button.textContent?.includes('Preview impact')) as HTMLButtonElement;
    await act(async () => { preview.click(); });
    await flush();
    expect(document.body.textContent).toContain('No overlapping revisions; the evidence can be recorded after confirmation.');
    const confirmation = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
    await act(async () => { confirmation.click(); });
    const confirm = [...document.querySelectorAll('button')].find(button => button.textContent?.includes('Confirm evidence record')) as HTMLButtonElement;
    await act(async () => { confirm.click(); });
    await flush();
    expect(mocks.apiRequest).toHaveBeenCalledWith('/finance/periods/calendar-history/branch-1/reconciliation/confirm', expect.objectContaining({
      method: 'POST',
      body: expect.objectContaining({ confirmed: true, evidenceReference: 'archive:2026-11:signed' }),
    }));
    expect(document.body.textContent).toContain('Historical calendar evidence was recorded.');
  });

  it('loads the branch policy and period register, then saves the automatic daily mode', async () => {
    act(() => root.render(<FinancialPeriodsPage
      isArabic
      branchId="branch-1"
      branchName="فرع القاهرة"
      currency="EGP"
      canManageSettings
      canCreate
      canReview
      canClose
      canReopen
    />));
    await flush();

    expect(document.body.textContent).toContain('الفترات المالية');
    expect(document.body.textContent).toContain('ديسمبر 2026');
    expect(document.body.textContent).toContain('مفتوحة');
    expect(document.body.textContent).toContain('يدوي');
    expect(document.body.textContent).toContain('سجل تقويم التشغيل التاريخي');
    expect(document.body.textContent).toContain('Initial verified calendar');
    expect(document.body.textContent).toContain('Africa/Cairo');

    const select = document.querySelector('select') as HTMLSelectElement;
    act(() => setValue(select, 'AUTO_DAILY'));
    const activationDate = document.querySelector('[data-testid="auto-daily-effective-from"]') as HTMLInputElement;
    expect(activationDate).toBeTruthy();
    const effectiveFrom = activationDate.value;
    const save = [...document.querySelectorAll('button')].find((button) => button.textContent?.includes('حفظ الإعدادات')) as HTMLButtonElement;
    await act(async () => { save.click(); });
    await flush();

    expect(mocks.apiRequest).toHaveBeenCalledWith('/finance/periods/settings/branch-1', {
      method: 'PUT', body: { mode: 'AUTO_DAILY', effectiveFrom },
    });
    expect(document.body.textContent).toContain('تلقائي يومي');
    expect(document.body.textContent).toContain('بصرف النظر عن دوام الفرع أو إجازاته.');
    expect(document.body.textContent).toContain('تم حفظ إعدادات الفترات المالية.');
    expect(document.body.textContent).not.toContain('إنشاء فترة يدوية');
  });
});
