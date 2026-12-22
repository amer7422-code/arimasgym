// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DashboardActionCard from './DashboardActionCard';

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

describe('dashboard action card', () => {
  it('uses the shared services/bookings card shell and activates its destination', async () => {
    const onClick = vi.fn();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);

    await act(async () => root?.render(
      <DashboardActionCard
        description="Find member profiles and manage memberships"
        icon={<svg aria-hidden="true" data-testid="action-icon" />}
        onClick={onClick}
        section="members"
        showArrow={false}
        title="Members"
      />,
    ));

    const card = container.querySelector('button[data-section="members"]') as HTMLButtonElement;
    expect(card).not.toBeNull();
    expect(card.className).toContain('min-h-40');
    expect(card.querySelector('.dashboard-card-accent')).not.toBeNull();
    expect(card.querySelector('.dashboard-action-icon [data-testid="action-icon"]')).not.toBeNull();
    expect(card.querySelector('svg.lucide-arrow-left')).toBeNull();
    expect(card.textContent).toContain('Members');
    expect(card.textContent).toContain('Find member profiles and manage memberships');

    await act(async () => card.click());
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('keeps metric content and footer inside the same card shell', async () => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);

    await act(async () => root?.render(
      <DashboardActionCard
        footer="Sessions and services"
        icon={<span>Icon</span>}
        onClick={vi.fn()}
        section="serviceBookings"
        showArrow
        title="Bookings"
      >
        <span data-testid="metric">12</span>
      </DashboardActionCard>,
    ));

    const card = container.querySelector('button[data-section="serviceBookings"]');
    expect(card?.querySelector('[data-testid="metric"]')?.textContent).toBe('12');
    expect(card?.textContent).toContain('Sessions and services');
    expect(card?.querySelector('.dashboard-card-accent')).not.toBeNull();
    expect(card?.querySelector('svg.lucide-arrow-left')).not.toBeNull();
  });
});
