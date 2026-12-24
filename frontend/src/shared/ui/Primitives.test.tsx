// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EmptyState, InlineAlert, LoadingState, PageHeader, Panel } from './Primitives';

describe('shared dashboard interface primitives', () => {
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
  });

  it('renders a consistent page heading with optional context and actions', () => {
    act(() => root.render(
      <PageHeader icon="members"
        eyebrow="CRM"
        title="الأعضاء"
        description="إدارة ملفات الأعضاء"
        actions={<button type="button">إضافة عضو</button>}
      />,
    ));

    expect(container.querySelector('h1')?.textContent).toBe('الأعضاء');
    expect(container.textContent).toContain('CRM');
    expect(container.textContent).toContain('إدارة ملفات الأعضاء');
    expect(container.querySelector('button')?.textContent).toBe('إضافة عضو');
  });

  it('exposes errors and loading states with accessible semantics', () => {
    act(() => root.render(
      <>
        <InlineAlert message="تعذر تحميل البيانات" action={<button type="button">إعادة المحاولة</button>} />
        <LoadingState label="جارٍ التحميل" />
      </>,
    ));

    expect(container.querySelector('[role="alert"]')?.textContent).toContain('تعذر تحميل البيانات');
    expect(container.querySelector('[role="status"]')?.textContent).toContain('جارٍ التحميل');
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(container.querySelector('button')?.textContent).toBe('إعادة المحاولة');
  });

  it('preserves the legacy children API for empty states', () => {
    act(() => root.render(<Panel><EmptyState>لا توجد سجلات</EmptyState></Panel>));

    expect(container.textContent).toContain('لا توجد سجلات');
    expect(container.querySelector('section section')?.className).toContain('bg-surface');
    expect(container.querySelector('section')?.className).toContain('bg-white');
  });

  it('supports a titled, descriptive empty state with a decorative icon and action', () => {
    act(() => root.render(
      <EmptyState
        title="لا توجد نتائج"
        description="جرّب تغيير كلمات البحث أو إزالة بعض الفلاتر."
        icon={<span>○</span>}
        action={<button type="button">مسح الفلاتر</button>}
      />,
    ));

    expect(container.querySelector('h2')?.textContent).toBe('لا توجد نتائج');
    expect(container.textContent).toContain('جرّب تغيير كلمات البحث');
    expect(container.querySelector('[aria-hidden="true"]')?.textContent).toBe('○');
    expect(container.querySelector('[aria-hidden="true"]')?.className).toContain('app-icon-tile');
    expect(container.querySelector('button')?.textContent).toBe('مسح الفلاتر');
  });
});
