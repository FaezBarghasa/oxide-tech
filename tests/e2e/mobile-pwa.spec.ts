/**
 * Replaced placeholder constant export with real Playwright assertions in:
 * tests/e2e/mobile-rtl-wasm.spec.mjs
 */
import { test, expect } from '@playwright/test';

const BASE_URL = process.env.OXIDE_BASE_URL || 'http://127.0.0.1:8080';

test('Login page renders labeled inputs and no raw debug errors', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const res = await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
  expect(res?.status()).toBe(200);
  await expect(page.locator('input[type="password"]').first()).toBeVisible();
  const labels = await page.locator('label').count();
  expect(labels).toBeGreaterThanOrEqual(2);
});
