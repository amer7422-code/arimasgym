const { test, expect } = require('@playwright/test');
/* global document */

// A window opened inside a long page covers the screen, not the length of the page, once the page's entrance
// motion has ended. The shipped stylesheet is what is tested; the page itself is a stand-in.
for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['computer', { width: 1280, height: 800 }]]) {
  for (const offline of [false, true]) {
    test(`a window covers the screen on a long page (${name}${offline ? ', offline' : ''})`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto('/admin/');
      await page.evaluate((isOffline) => {
        const root = document.documentElement;
        for (const key of ['cascade', 'pageMotion', 'kinetic', 'crossfade', 'press', 'reconnectMotion']) root.dataset[key] = 'on';
        if (isOffline) root.dataset.offline = 'true';
        document.body.innerHTML = `<div data-accent-mode="liquid"><main><section><article style="height: 3000px">
          <div class="cascade-list"><div><div class="fixed inset-0 z-50" id="cover"><div role="dialog">window</div></div></div></div>
        </article></section></main></div>`;
      }, offline);
      await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
      expect(await page.locator('#cover').boundingBox()).toEqual({ x: 0, y: 0, ...viewport });
    });
  }
}
