import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Drawer from './Drawer';
import { FilterBar, SearchField } from './SearchField';
import { TabPanel, Tabs } from './Tabs';
import { notify, ToastHost } from './Toast';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const key = (target: Element, k: string) => act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });

function TabsHarness({ rtl = false }: { rtl?: boolean }) {
  const [tab, setTab] = useState<'a' | 'b' | 'c'>('a');
  return (
    <div dir={rtl ? 'rtl' : 'ltr'} style={{ direction: rtl ? 'rtl' : 'ltr' }}>
      <Tabs idBase="t" items={[{ id: 'a', label: 'A' }, { id: 'b', label: 'B', count: 4 }, { id: 'c', label: 'C' }, { id: 'x' as 'a', label: 'X', hidden: true }]} label="Views" onChange={setTab} value={tab} />
      <TabPanel idBase="t" value={tab}>panel {tab}</TabPanel>
    </div>
  );
}

describe('Tabs', () => {
  it('links tabs to the panel, hides hidden tabs and keeps one tab stop', () => {
    act(() => root.render(<TabsHarness />));
    const tabs = host.querySelectorAll('[role="tab"]');
    expect(tabs).toHaveLength(3);
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true');
    expect(tabs[0]!.getAttribute('tabindex')).toBe('0');
    expect(tabs[1]!.getAttribute('tabindex')).toBe('-1');
    expect(tabs[1]!.textContent).toContain('4');
    const panel = host.querySelector('[role="tabpanel"]')!;
    expect(panel.getAttribute('aria-labelledby')).toBe('t-tab-a');
    expect(tabs[0]!.getAttribute('aria-controls')).toBe(panel.id);
  });

  it('moves with arrow keys, wraps, and supports Home and End', () => {
    act(() => root.render(<TabsHarness />));
    const list = host.querySelector('[role="tablist"]')!;
    key(list, 'ArrowRight');
    expect(host.querySelector('[role="tabpanel"]')!.textContent).toBe('panel b');
    expect(document.activeElement?.id).toBe('t-tab-b');
    key(list, 'End');
    expect(host.querySelector('[role="tabpanel"]')!.textContent).toBe('panel c');
    key(list, 'ArrowRight');
    expect(host.querySelector('[role="tabpanel"]')!.textContent).toBe('panel a');
    key(list, 'Home');
    expect(host.querySelector('[role="tabpanel"]')!.textContent).toBe('panel a');
  });

  it('mirrors the arrow keys in Arabic', () => {
    act(() => root.render(<TabsHarness rtl />));
    const list = host.querySelector('[role="tablist"]')!;
    key(list, 'ArrowLeft');
    expect(host.querySelector('[role="tabpanel"]')!.textContent).toBe('panel b');
  });
});

describe('SearchField and FilterBar', () => {
  function SearchHarness() {
    const [value, setValue] = useState('');
    const [status, setStatus] = useState('all');
    const active = (value ? 1 : 0) + (status !== 'all' ? 1 : 0);
    return (
      <FilterBar activeCount={active} label="Search and filters" onReset={() => { setValue(''); setStatus('all'); }} resetLabel="Clear filters">
        <SearchField clearLabel="Clear search" label="Search members" onChange={setValue} value={value} />
        <select aria-label="Status" onChange={(e) => setStatus(e.target.value)} value={status}><option value="all">All</option><option value="on">On</option></select>
      </FilterBar>
    );
  }

  const type = (input: HTMLInputElement, text: string) => act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

  it('labels the box, shows clear only when typed, and clears with the button or Escape', () => {
    act(() => root.render(<SearchHarness />));
    const input = host.querySelector('input[type="search"]') as HTMLInputElement;
    expect(host.querySelector(`label[for="${input.id}"]`)!.textContent).toBe('Search members');
    expect(input.placeholder).toBe('Search members');
    expect(host.querySelector('[aria-label="Clear search"]')).toBeNull();
    type(input, 'sara');
    expect(input.value).toBe('sara');
    act(() => (host.querySelector('[aria-label="Clear search"]') as HTMLButtonElement).click());
    expect(input.value).toBe('');
    type(input, 'omar');
    key(input, 'Escape');
    expect(input.value).toBe('');
  });

  it('shows the reset button with the number of active filters', () => {
    act(() => root.render(<SearchHarness />));
    expect(host.querySelector('[role="search"]')!.getAttribute('aria-label')).toBe('Search and filters');
    expect(host.textContent).not.toContain('Clear filters');
    type(host.querySelector('input[type="search"]') as HTMLInputElement, 'x');
    const reset = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.startsWith('Clear filters'))!;
    expect(reset.textContent).toBe('Clear filters (1)');
    act(() => reset.click());
    expect((host.querySelector('input[type="search"]') as HTMLInputElement).value).toBe('');
    expect(host.textContent).not.toContain('Clear filters');
  });
});

describe('Toast', () => {
  it('shows saved messages that close by themselves and errors that stay', () => {
    vi.useFakeTimers();
    act(() => root.render(<ToastHost isArabic />));
    act(() => { notify('تم الحفظ'); notify('تعذّر الحفظ', { tone: 'error' }); });
    expect(host.querySelector('[role="status"]')!.textContent).toContain('تم الحفظ');
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('تعذّر الحفظ');
    act(() => { vi.advanceTimersByTime(5100); });
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    act(() => (host.querySelector('[aria-label="إغلاق"]') as HTMLButtonElement).click());
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('keeps at most three and does not repeat the same message', () => {
    act(() => root.render(<ToastHost isArabic={false} />));
    act(() => { notify('one'); notify('two'); notify('two'); notify('three'); notify('four'); });
    const texts = Array.from(host.querySelectorAll('.kit-toast')).map((el) => el.textContent);
    expect(texts).toEqual(['two', 'three', 'four']);
    act(() => host.querySelectorAll<HTMLButtonElement>('[aria-label="Close"]').forEach((b) => b.click()));
  });
});

describe('Drawer', () => {
  it('opens as a labelled dialog, closes on Escape and returns focus', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const onClose = vi.fn();
    act(() => root.render(<Drawer closeLabel="Close" description="Member details" footer={<button type="button">Save</button>} onClose={onClose} title="Sara Ali"><input aria-label="Phone" /></Drawer>));
    const dialog = host.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)!.textContent).toBe('Sara Ali');
    expect(document.getElementById(dialog.getAttribute('aria-describedby')!)!.textContent).toBe('Member details');
    expect(document.activeElement).toBe(dialog);
    key(document.body, 'Escape');
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => root.render(<div />));
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
});
