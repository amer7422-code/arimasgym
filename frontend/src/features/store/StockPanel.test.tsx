// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));

import StockPanel from './StockPanel';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;

async function render(node: React.ReactNode) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root?.render(node); });
  await act(async () => { await Promise.resolve(); });
  return container;
}

function setValue(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')?.set;
  setter?.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

const button = (view: HTMLElement, text: string) =>
  Array.from(view.querySelectorAll('button')).find((candidate) => candidate.textContent?.trim() === text);

beforeEach(() => {
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string) => {
    if (path.includes('/movements')) {
      return { items: [{ id: 'm1', reason: 'OPENING', delta: '10', balanceAfter: '10', note: null, actor: { id: 'a', name: 'أحمد' }, createdAt: '2026-12-14T08:00:00.000Z' }], total: 1, page: 1, pageSize: 20 };
    }
    return { quantity: '8', lowStockThreshold: '3', status: 'IN_STOCK' };
  });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
});

describe('stock panel', () => {
  it('offers the opening balance only to staff who may adjust stock', async () => {
    const readOnly = await render(<StockPanel canAdjust={false} isArabic onChanged={() => undefined} productId="p1" stock={null} unitName="قطعة" />);
    expect(readOnly.textContent).toContain('لم يبدأ تتبّع المخزون لهذا المنتج.');
    expect(button(readOnly, 'بدء تتبّع المخزون')).toBeUndefined();
    act(() => root?.unmount());
    container?.remove();

    const onChanged = vi.fn();
    const view = await render(<StockPanel canAdjust isArabic onChanged={onChanged} productId="p1" stock={null} unitName="قطعة" />);
    const [quantity] = Array.from(view.querySelectorAll('input'));
    await act(async () => { setValue(quantity as HTMLInputElement, '10'); });
    await act(async () => { view.querySelector('form')?.requestSubmit(); });
    expect(mocks.apiRequest).toHaveBeenCalledWith('/inventory/products/p1/opening', { method: 'POST', body: { quantity: '10', lowStockThreshold: null } });
    expect(onChanged).toHaveBeenCalled();
  });

  it('shows the balance and history, and sends a removal as a negative change', async () => {
    const view = await render(<StockPanel canAdjust isArabic onChanged={() => undefined} productId="p1" stock={{ quantity: '10', lowStockThreshold: '3', status: 'IN_STOCK' }} unitName="قطعة" />);
    expect(view.textContent).toContain('متبقي 10');
    expect(view.textContent).toContain('رصيد افتتاحي');
    await act(async () => { button(view, 'خصم')?.click(); });
    const quantity = view.querySelector('input') as HTMLInputElement;
    await act(async () => { setValue(quantity, '2'); });
    await act(async () => { view.querySelector('form')?.requestSubmit(); });
    expect(mocks.apiRequest).toHaveBeenCalledWith('/inventory/products/p1/adjustments', { method: 'POST', body: { delta: '-2', reason: 'DAMAGED' } });
  });

  it('marks an empty product as out of stock', async () => {
    const view = await render(<StockPanel canAdjust={false} isArabic onChanged={() => undefined} productId="p1" stock={{ quantity: '0', lowStockThreshold: null, status: 'OUT' }} unitName="قطعة" />);
    expect(view.textContent).toContain('نفذت الكمية');
    expect(view.querySelectorAll('form')).toHaveLength(0);
  });
});
