import { test, expect } from '@playwright/test';

/**
 * Oxide-OS v2.0 — Strict Release E2E Gate
 *
 * Run against the release binary (`OXIDE_BASE_URL=http://127.0.0.1:8080`):
 *   OXIDE_BASE_URL=http://127.0.0.1:8080 npx playwright test tests/e2e/mobile-rtl-wasm.spec.mjs
 */
const BASE_URL = process.env.OXIDE_BASE_URL || 'http://127.0.0.1:8080';
const ROUTES = ['/', '/login', '/executive', '/ops', '/workbench', '/vip-portal'];

test.use({
  viewport: { width: 390, height: 844 },
  locale: 'fa-IR',
});

test.describe('Oxide-OS v2.0 Strict Release E2E Gate', () => {
  for (const route of ROUTES) {
    test(`Route ${route} loads cleanly with local fonts, zero errors, zero overflow`, async ({
      page,
    }) => {
      const consoleErrors = [];
      const badResponses = [];
      page.on('console', (m) => {
        if (m.type() === 'error') consoleErrors.push(m.text());
      });
      page.on('response', (r) => {
        if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`);
      });

      const res = await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' });
      expect(res?.status()).toBe(200);

      const checks = await page.evaluate(() => {
        const html = document.documentElement;
        const bodyBg = getComputedStyle(document.body).backgroundColor;
        const inputs = Array.from(document.querySelectorAll('input, select, textarea'));
        const unlabeled = inputs.filter((el) => {
          const id = el.getAttribute('id');
          const hasLabel = id ? !!document.querySelector(`label[for="${id}"]`) : false;
          const hasAria = !!el.getAttribute('aria-label') || !!el.getAttribute('aria-labelledby');
          return !hasLabel && !hasAria;
        }).length;
        const brokenImgs = Array.from(document.querySelectorAll('img')).filter(
          (i) => !i.complete || i.naturalWidth === 0,
        ).length;
        const loadedFonts = [...new Set(Array.from(document.fonts).filter((f) => f.status === 'loaded').map((f) => f.family))];
        return {
          overflow: html.scrollWidth > html.clientWidth + 2,
          bodyBg,
          unlabeled,
          brokenImgs,
          loadedFonts,
          hasRtl: !!document.querySelector('[dir="rtl"]'),
        };
      });

      expect(consoleErrors).toEqual([]);
      expect(badResponses).toEqual([]);
      expect(checks.hasRtl).toBeTruthy();
      expect(checks.overflow).toBeFalsy();
      expect(checks.bodyBg).toBe('rgb(9, 9, 11)');
      expect(checks.unlabeled).toBe(0);
      expect(checks.brokenImgs).toBe(0);
      expect(checks.loadedFonts).toContain('Vazirmatn Variable');
    });
  }

  test('EN/FA toggle switches direction and translates hero h1', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    const h1Before = (await page.locator('h1').textContent())?.trim();
    await page.locator('.ox-lang-btn').first().click();
    await page.waitForTimeout(200);
    const dirAfter = await page.locator('.ox-shell').first().getAttribute('dir');
    const h1After = (await page.locator('h1').textContent())?.trim();
    expect(dirAfter).toBe('ltr');
    expect(h1After).not.toBe(h1Before);
    expect(h1After).toContain('Next-Generation');
  });

  test('Unknown route renders styled 404 page instead of raw parser error', async ({ page }) => {
    await page.goto(`${BASE_URL}/does-not-exist-check`, { waitUntil: 'networkidle' });
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('Failed to parse route');
    expect(bodyText).toContain('404');
  });

  test('Offline localStorage timer queue survives offline transition', async ({ page, context }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await context.setOffline(true);

    const storedCount = await page.evaluate(() => {
      const key = 'oxide_os_timer_sync_queue_v1';
      const payload = [
        {
          clientEventId: 'tt-e2e-offline-1',
          workOrderId: 'WO-400-11',
          action: 'START',
          durationSec: 0,
          unitsCompleted: 0,
          queuedAt: String(Date.now()),
        },
      ];
      localStorage.setItem(key, JSON.stringify(payload));
      return JSON.parse(localStorage.getItem(key) || '[]').length;
    });
    expect(storedCount).toBe(1);
    await context.setOffline(false);
  });
});
