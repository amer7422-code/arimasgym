// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import {
  KPI_FALLBACK_ICON, KPI_ICON_KEYS, KpiRatingStars, KpiStatCards, feedbackKpiItems, isHexColour, isKpiIconKey, resolveKpiIcon,
  type KpiStatItem,
} from './KpiStatCards';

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

const VALUES = { total: 128, unread: 9, complaints: 14, suggestions: 31, ratings: 83, averageRating: 4.26 };

describe('KPI stat cards', () => {
  it('renders the six feedback cards right-to-left, icon first, in the owner order', async () => {
    const container = await render(<KpiStatCards aria-label="مؤشرات الملاحظات" items={feedbackKpiItems(VALUES)} />);
    const grid = container.querySelector('section.kpi-stat-grid');
    expect(grid?.getAttribute('dir')).toBe('rtl');
    const cards = [...container.querySelectorAll('article.kpi-stat-card')];
    expect(cards.map((card) => card.querySelector('.kpi-stat-label')?.textContent)).toEqual([
      'إجمالي الملاحظات', 'غير مقروءة', 'الشكاوى', 'الاقتراحات', 'التقييمات', 'متوسط التقييم',
    ]);
    // The icon tile is the first child, so in right-to-left it sits on the right.
    cards.forEach((card) => expect(card.firstElementChild?.classList.contains('kpi-stat-icon')).toBe(true));
    expect(cards[0]?.querySelector('.kpi-stat-value')?.textContent).toBe('128');
    expect(cards[5]?.querySelector('.kpi-stat-value')?.textContent).toMatch(/^4[.,\u066B]3$/);
  });

  it('paints the exact gradients and the dark bell on the amber tile', async () => {
    const container = await render(<KpiStatCards items={feedbackKpiItems(VALUES)} />);
    const tile = (id: string) => container.querySelector<HTMLElement>(`[data-kpi="${id}"] .kpi-stat-icon`);
    expect(tile('feedback.total')?.style.getPropertyValue('--kpi-from')).toBe('#818CF8');
    expect(tile('feedback.total')?.style.getPropertyValue('--kpi-to')).toBe('#6366F1');
    expect(tile('feedback.unread')?.style.getPropertyValue('--kpi-icon')).toBe('#1E293B');
    expect(tile('feedback.complaints')?.style.getPropertyValue('--kpi-to')).toBe('#EF4444');
    expect(tile('feedback.suggestions')?.style.getPropertyValue('--kpi-to')).toBe('#06B6D4');
    expect(tile('feedback.ratings')?.style.getPropertyValue('--kpi-to')).toBe('#F97316');
    expect(tile('feedback.averageRating')?.style.getPropertyValue('--kpi-to')).toBe('#10B981');
  });

  it('keeps its own drawing colours in liquid glass (each icon carries a text-* class)', async () => {
    const container = await render(<KpiStatCards items={feedbackKpiItems(VALUES)} />);
    const drawings = [...container.querySelectorAll('.kpi-stat-icon svg, .kpi-rating-stars svg')];
    expect(drawings.length).toBe(11);
    drawings.forEach((svg) => expect(svg.getAttribute('class')).toMatch(/(^|\s)text-/));
  });

  it('shows the five-star row under the average label, rounded to whole stars', async () => {
    const container = await render(<KpiRatingStars label="متوسط التقييم 4.3 من 5" value={4.26} />);
    const row = container.querySelector('[role="img"]');
    expect(row?.getAttribute('aria-label')).toBe('متوسط التقييم 4.3 من 5');
    expect(container.querySelectorAll('.kpi-star-on')).toHaveLength(4);
    expect(container.querySelectorAll('.kpi-star-off')).toHaveLength(1);
  });

  it('shows a dash and five empty stars when there are no ratings yet', async () => {
    const container = await render(<KpiStatCards items={feedbackKpiItems({ ...VALUES, ratings: 0, averageRating: null })} />);
    const card = container.querySelector('[data-kpi="feedback.averageRating"]');
    expect(card?.querySelector('.kpi-stat-value')?.textContent).toBe('—');
    expect(card?.querySelectorAll('.kpi-star-on')).toHaveLength(0);
  });

  it('hides a card whose Settings switch is off, and renders nothing when all are off', async () => {
    const items = feedbackKpiItems(VALUES).map((item) => (item.id === 'feedback.unread' ? { ...item, visible: false } : item));
    const container = await render(<KpiStatCards items={items} />);
    expect(container.querySelectorAll('article.kpi-stat-card')).toHaveLength(5);
    expect(container.querySelector('[data-kpi="feedback.unread"]')).toBeNull();

    const empty = await render(<KpiStatCards items={items.map((item) => ({ ...item, visible: false }))} />);
    expect(empty.querySelector('section')).toBeNull();
  });

  it('keeps unknown icon keys, tones and colours from saved settings safe', async () => {
    expect(isKpiIconKey('bell')).toBe(true);
    expect(isKpiIconKey('<svg onload=alert(1)>')).toBe(false);
    expect(isKpiIconKey('toString')).toBe(false);
    expect(resolveKpiIcon('nope')).toBe(resolveKpiIcon(KPI_FALLBACK_ICON));
    expect(KPI_ICON_KEYS).toContain(KPI_FALLBACK_ICON);
    expect(isHexColour('#10B981')).toBe(true);
    expect(isHexColour('red; background:url(x)')).toBe(false);

    const unsafe: KpiStatItem = {
      id: 'custom', label: 'مخصص', value: 3, iconKey: 'not-allowed', tone: 'neon',
      gradient: { from: 'url(javascript:x)', to: '#000' }, iconColor: 'expression(x)',
    };
    const container = await render(<KpiStatCards items={[unsafe]} />);
    const tile = container.querySelector<HTMLElement>('.kpi-stat-icon');
    expect(tile?.style.getPropertyValue('--kpi-from')).toBe('#94A3B8');
    expect(tile?.style.getPropertyValue('--kpi-icon')).toBe('#FFFFFF');
    expect(tile?.querySelector('svg')).not.toBeNull();
  });

  it('accepts an exact hex gradient and drawing colour from config', async () => {
    const custom: KpiStatItem = {
      id: 'members', label: 'الأعضاء', value: 1200, iconKey: 'users', gradient: { from: '#A78BFA', to: '#7C3AED' }, iconColor: '#FFF',
    };
    const container = await render(<KpiStatCards items={[custom]} locale="en" />);
    const tile = container.querySelector<HTMLElement>('.kpi-stat-icon');
    expect(tile?.style.getPropertyValue('--kpi-from')).toBe('#A78BFA');
    expect(tile?.style.getPropertyValue('--kpi-icon')).toBe('#FFF');
    expect(container.querySelector('.kpi-stat-value')?.textContent).toBe('1,200');
  });
});
