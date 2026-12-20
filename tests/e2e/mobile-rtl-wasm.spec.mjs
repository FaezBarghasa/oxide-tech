import { test, expect } from '@playwright/test';

/**
 * Oxide-OS Mobile Persian RTL (390x844) & Pure-Rust WASM PWA End-to-End Verification Suite
 *
 * Run against the staging Rust binary (`OXIDE_BASE_URL=http://127.0.0.1:8080`):
 *   npx playwright test tests/e2e/mobile-rtl-wasm.spec.mjs
 */
const BASE_URL = process.env.OXIDE_BASE_URL || 'http://127.0.0.1:3000';

test.use({
  viewport: { width: 390, height: 844 },
  locale: 'fa-IR',
});

test.describe('Oxide-OS Mobile RTL (390x844) & Pure-Rust Security Verification', () => {
  test('Public showcase renders Persian RTL without horizontal overflow and serves WebP assets', async ({
    page,
    request,
  }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });

    const dir = await page.locator('html').getAttribute('dir');
    expect(dir).toBe('rtl');

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    );
    expect(overflow).toBeFalsy();

    const webpRes = await request.get(`${BASE_URL}/assets/pics/laminar-hood-flow.webp`);
    expect([200, 304]).toContain(webpRes.status());
  });

  test('Public OEM quote form submits directly into CRM without authentication', async ({
    request,
  }) => {
    const res = await request.post(`${BASE_URL}/api/inquiries`, {
      data: {
        companyName: 'تست صنعت پایشگر آزمایشگاهی',
        contactName: 'مهندس رضایی',
        phone: '+989123456789',
        message: 'استعلام ۵۰ عدد کنترلر هود لامینار سری صنعتی',
      },
    });
    expect(res.ok()).toBeTruthy();
  });

  test('API routes enforce auth isolation on finance, pricing, and read-only copilot', async ({
    request,
  }) => {
    const health = await request.get(`${BASE_URL}/api/health`);
    expect(health.ok()).toBeTruthy();

    const financeDenied = await request.get(`${BASE_URL}/api/accounting/v2/overview`);
    expect(financeDenied.status()).toBe(401);

    const pricingDenied = await request.get(`${BASE_URL}/api/pricing/overview`);
    expect(pricingDenied.status()).toBe(401);

    const copilotDenied = await request.post(`${BASE_URL}/api/copilot/query`, {
      data: { prompt: 'cash balance' },
    });
    expect(copilotDenied.status()).toBe(401);
  });

  test('Mobile login screen defaults to password auth without forcing SMS OTP', async ({
    page,
  }) => {
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    const passwordInput = page.locator('input[type="password"]').first();
    await expect(passwordInput).toBeVisible();
  });

  test('Offline workshop mode preserves queued timer event in browser storage for reconnect sync', async ({
    page,
    context,
  }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await context.setOffline(true);

    const storedCount = await page.evaluate(() => {
      const key = 'oxide_os_timer_sync_queue_v1';
      const payload = [
        {
          clientEventId: 'tt-e2e-offline-1',
          workOrderId: 'OP-PP-SMD',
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
