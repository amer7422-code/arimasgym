// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import QuickAddMenu from './QuickAddMenu';

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

describe('dashboard quick add', () => {
  it('opens from the + button, adds a member, and shows expense and invite as coming soon', async () => {
    const onAddMember = vi.fn();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root?.render(<QuickAddMenu canAddMember isArabic onAddMember={onAddMember} />));
    const view = container;

    expect(view.querySelector('[role="menu"]')).toBeNull();
    await act(async () => { (view.querySelector('button[aria-label="إضافة سريعة"]') as HTMLButtonElement).click(); });
    const items = Array.from(view.querySelectorAll('[role="menuitem"]')) as HTMLButtonElement[];
    expect(items.map((i) => i.textContent)).toEqual([
      'إضافة عضوتسجيل عضو جديد مع الصورة والاشتراك والدفع', 'إضافة منصرفقريباً', 'دعوة صديققريباً',
    ]);
    expect(items.map((i) => i.disabled)).toEqual([false, true, true]);

    await act(async () => { items[0]?.click(); });
    expect(onAddMember).toHaveBeenCalledTimes(1);
    expect(view.querySelector('[role="menu"]')).toBeNull();
  });
});
