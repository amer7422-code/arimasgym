'use strict';

/* global console, document, getComputedStyle, performance, window */

const { test, expect } = require('@playwright/test');

const viewports = [
  { name: 'phone', width: 360, height: 740 },
  { name: 'tablet', width: 768, height: 900 },
  { name: 'desktop', width: 1440, height: 900 },
];

for (const viewport of viewports) {
  test(`UI-DS-08 ${viewport.name} entry layout and baseline`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/admin/', { waitUntil: 'domcontentloaded' });

    await expect(page.locator('body')).toBeVisible();

    const documentState = await page.evaluate(() => {
      const root = document.documentElement;
      const visibleControls = [...document.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )].filter((element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
      });

      const navigation = performance.getEntriesByType('navigation')[0];
      const resources = performance.getEntriesByType('resource');
      return {
        viewportWidth: window.innerWidth,
        documentWidth: root.scrollWidth,
        language: root.lang || document.body.lang || '',
        direction: getComputedStyle(root).direction,
        visibleControlCount: visibleControls.length,
        navigation: navigation ? {
          domContentLoadedMs: Math.round(navigation.domContentLoadedEventEnd),
          loadEventMs: Math.round(navigation.loadEventEnd),
          transferBytes: navigation.transferSize || 0,
        } : null,
        resourceTransferBytes: resources.reduce((total, item) => total + (item.transferSize || 0), 0),
        scriptCount: document.scripts.length,
        domNodeCount: document.getElementsByTagName('*').length,
      };
    });

    expect(documentState.documentWidth, 'document should not overflow the viewport horizontally')
      .toBeLessThanOrEqual(viewport.width);
    expect(documentState.language, 'document should declare its language').not.toBe('');
    expect(['ltr', 'rtl']).toContain(documentState.direction);
    expect(documentState.visibleControlCount, 'entry screen should expose a keyboard-focusable control')
      .toBeGreaterThan(0);

    const firstControl = page.locator(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ).filter({ visible: true }).first();
    await firstControl.focus();
    await expect(firstControl).toBeFocused();

    // Diagnostic only: do not gate CI on uncalibrated timing or size thresholds.
    console.info('[UI-DS-08 baseline]', JSON.stringify({ viewport: viewport.name, ...documentState }));
  });
}
