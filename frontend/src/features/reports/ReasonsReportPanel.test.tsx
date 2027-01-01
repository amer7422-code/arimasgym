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
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ branchId: 'branch-1' }) }));

import ReasonsReportPanel, { asReasonsReport, groupReasons, type ReasonRow } from './ReasonsReportPanel';

// SUB-REASONS-02: the reasons and fees report on the reports page.
const rows: ReasonRow[] = [
  { kind: 'FREEZE', reason: 'سفر', count: 2, currency: null, amount: null },
  { kind: 'DISCOUNT', reason: 'عرض الأعياد', count: 3, currency: 'SDG', amount: '4500.00' },
  { kind: 'DISCOUNT', reason: null, count: 1, currency: 'SDG', amount: '1000.00' },
];

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.apiRequest.mockReset();
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

async function show() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root!.render(<ReasonsReportPanel from="2026-12-01" isArabic to="2026-12-24" />); });
  await act(async () => { await Promise.resolve(); });
}

describe('ReasonsReportPanel', () => {
  it('groups the rows in the report order and leaves out empty kinds', () => {
    expect(groupReasons(rows).map((group) => group.kind)).toEqual(['DISCOUNT', 'FREEZE']);
    expect(groupReasons([])).toEqual([]);
  });

  it('treats an answer that is not the report as an empty one', () => {
    expect(asReasonsReport([])).toEqual({ reasons: [], fees: [] });
    expect(asReasonsReport({ total: { reasons: rows, fees: 'x' } })).toEqual({ reasons: rows, fees: [] });
  });

  it('shows reasons, amounts and fees for the branch and period', async () => {
    mocks.apiRequest.mockResolvedValue({
      from: '2026-12-01', to: '2026-12-24', branches: [],
      total: { reasons: rows, fees: [{ kind: 'CANCEL', currency: 'SDG', count: 2, amount: '600.00' }] },
    });
    await show();
    expect(mocks.apiRequest).toHaveBeenCalledWith('/reports/reasons?from=2026-12-01&to=2026-12-24&branchId=branch-1');
    const discount = container!.querySelector('[data-reasons-kind="DISCOUNT"]')!;
    expect(discount.textContent).toContain('الخصومات عند البيع');
    expect(discount.textContent).toContain('عرض الأعياد');
    expect(discount.textContent).toContain('4,500.00 SDG');
    expect(discount.textContent).toContain('بدون سبب');
    const freeze = container!.querySelector('[data-reasons-kind="FREEZE"]')!;
    expect(freeze.textContent).toContain('سفر');
    expect(freeze.querySelector('th:nth-child(3)')).toBeNull();
    expect(container!.querySelector('[data-reasons-fees]')!.textContent).toContain('رسوم الإلغاء (2)');
    expect(container!.querySelector('[data-reasons-kind="REFUND"]')).toBeNull();
  });

  it('says so when the period has nothing', async () => {
    mocks.apiRequest.mockResolvedValue({ from: '2026-12-01', to: '2026-12-24', branches: [], total: { reasons: [], fees: [] } });
    await show();
    expect(container!.textContent).toContain('لا توجد أسباب ولا رسوم في الفترة المحددة.');
  });
});
