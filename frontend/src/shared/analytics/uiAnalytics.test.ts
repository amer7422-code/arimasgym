import { afterEach, describe, expect, it } from 'vitest';
import {
  getUiAnalyticsSnapshot,
  resetUiAnalyticsForTests,
  trackUiEvent,
  trackPosSaleCompleted,
  UI_ANALYTICS_EVENT,
  type UiAnalyticsEvent,
} from './uiAnalytics';

describe('UI-DS-07 first-party analytics', () => {
  afterEach(() => {
    resetUiAnalyticsForTests();
  });

  it('counts coarse UI events and dispatches a timestamped event without personal data', () => {
    const received: { current?: UiAnalyticsEvent } = {};
    const listener = (event: Event) => { received.current = (event as CustomEvent<UiAnalyticsEvent>).detail; };
    window.addEventListener(UI_ANALYTICS_EVENT, listener);

    expect(trackUiEvent('screen_viewed', { screen: 'members' })).toBe(true);
    expect(received.current).toMatchObject({ name: 'screen_viewed', properties: { screen: 'members' } });
    const event = received.current;
    if (!event) throw new Error('Expected analytics event to be dispatched.');
    expect(Date.parse(event.occurredAt)).not.toBeNaN();
    expect(Object.keys(event.properties)).toEqual(['screen']);
    expect(getUiAnalyticsSnapshot().screen_viewed).toBe(1);

    window.removeEventListener(UI_ANALYTICS_EVENT, listener);
  });

  it('deduplicates confirmed mutation events in memory without exposing dedupe identifiers', () => {
    const events: UiAnalyticsEvent[] = [];
    const listener = (event: Event) => events.push((event as CustomEvent<UiAnalyticsEvent>).detail);
    window.addEventListener(UI_ANALYTICS_EVENT, listener);

    expect(trackUiEvent('lead_converted', {}, 'private-lead-id')).toBe(true);
    expect(trackUiEvent('lead_converted', {}, 'private-lead-id')).toBe(false);
    expect(getUiAnalyticsSnapshot().lead_converted).toBe(1);
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events[0])).not.toContain('private-lead-id');

    window.removeEventListener(UI_ANALYTICS_EVENT, listener);
  });

  it('counts the same confirmed POS sale once across direct and recovery paths', () => {
    const events: UiAnalyticsEvent[] = [];
    const listener = (event: Event) => events.push((event as CustomEvent<UiAnalyticsEvent>).detail);
    window.addEventListener(UI_ANALYTICS_EVENT, listener);

    // PosPage uses this same entry point after sell() and after resolveAttempt() returns SOLD.
    expect(trackPosSaleCompleted('private-sale-id')).toBe(true);
    expect(trackPosSaleCompleted('private-sale-id')).toBe(false);
    expect(getUiAnalyticsSnapshot().pos_sale_completed).toBe(1);
    expect(events).toHaveLength(1);
    expect(events[0]?.name).toBe('pos_sale_completed');
    expect(JSON.stringify(events[0])).not.toContain('private-sale-id');

    window.removeEventListener(UI_ANALYTICS_EVENT, listener);
  });

  it('keeps independent event counters for the lead-to-member conversion funnel', () => {
    trackUiEvent('lead_created');
    trackUiEvent('lead_created');
    trackUiEvent('lead_converted');
    trackUiEvent('member_created');
    trackUiEvent('subscription_sold');

    expect(getUiAnalyticsSnapshot()).toMatchObject({
      lead_created: 2,
      lead_converted: 1,
      member_created: 1,
      subscription_sold: 1,
      pos_sale_completed: 0,
    });
  });
});
