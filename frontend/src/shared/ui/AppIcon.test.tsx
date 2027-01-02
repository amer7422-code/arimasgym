import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { APP_ICONS, APP_ICON_NAMES, AppIcon, isAppIconName } from './AppIcon';
import { persistColorIcons, readColorIcons } from '../iconStylePreference';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const containers: HTMLElement[] = [];
afterEach(() => {
  containers.splice(0).forEach((element) => element.remove());
});

async function render(node: ReactNode): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  containers.push(container);
  const root = createRoot(container);
  await act(async () => root.render(node));
  return container;
}

// The pages in the sidebar and phone menu (App.tsx) and the dashboard quick actions; each must have a registry entry.
const NAVIGATION_SECTIONS = [
  'home', 'members', 'memberCreate', 'followUps', 'expiring', 'subscriptions', 'leads', 'import', 'plans', 'packageCreate',
  'subscriptionSettings', 'products', 'categories', 'pos', 'orders', 'inventory', 'whatsappTemplates', 'whatsappAccounts', 'whatsappMessages',
  'whatsappSettings', 'cash', 'invoices', 'expenses', 'reports', 'staffUsers', 'staffCreate', 'staffAttendance', 'shiftPlanner', 'shiftTemplates',
  'shiftRotation', 'staffLeaves', 'payroll', 'people', 'fitness', 'staffReports', 'trainerWorkspace', 'myAttendance', 'audit', 'administration', 'roles',
  'policies', 'services', 'serviceBookings', 'suggestions', 'tasks', 'shiftRequests', 'targets', 'reviews', 'accounting', 'bank', 'assets', 'budgets', 'commissions', 'advances', 'payExtras', 'trainerTargets', 'calls', 'salesTeam', 'staffPoints', 'whatsappInbox',
  'offers', 'duplicates', 'guides',
];

describe('UI-ICONS-01 icon registry', () => {
  it('has an icon and a colour for every page in the navigation', () => {
    for (const section of NAVIGATION_SECTIONS) {
      expect(isAppIconName(section), section).toBe(true);
      if (!isAppIconName(section)) continue;
      expect(APP_ICONS[section].icon, section).toBeTruthy();
      expect(APP_ICONS[section].tone, section).toMatch(/^(#[0-9a-f]{6}|var\(--acc-[A-Za-z]+\))$/);
    }
  });

  it('gives every page in the navigation its own drawing', () => {
    const drawings = NAVIGATION_SECTIONS.filter(isAppIconName).map((section) => APP_ICONS[section].icon);
    expect(new Set(drawings).size).toBe(drawings.length);
  });

  it('keeps every entry usable', () => {
    for (const name of APP_ICON_NAMES) {
      expect(APP_ICONS[name].icon, name).toBeTruthy();
      expect(APP_ICONS[name].tone.length, name).toBeGreaterThan(0);
    }
  });

  it('renders a decorative badge that carries its section colour and keeps the given classes', async () => {
    const container = await render(<AppIcon className="nav-icon-tile" iconClassName="h-5 w-5" name="members" variant="badge" />);
    const badge = container.querySelector('span')!;
    expect(badge.className).toBe('app-icon-badge app-icon-toned nav-icon-tile');
    expect(badge.getAttribute('aria-hidden')).toBe('true');
    expect(badge.getAttribute('data-app-icon')).toBe('members');
    expect(badge.style.getPropertyValue('--icon-tone')).toBe('var(--acc-members)');
    expect(badge.querySelector('svg')?.getAttribute('class')).toContain('h-5 w-5');
  });

  it('announces the icon by name only when a label is given', async () => {
    const container = await render(<AppIcon aria-label="Members" className="h-4 w-4" name="members" />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('Members');
    expect(svg.getAttribute('aria-hidden')).toBeNull();
  });

  it('renders a standalone white tile for card headers', async () => {
    const container = await render(<AppIcon className="grid h-10 w-10" name="registration" variant="tile" />);
    const tile = container.querySelector('span')!;
    expect(tile.className).toBe('app-icon-tile app-icon-toned grid h-10 w-10');
    expect(tile.getAttribute('aria-hidden')).toBe('true');
  });

  it('renders a duotone icon without a tile class', async () => {
    const container = await render(<AppIcon iconClassName="h-4 w-4" name="plans" variant="duotone" />);
    const wrapper = container.querySelector('span')!;
    expect(wrapper.className).toBe('app-icon-duotone app-icon-toned');
  });
});

describe('UI-ICONS-01 colourful icons switch', () => {
  function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
    const values = new Map<string, string>();
    return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, String(value)); } };
  }

  it('is on by default and is kept per person', () => {
    const storage = memoryStorage();
    expect(readColorIcons('user-a', storage)).toBe(true);
    persistColorIcons('user-a', false, storage);
    expect(readColorIcons('user-a', storage)).toBe(false);
    expect(readColorIcons('user-b', storage)).toBe(true);
    persistColorIcons('user-a', true, storage);
    expect(readColorIcons('user-a', storage)).toBe(true);
  });
});
