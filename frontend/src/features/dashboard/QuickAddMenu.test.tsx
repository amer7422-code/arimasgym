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
  it('opens from the + button, adds a member, and keeps what the role may not do off', async () => {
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
      'إضافة عضوتسجيل عضو جديد مع الصورة والاشتراك والدفع', 'إضافة منصرفيتطلب صلاحية تسجيل المصروفات', 'دعوة صديقيتطلب صلاحية العملاء المحتملين',
    ]);
    expect(items.map((i) => i.disabled)).toEqual([false, true, true]);

    await act(async () => { items[0]?.click(); });
    expect(onAddMember).toHaveBeenCalledTimes(1);
    expect(view.querySelector('[role="menu"]')).toBeNull();
  });

  it('opens the invite form when the staff member may invite', async () => {
    const onInvite = vi.fn();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root?.render(<QuickAddMenu canAddMember={false} canInvite isArabic onAddMember={vi.fn()} onInvite={onInvite} />));
    const view = container;
    await act(async () => { (view.querySelector('button[aria-label="إضافة سريعة"]') as HTMLButtonElement).click(); });
    const items = Array.from(view.querySelectorAll('[role="menuitem"]')) as HTMLButtonElement[];
    expect(items.map((i) => i.disabled)).toEqual([true, true, false]);
    await act(async () => { items[2]?.click(); });
    expect(onInvite).toHaveBeenCalledTimes(1);
  });

  it('opens the new expense form for staff who may record expenses', async () => {
    const onAddExpense = vi.fn();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root?.render(<QuickAddMenu canAddExpense canAddMember={false} isArabic onAddExpense={onAddExpense} onAddMember={vi.fn()} />));
    const view = container;
    await act(async () => { (view.querySelector('button[aria-label="إضافة سريعة"]') as HTMLButtonElement).click(); });
    const items = Array.from(view.querySelectorAll('[role="menuitem"]')) as HTMLButtonElement[];
    expect(items.map((i) => i.disabled)).toEqual([true, false, true]);
    await act(async () => { items[1]?.click(); });
    expect(onAddExpense).toHaveBeenCalledTimes(1);
  });

  it('writes a task for whoever writes tasks, and says nothing of it to the rest', async () => {
    const onAddTask = vi.fn();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root?.render(<QuickAddMenu canAddMember={false} canAddTask isArabic onAddMember={vi.fn()} onAddTask={onAddTask} />));
    const view = container;
    await act(async () => { (view.querySelector('button[aria-label="إضافة سريعة"]') as HTMLButtonElement).click(); });
    const items = Array.from(view.querySelectorAll('[role="menuitem"]')) as HTMLButtonElement[];
    expect(items).toHaveLength(4);
    expect(items[3]?.textContent).toContain('مهمة جديدة');
    await act(async () => { items[3]?.click(); });
    expect(onAddTask).toHaveBeenCalledTimes(1);
  });
});
