// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmHost, askConfirm, askText } from './ConfirmDialog';
import { DataTable, type DataTableColumn } from './DataTable';
import { EmptyState } from './Primitives';
import { SettingToggleRow } from './SettingToggleRow';
import { StatusBadge, statusTone } from './StatusBadge';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Member = { id: string; name: string; days: number | null };

const columns: DataTableColumn<Member>[] = [
  { key: 'name', header: 'الاسم', cell: (m) => m.name, sortValue: (m) => m.name },
  { key: 'days', header: 'الأيام', cell: (m) => String(m.days ?? '—'), sortValue: (m) => m.days },
  { key: 'secret', header: 'مخفي', cell: () => 'x', hidden: true },
];

describe('UI-KIT-01 shared components', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  const cellText = (column: number) => Array.from(container.querySelectorAll('tbody tr')).map((row) => row.children[column]?.textContent);
  const header = (name: string) => Array.from(container.querySelectorAll('th button')).find((b) => b.textContent?.includes(name)) as HTMLButtonElement;

  it('gives every common status the same fixed tone', () => {
    expect(statusTone('ACTIVE')).toBe('success');
    expect(statusTone('expired')).toBe('danger');
    expect(statusTone('FROZEN')).toBe('info');
    expect(statusTone('PENDING')).toBe('warning');
    expect(statusTone('ON_LEAVE')).toBe('info');
    expect(statusTone('SOMETHING_NEW')).toBe('neutral');
    act(() => root.render(<StatusBadge tone={statusTone('EXPIRED')}>منتهي</StatusBadge>));
    // One badge for the whole app: the tone helper feeds the shared UI-DS-02 badge.
    expect(container.textContent).toBe('منتهي');
    expect(container.querySelector('span')?.className).toContain('text-danger');
  });

  it('asks in the app window and answers with the button pressed', async () => {
    act(() => root.render(<ConfirmHost isArabic />));
    let answer: boolean | undefined;
    await act(async () => { void askConfirm('حذف الباقة؟', 'danger').then((ok) => { answer = ok; }); });
    const dialog = container.querySelector('[role="alertdialog"]');
    expect(dialog?.textContent).toContain('حذف الباقة؟');
    // A dangerous step starts with Cancel focused, so Enter never removes anything by accident.
    expect(document.activeElement?.textContent).toBe('إلغاء');
    const confirm = Array.from(dialog!.querySelectorAll('button')).find((b) => b.textContent === 'تأكيد')!;
    expect(confirm.className).toContain('bg-danger');
    await act(async () => confirm.click());
    expect(answer).toBe(true);
    expect(container.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('treats Escape as no', async () => {
    act(() => root.render(<ConfirmHost isArabic={false} />));
    let answer: boolean | undefined;
    await act(async () => { void askConfirm({ message: 'Archive?', confirmLabel: 'Archive' }).then((ok) => { answer = ok; }); });
    expect(container.textContent).toContain('Archive?');
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(answer).toBe(false);
  });

  it('says the question in the title and names the step on the button', async () => {
    act(() => root.render(<ConfirmHost isArabic />));
    let answer: boolean | undefined;
    await act(async () => {
      void askConfirm({ title: 'أرشفة هذه الباقة؟', message: 'لن تظهر للبيع.', tone: 'danger', confirmLabel: 'أرشفة' }).then((ok) => { answer = ok; });
    });
    const dialog = container.querySelector('[role="alertdialog"]')!;
    expect(dialog.querySelector('h2')?.textContent).toBe('أرشفة هذه الباقة؟');
    expect(document.getElementById(dialog.getAttribute('aria-describedby') ?? '')?.textContent).toBe('لن تظهر للبيع.');
    expect(Array.from(dialog.querySelectorAll('button')).map((b) => b.textContent)).toEqual(['إلغاء', 'أرشفة']);
    await act(async () => dialog.querySelector<HTMLButtonElement>('[data-confirm-role="confirm"]')!.click());
    expect(answer).toBe(true);
  });

  it('shows a message without a title once, as the title', async () => {
    act(() => root.render(<ConfirmHost isArabic />));
    await act(async () => { void askConfirm('حذف الباقة؟', 'danger'); });
    const dialog = container.querySelector('[role="alertdialog"]')!;
    expect(dialog.textContent?.split('حذف الباقة؟')).toHaveLength(2);
    expect(dialog.hasAttribute('aria-describedby')).toBe(false);
  });

  it('asks for a line of text, waits for a required one, and gives null on cancel', async () => {
    act(() => root.render(<ConfirmHost isArabic />));
    let answer: string | null | undefined;
    const ask = async (required: boolean, initial?: string) => {
      answer = undefined;
      await act(async () => {
        void askText({ title: 'نسخ الدور', label: 'اسم النسخة', initial, required, confirmLabel: 'إنشاء النسخة' }).then((text) => { answer = text; });
      });
    };
    const button = (role: string) => container.querySelector<HTMLButtonElement>(`[data-confirm-role="${role}"]`)!;

    await ask(true, 'استقبال 2');
    const field = container.querySelector<HTMLInputElement>('[data-confirm-role="field"]')!;
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe('استقبال 2');
    await act(async () => { field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(answer).toBe('استقبال 2');

    await ask(true);
    expect(button('confirm').disabled).toBe(true);
    await act(async () => button('cancel').click());
    expect(answer).toBeNull();

    await ask(false);
    await act(async () => button('confirm').click());
    expect(answer).toBe('');
  });

  it('falls back to the browser box when no window host is mounted', async () => {
    const spy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await expect(askConfirm('Sure?')).resolves.toBe(true);
    expect(spy).toHaveBeenCalledWith('Sure?');
  });

  it('switches a setting and offers required or optional only while it is on', () => {
    const onChange = vi.fn();
    const onRequirement = vi.fn();
    act(() => root.render(<SettingToggleRow checked={false} label="رقم الهوية" onChange={onChange} onRequirementChange={onRequirement} requirement="optional" />));
    const toggle = container.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(container.querySelector('input[type="radio"]')).toBeNull();
    act(() => toggle.click());
    expect(onChange).toHaveBeenCalledWith(true);

    act(() => root.render(<SettingToggleRow checked label="رقم الهوية" onChange={onChange} onRequirementChange={onRequirement} requirement="optional" />));
    const required = Array.from(container.querySelectorAll('label')).find((l) => l.textContent === 'إلزامي')!.querySelector('input')!;
    act(() => required.click());
    expect(onRequirement).toHaveBeenCalledWith('required');
  });

  it('sorts by a column, keeps empty values last and hides hidden columns', () => {
    const rows: Member[] = [
      { id: '1', name: 'سارة', days: 10 },
      { id: '2', name: 'أحمد', days: null },
      { id: '3', name: 'باسم', days: 2 },
    ];
    act(() => root.render(<DataTable columns={columns} label="الأعضاء" rowKey={(m) => m.id} rows={rows} />));
    expect(container.textContent).not.toContain('مخفي');
    expect(container.querySelector('table')?.getAttribute('aria-label')).toBe('الأعضاء');

    act(() => header('الأيام').click());
    expect(cellText(1)).toEqual(['2', '10', '—']);
    expect(header('الأيام').closest('th')?.getAttribute('aria-sort')).toBe('ascending');
    act(() => header('الأيام').click());
    expect(cellText(1)).toEqual(['10', '2', '—']);
    act(() => header('الأيام').click());
    expect(cellText(0)).toEqual(['سارة', 'أحمد', 'باسم']);
  });

  it('splits a long list into pages and shows the empty message', () => {
    const rows: Member[] = Array.from({ length: 5 }, (_, i) => ({ id: String(i), name: `عضو ${i + 1}`, days: i }));
    act(() => root.render(<DataTable columns={columns} label="الأعضاء" pageSize={2} rowKey={(m) => m.id} rows={rows} />));
    expect(cellText(0)).toEqual(['عضو 1', 'عضو 2']);
    expect(container.textContent).toContain('صفحة 1 من 3');
    const next = Array.from(container.querySelectorAll('nav button')).find((b) => b.textContent?.includes('التالي')) as HTMLButtonElement;
    act(() => next.click());
    expect(cellText(0)).toEqual(['عضو 3', 'عضو 4']);

    act(() => root.render(<DataTable columns={columns} empty="لا يوجد أعضاء" label="الأعضاء" rowKey={(m) => m.id} rows={[]} />));
    expect(container.textContent).toContain('لا يوجد أعضاء');

    // A screen that brings its own empty state gets that one, not a second one drawn around it.
    act(() => root.render(<DataTable columns={columns} empty={<EmptyState title="لا شيء هنا" />} label="الأعضاء" rowKey={(m) => m.id} rows={[]} />));
    const alone = container.innerHTML;
    act(() => root.render(<EmptyState title="لا شيء هنا" />));
    expect(container.innerHTML).toBe(alone);
  });

  it('hands server paging back to the screen', () => {
    const onPage = vi.fn();
    act(() => root.render(<DataTable columns={columns} label="الأعضاء" pagination={{ page: 2, pages: 4, total: 80, onPage }} rowKey={(m) => m.id} rows={[{ id: '1', name: 'سارة', days: 1 }]} />));
    expect(container.textContent).toContain('صفحة 2 من 4 · 80 سجل');
    const previous = Array.from(container.querySelectorAll('nav button')).find((b) => b.textContent?.includes('السابق')) as HTMLButtonElement;
    act(() => previous.click());
    expect(onPage).toHaveBeenCalledWith(1);
  });
});
